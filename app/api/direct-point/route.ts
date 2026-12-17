import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/config";

/**
 * 다이렉트 포인트 체크리스트(public/direct-point) 상태 저장.
 * 앱 로그인과 무관하다. 링크의 키(Authorization: Bearer)가 등록된 키일 때만 읽고 쓴다.
 * 키 대조와 저장은 Supabase 함수(direct_point_get / direct_point_put)가 한다. supabase/schema.sql 참고.
 */
export const dynamic = "force-dynamic";

const MAX_BYTES = 1_000_000;
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

function open(req: Request) {
  const key = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!key) return { fail: json({ error: "unauthorized" }, 401) };
  if (!isSupabaseConfigured()) return { fail: json({ error: "storage not configured" }, 503) };
  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return { key, db };
}

export async function GET(req: Request) {
  const o = open(req);
  if (o.fail) return o.fail;
  const { data, error } = await o.db.rpc("direct_point_get", { k: o.key });
  if (error) return json({ error: "storage error" }, 502);
  if (data == null) return json({ error: "unauthorized" }, 401);
  return json(data);
}

export async function PUT(req: Request) {
  const o = open(req);
  if (o.fail) return o.fail;
  const text = await req.text();
  if (text.length > MAX_BYTES) return json({ error: "too large" }, 413);
  let body: { items?: unknown; t?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: "bad json" }, 400);
  }
  if (!body || typeof body.items !== "object" || body.items === null) return json({ error: "bad body" }, 400);
  const { data, error } = await o.db.rpc("direct_point_put", {
    k: o.key,
    d: { items: body.items, t: Number(body.t) || Date.now() },
  });
  if (error) return json({ error: "storage error" }, 502);
  if (!data) return json({ error: "unauthorized" }, 401);
  return json({ ok: true });
}
