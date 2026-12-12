import { createHmac, createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function sha256(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: Buffer | string, value: string) {
  return createHmac("sha256", key).update(value).digest();
}

function awsEncode(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function encodeObjectPath(value: string) {
  return value.split("/").map(awsEncode).join("/");
}

function utcStamp(date: Date) {
  return date.toISOString().replace(/[:-]|\\.\\d{3}/g, "");
}

async function putB2Object(args: {
  endpoint: URL;
  bucket: string;
  keyId: string;
  applicationKey: string;
  region: string;
  objectKey: string;
  body: Uint8Array;
  contentType: string;
}) {
  const amzDate = utcStamp(new Date());
  const dateStamp = amzDate.slice(0, 8);
  const host = args.endpoint.host;
  const canonicalUri = `/${awsEncode(args.bucket)}/${encodeObjectPath(args.objectKey)}`;
  const payloadHash = sha256(args.body);
  const canonicalHeaders =
    `content-type:${args.contentType}\\n` +
    `host:${host}\\n` +
    `x-amz-content-sha256:${payloadHash}\\n` +
    `x-amz-date:${amzDate}\\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = ["PUT", canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\\n");
  const scope = `${dateStamp}/${args.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonicalRequest)].join("\\n");
  const dateKey = hmac(`AWS4${args.applicationKey}`, dateStamp);
  const regionKey = hmac(dateKey, args.region);
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  const authorization = `AWS4-HMAC-SHA256 Credential=${args.keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetch(new URL(canonicalUri, args.endpoint), {
    method: "PUT",
    headers: {
      Authorization: authorization,
      "Content-Type": args.contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    },
    body: args.body as BodyInit,
    cache: "no-store",
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Backblaze upload failed (${response.status}): ${detail.slice(0, 300)}`);
  }
}

async function listBucketFiles(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  bucket: string,
  folder = "",
): Promise<Array<{ name: string; metadata: Record<string, unknown> | null }>> {
  const files: Array<{ name: string; metadata: Record<string, unknown> | null }> = [];
  let offset = 0;
  const limit = 100;

  while (true) {
    const { data, error } = await supabase.storage.from(bucket).list(folder, {
      limit,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Could not list ${bucket}/${folder}: ${error.message}`);
    if (!data?.length) break;

    for (const item of data) {
      const name = folder ? `${folder}/${item.name}` : item.name;
      if (item.id === null) {
        files.push(...await listBucketFiles(supabase, bucket, name));
      } else {
        files.push({ name, metadata: item.metadata as Record<string, unknown> | null });
      }
    }
    offset += data.length;
    if (data.length < limit) break;
  }
  return files;
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const keyId = process.env.B2_APPLICATION_KEY_ID;
  const applicationKey = process.env.B2_APPLICATION_KEY;
  const destinationBucket = process.env.B2_BUCKET_NAME;
  const endpointValue = process.env.B2_S3_ENDPOINT;
  if (!keyId || !applicationKey || !destinationBucket || !endpointValue) {
    return Response.json({ error: "Backblaze backup is not configured." }, { status: 503 });
  }

  let endpoint: URL;
  try {
    endpoint = new URL(endpointValue);
    if (endpoint.protocol !== "https:" || endpoint.pathname !== "/" || endpoint.search || endpoint.hash) {
      throw new Error("Invalid endpoint.");
    }
  } catch {
    return Response.json({ error: "B2_S3_ENDPOINT must be an HTTPS endpoint URL." }, { status: 500 });
  }

  const regionMatch = endpoint.hostname.match(/^s3\\.([a-z0-9-]+)\\.backblazeb2\\.com$/);
  if (!regionMatch) {
    return Response.json({ error: "Unrecognized Backblaze S3 endpoint." }, { status: 500 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: buckets, error: bucketError } = await supabase.storage.listBuckets();
    if (bucketError) throw new Error(`Could not list Supabase buckets: ${bucketError.message}`);

    const snapshotDate = new Date().toISOString().slice(0, 10);
    const sourceLabel = process.env.BACKUP_SOURCE_LABEL || "environment";
    let backedUp = 0;
    let totalBytes = 0;

    for (const sourceBucket of buckets ?? []) {
      const files = await listBucketFiles(supabase, sourceBucket.name);
      for (const file of files) {
        const { data, error } = await supabase.storage.from(sourceBucket.name).download(file.name);
        if (error || !data) {
          throw new Error(`Could not download ${sourceBucket.name}/${file.name}: ${error?.message || "No file returned"}`);
        }
        const body = new Uint8Array(await data.arrayBuffer());
        const contentType = typeof file.metadata?.mimetype === "string"
          ? file.metadata.mimetype
          : "application/octet-stream";
        const objectKey = `redline-hq/${sourceLabel}/${snapshotDate}/${sourceBucket.name}/${file.name}`;
        await putB2Object({
          endpoint,
          bucket: destinationBucket,
          keyId,
          applicationKey,
          region: regionMatch[1],
          objectKey,
          body,
          contentType,
        });
        backedUp += 1;
        totalBytes += body.byteLength;
      }
    }

    return Response.json({
      success: true,
      snapshotDate,
      bucketsScanned: buckets?.length ?? 0,
      objectsBackedUp: backedUp,
      bytesBackedUp: totalBytes,
      destinationBucket,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Storage backup failed", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ error: "Storage backup failed. Review server logs." }, { status: 500 });
  }
}
