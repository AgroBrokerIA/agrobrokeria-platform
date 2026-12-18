import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "CRON_NOT_CONFIGURED_OR_UNAUTHORIZED" }, { status: 401 });
  }

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!base) return NextResponse.json({ error: "SUPABASE_URL_NOT_CONFIGURED" }, { status: 500 });
  if (!anon) return NextResponse.json({ error: "SUPABASE_ANON_KEY_NOT_CONFIGURED" }, { status: 500 });

  const response = await fetch(`${base}/functions/v1/verificaciones-sync`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "x-cron-secret": secret, apikey: anon, "Content-Type": "application/json" },
    cache: "no-store",
  });
  const body = await response.text();
  return new NextResponse(body, {
    status: response.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
