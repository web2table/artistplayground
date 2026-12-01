import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-monitor-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders } });

type Probe = { service_key: string; service_name: string; status: "operational" | "degraded" | "down"; latency_ms: number | null; message: string };
const timedFetch = async (url: string, init: RequestInit = {}, timeoutMs = 8000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, redirect: "follow" });
    return { response, latency: Math.round(performance.now() - started) };
  } finally { clearTimeout(timer); }
};
async function statusPageProbe(key: string, name: string, url: string): Promise<Probe> {
  try {
    const { response, latency } = await timedFetch(url, { headers: { "Accept": "application/json" } });
    if (!response.ok) return { service_key: key, service_name: name, status: response.status >= 500 ? "down" : "degraded", latency_ms: latency, message: `Status endpoint returned HTTP ${response.status}.` };
    const data = await response.json();
    const indicator = data?.status?.indicator;
    const status = indicator === "none" ? "operational" : indicator === "minor" ? "degraded" : indicator === "major" || indicator === "critical" ? "down" : "degraded";
    return { service_key: key, service_name: name, status, latency_ms: latency, message: data?.status?.description || `Provider status: ${indicator || "unknown"}.` };
  } catch (error) {
    return { service_key: key, service_name: name, status: "down", latency_ms: null, message: error instanceof Error ? error.message.slice(0, 240) : "Status endpoint unreachable." };
  }
}
async function sendAlert(db: ReturnType<typeof createClient>, incident: any, recovered: boolean) {
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("TICKET_EMAIL_FROM");
  if (!resendKey || !from) {
    console.error("API health alert email skipped: RESEND_API_KEY or TICKET_EMAIL_FROM is not configured.");
    return;
  }
  const { data: admins, error } = await db.from("staff_profiles").select("user_id,display_name").eq("role", "system_admin").eq("active", true);
  if (error || !admins?.length) {
    console.error("API health alert recipients could not be loaded.", error);
    return;
  }
  const recipients: string[] = [];
  for (const admin of admins) {
    const { data } = await db.auth.admin.getUserById(admin.user_id);
    if (data.user?.email) recipients.push(data.user.email);
  }
  if (!recipients.length) return;
  const label = incident.service_key.replaceAll("_", " ").replace(/\b\w/g, (m: string) => m.toUpperCase());
  const subject = recovered ? `[Recovered] Artist Playground · ${label}` : `[Service alert] Artist Playground · ${label} is ${incident.status}`;
  const summary = recovered
    ? `${label} has returned to operational status.`
    : `${label} is reporting ${incident.status} status. ${incident.summary || ""}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:24px auto;padding:24px;color:#17202a;border:1px solid #e5e7eb;border-radius:12px"><div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#008db5">ARTIST PLAYGROUND · SYSTEM HEALTH</div><h2 style="margin:16px 0 8px">${recovered ? "Service recovered" : "Service health alert"}</h2><p>${summary}</p><p style="color:#667085;font-size:13px">Incident started: ${new Date(incident.started_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</p><p style="color:#667085;font-size:13px">Open System Admin → API Health for current status and history.</p></div>`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${resendKey}`, "Content-Type": "application/json", "Idempotency-Key": `ap-health-${incident.id}-${recovered ? "recovered" : incident.status}` },
    body: JSON.stringify({ from, to: recipients, subject, html }),
  });
  if (!response.ok) console.error("API health alert email failed.", response.status, (await response.text()).slice(0, 400));
}
async function runChecks(db: ReturnType<typeof createClient>, supabaseUrl: string) {
  const probes = await Promise.all([
    (async (): Promise<Probe> => {
      try {
        const { response, latency } = await timedFetch("https://artplayg.com/", { method: "GET" });
        return { service_key: "hostinger_website", service_name: "Hostinger · Next.js website", status: response.status < 400 ? "operational" : response.status < 500 ? "degraded" : "down", latency_ms: latency, message: `Website returned HTTP ${response.status}.` };
      } catch (error) { return { service_key: "hostinger_website", service_name: "Hostinger · Next.js website", status: "down", latency_ms: null, message: error instanceof Error ? error.message.slice(0, 240) : "Website unreachable." }; }
    })(),
    (async (): Promise<Probe> => {
      const started = performance.now();
      const { error, count } = await db.from("staff_profiles").select("user_id", { count: "exact", head: true });
      const latency = Math.round(performance.now() - started);
      return { service_key: "supabase_database", service_name: "Supabase · Database", status: error ? "down" : latency > 2500 ? "degraded" : "operational", latency_ms: latency, message: error ? error.message.slice(0, 240) : `Database query succeeded; ${count ?? 0} management profiles.` };
    })(),
    (async (): Promise<Probe> => {
      try {
        const { response, latency } = await timedFetch(`${supabaseUrl}/functions/v1/public-ticket-catalog`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        return { service_key: "supabase_edge_functions", service_name: "Supabase · Edge Functions", status: response.ok ? "operational" : response.status < 500 ? "degraded" : "down", latency_ms: latency, message: `Public ticket catalog returned HTTP ${response.status}.` };
      } catch (error) { return { service_key: "supabase_edge_functions", service_name: "Supabase · Edge Functions", status: "down", latency_ms: null, message: error instanceof Error ? error.message.slice(0, 240) : "Edge Function unreachable." }; }
    })(),
    (async (): Promise<Probe> => {
      try {
        const { response, latency } = await timedFetch("https://api.paymongo.com/v1/payment_methods", { method: "GET", headers: { "Accept": "application/json" } });
        if (response.status === 401 || response.status === 403) return { service_key: "paymongo", service_name: "PayMongo · API connectivity", status: "operational", latency_ms: latency, message: `PayMongo API is reachable; unauthenticated probe was rejected as expected (HTTP ${response.status}). This does not validate account credentials or payment processing.` };
        return { service_key: "paymongo", service_name: "PayMongo · API connectivity", status: response.status < 400 ? "operational" : response.status < 500 ? "degraded" : "down", latency_ms: latency, message: `PayMongo API returned HTTP ${response.status}.` };
      } catch (error) { return { service_key: "paymongo", service_name: "PayMongo · API connectivity", status: "down", latency_ms: null, message: error instanceof Error ? error.message.slice(0, 240) : "PayMongo API unreachable." }; }
    })(),
    statusPageProbe("resend", "Resend · Email platform status", "https://resend-status.com/api/v2/status.json"),
  ]);
  for (const probe of probes) {
    const { data: previousRows } = await db.from("api_health_checks").select("status").eq("service_key", probe.service_key).order("checked_at", { ascending: false }).limit(1);
    const previousStatus = previousRows?.[0]?.status;
    const { error: insertError } = await db.from("api_health_checks").insert({ service_key: probe.service_key, status: probe.status, latency_ms: probe.latency_ms, message: probe.message });
    if (insertError) console.error("Unable to store health check.", probe.service_key, insertError);
    const { data: openIncident } = await db.from("api_health_incidents").select("*").eq("service_key", probe.service_key).is("resolved_at", null).order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (probe.status !== "operational" && previousStatus && previousStatus !== "operational") {
      if (!openIncident) {
        const { data: incident } = await db.from("api_health_incidents").insert({ service_key: probe.service_key, status: probe.status, summary: probe.message }).select("*").single();
        if (incident) await sendAlert(db, incident, false);
      } else if (openIncident.status !== probe.status) {
        const { data: updated } = await db.from("api_health_incidents").update({ status: probe.status, summary: probe.message }).eq("id", openIncident.id).select("*").single();
        if (updated) await sendAlert(db, updated, false);
      }
    } else if (probe.status === "operational" && previousStatus === "operational" && openIncident) {
      const { data: resolved } = await db.from("api_health_incidents").update({ status: "resolved", resolved_at: new Date().toISOString() }).eq("id", openIncident.id).select("*").single();
      if (resolved) await sendAlert(db, resolved, true);
    }
  }
  await db.from("api_health_checks").delete().lt("checked_at", new Date(Date.now() - 90 * 86400000).toISOString());
  return probes;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Server configuration is incomplete." }, 500);
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let body: { action?: string } = {};
  try { body = await req.json(); } catch { return json({ error: "Invalid request body." }, 400); }

  const monitorToken = req.headers.get("x-monitor-token") || "";
  let isScheduler = false;
  if (monitorToken) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(monitorToken));
    const tokenHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
    const { data: config } = await db.from("api_health_monitor_config").select("cron_token_hash").eq("id", true).maybeSingle();
    isScheduler = !!config?.cron_token_hash && config.cron_token_hash === tokenHash;
    if (!isScheduler) return json({ error: "Unauthorized monitor token." }, 401);
  } else {
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) return json({ error: "Unauthorized." }, 401);
    const auth = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: authError } = await auth.auth.getUser(token);
    if (authError || !userData.user) return json({ error: "Unauthorized." }, 401);
    const { data: profile } = await db.from("staff_profiles").select("active,role").eq("user_id", userData.user.id).maybeSingle();
    if (!profile?.active || profile.role !== "system_admin") return json({ error: "An active System Admin account is required." }, 403);
  }

  if (body.action === "check") {
    const probes = await runChecks(db, supabaseUrl);
    return json({ ok: true, checked_at: new Date().toISOString(), probes });
  }
  if (body.action === "history") {
    const [checks, incidents] = await Promise.all([
      db.from("api_health_checks").select("id,service_key,status,latency_ms,message,checked_at").order("checked_at", { ascending: false }).limit(250),
      db.from("api_health_incidents").select("id,service_key,status,summary,started_at,resolved_at,last_notified_at").order("started_at", { ascending: false }).limit(30),
    ]);
    if (checks.error || incidents.error) return json({ error: "Unable to load health history." }, 500);
    const latest: Record<string, unknown> = {};
    for (const check of checks.data || []) if (!latest[check.service_key]) latest[check.service_key] = check;
    return json({ ok: true, latest, checks: checks.data || [], incidents: incidents.data || [] });
  }
  return json({ error: "Unsupported action." }, 400);
});
