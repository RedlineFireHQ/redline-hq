"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function ITAdminWorkspacePage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/");
  }, [router]);
  return <main className="min-h-screen bg-[#07090c] p-8 text-white">Opening department workspace...</main>;
}
