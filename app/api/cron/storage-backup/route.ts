import { createHmac, createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const encoder = new TextEncoder();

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
  return date.toISOString().replace(/[:-]|\.\d{3}/g, "");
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
  const now = new Date();
  const amzDate = utcStamp(now);
  const dateStamp = amzDate.slice(0, 8);
  const host = args.endpoint.host;
  const canonicalUri = `/${awsEncode(args.bucket)}/${encodeObjectPath(args.objectKey)}`;
  const payloadHash = sha256(args.body);
  const canonicalHeaders =
    `content-type:${args.contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${args.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256(canonicalRequest),
  ].join("\n");
  const dateKey = hmac(`AWS4${args.applicationKey}`, dateStamp);
  const regionKey = hmac(dateKey, args.region);
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${args.keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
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

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const keyId = process.env.B2_APPLICATION_KEY_ID;
  const applicationKey = process.env.B2_APPLICATION_KEY;
  const bucket = process.env.B2_BUCKET_NAME;
  const endpointValue = process.env.B2_S3_ENDPOINT;
  if (!keyId || !applicationKey || !bucket || !endpointValue) {
    return Response.json({ error: "Backblaze backup is not configured." }, { status: 503 });
  }

  let endpoint: URL;
  try {
    endpoint = new URL(endpointValue);
    if (endpoint.protocol !== "https:" || endpoint.pathname !== "/" || endpoint.search || endpoint.hash) {
      throw new Error("Invalid S3 endpoint.");
    }
  } catch {
    return Response.json({ error: "B2_S3_ENDPOINT must be an HTTPS endpoint URL." }, { status: 500 });
  }

  const regionMatch = endpoint.hostname.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/);
  if (!regionMatch) {
    return Response.json({ error: "Unrecognized Backblaze S3 endpoint." }, { status: 500 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const snapshotDate = new Date().toISOString().slice(0, 10);
    const prefix = `redline-hq/${process.env.BACKUP_SOURCE_LABEL || "environment"}/${snapshotDate}`;
    let offset = 0;
    const pageSize = 100;
    let backedUp = 0;
    let totalBytes = 0;

    while (true) {
      const { data: objects, error } = await supabase
        .schema("storage")
        .from("objects")
        .select("bucket_id,name,metadata")
        .order("bucket_id", { ascending: true })
        .order("name", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error(`Could not list Supabase Storage objects: ${error.message}`);
      if (!objects?.length) break;

      for (const object of objects) {
        const { data: file, error: downloadError } = await supabase.storage
          .from(object.bucket_id)
          .download(object.name);
        if (downloadError || !file) {
          throw new Error(`Could not download ${object.bucket_id}/${object.name}: ${downloadError?.message || "No file returned"}`);
        }
        const body = new Uint8Array(await file.arrayBuffer());
        const metadata = object.metadata && typeof object.metadata === "object"
          ? object.metadata as Record<string, unknown>
          : {};
        const contentType = typeof metadata.mimetype === "string"
          ? metadata.mimetype
          : "application/octet-stream";
        const safeObjectKey = `${prefix}/${object.bucket_id}/${object.name}`;
        await putB2Object({
          endpoint,
          bucket,
          keyId,
          applicationKey,
          region: regionMatch[1],
          objectKey: safeObjectKey,
          body,
          contentType,
        });
        backedUp += 1;
        totalBytes += body.byteLength;
      }
      offset += objects.length;
      if (objects.length < pageSize) break;
    }

    return Response.json({
      success: true,
      snapshotDate,
      objectsBackedUp: backedUp,
      bytesBackedUp: totalBytes,
      destinationBucket: bucket,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Storage backup failed", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ error: "Storage backup failed. Review server logs." }, { status: 500 });
  }
}
