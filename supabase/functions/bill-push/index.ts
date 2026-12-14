// La Fragranza — "bill-push" Edge Function.
// GET            -> returns the Web Push public key (VAPID keys are created once and kept in public.app_secrets).
// POST {bill_id} -> called by the database when a bill is saved; pushes "New bill" to every admin device (once per bill).
// POST {test:true} with the admin's login token -> sends a test notification to that admin's devices.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); return k.default || Object.values(k)[0] as string; } catch { return ""; }
}
const sb = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const rs = (n: number) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

async function vapid(): Promise<Record<string, string>> {
  const read = async () => {
    const { data, error } = await sb.from("app_secrets").select("k,v").in("k", ["vapid_public", "vapid_private"]);
    if (error) throw new Error("read keys: " + error.message + " (server key " + (serverKey() ? serverKey().slice(0, 8) + "…" : "missing") + ")");
    return Object.fromEntries((data || []).map((r: { k: string; v: string }) => [r.k, r.v]));
  };
  let m = await read();
  if (!m.vapid_public || !m.vapid_private) {
    const k = webpush.generateVAPIDKeys();
    const { error } = await sb.from("app_secrets").upsert([{ k: "vapid_public", v: k.publicKey }, { k: "vapid_private", v: k.privateKey }], { onConflict: "k", ignoreDuplicates: true });
    if (error) throw new Error("save keys: " + error.message);
    m = await read();
  }
  webpush.setVapidDetails("https://vormirtech-ai.github.io/laFragranza-billing/", m.vapid_public, m.vapid_private);
  return m;
}

async function sendTo(userIds: string[], payload: Record<string, unknown>) {
  if (!userIds.length) return { sent: 0, failed: 0 };
  const { data: subs } = await sb.from("push_subs").select("id,subscription").in("user_id", userIds);
  let sent = 0, failed = 0;
  await Promise.all((subs || []).map(async (s: any) => {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify(payload), { TTL: 86400, urgency: "high" });
      sent++;
    } catch (e) {
      failed++;
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from("push_subs").delete().eq("id", s.id);
    }
  }));
  return { sent, failed };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const m = await vapid();
    if (req.method === "GET") return json({ publicKey: m.vapid_public });

    const body = await req.json().catch(() => ({}));

    if (body.test) {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = await sb.auth.getUser(token);
      if (!u?.user) return json({ error: "not signed in" }, 401);
      const { data: p } = await sb.from("profiles").select("role").eq("id", u.user.id).maybeSingle();
      if (p?.role !== "admin") return json({ error: "admins only" }, 403);
      return json(await sendTo([u.user.id], { title: "La Fragranza", body: "Bill notifications are working on this phone ✓", tag: "lf-test" }));
    }

    const billId = body.bill_id;
    if (!billId) return json({ error: "bill_id missing" }, 400);
    const { data: b } = await sb.from("bills").select("*").eq("id", billId).maybeSingle();
    if (!b) return json({ skip: "no such bill" });
    const { error: dup } = await sb.from("push_log").insert({ bill_id: billId });
    if (dup) return json({ skip: "already sent" });
    const { data: maker } = await sb.from("profiles").select("role").eq("id", b.created_by).maybeSingle();
    if (maker?.role === "admin") return json({ skip: "bill made by admin" });

    const { data: admins } = await sb.from("profiles").select("id").eq("role", "admin");
    const items = (b.items || []).map((l: { name: string; ml: number; qty: number }) => `${l.name} ${l.ml}ml${l.qty > 1 ? " ×" + l.qty : ""}`).join(", ");
    const res = await sendTo((admins || []).map((a: { id: string }) => a.id), {
      title: `New bill ${b.no} · ${rs(b.total)}`,
      body: `${b.cashier_name || "Shop"}${b.cust ? " · " + b.cust : ""}\n${items}`,
      billId: b.id,
      tag: b.id,
    });
    return json(res);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
