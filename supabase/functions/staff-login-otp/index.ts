import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

// This endpoint has its own password, staff-role, OTP and rate-limit checks.
 // It does not use browser cookies, so wildcard CORS is appropriate and avoids
 // blocking the current production hostname when it changes.
const responseHeaders = (_origin: string) => ({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
});

const json = (origin: string, body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: responseHeaders(origin) });

const encoder = new TextEncoder();

async function hmac(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
  return Array.from(signature, byte => byte.toString(16).padStart(2, "0")).join("");
}

function createOtp() {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return String(values[0] % 1_000_000).padStart(6, "0");
}

function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}${"•".repeat(Math.max(2, Math.min(8, local.length - visible.length)))}@${domain}`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]!));
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") ?? "";
  if (req.method === "OPTIONS") return new Response("ok", { headers: responseHeaders(origin) });
  if (req.method !== "POST") return json(origin, { error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const smtpHost = Deno.env.get("SMTP_HOST");
  const smtpPort = Number(Deno.env.get("SMTP_PORT") ?? "465");
  const smtpUser = Deno.env.get("SMTP_USER");
  const smtpPass = Deno.env.get("SMTP_PASS");
  const fromEmail = Deno.env.get("OTP_FROM_EMAIL");
  const fromName = Deno.env.get("OTP_FROM_NAME") ?? "Artist Playground Security";

  if (!supabaseUrl || !anonKey || !serviceKey || !smtpHost || !smtpUser || !smtpPass || !fromEmail || !Number.isInteger(smtpPort)) {
    return json(origin, { error: "Login verification is not configured. Contact your system administrator." }, 500);
  }

  let body: { action?: string; email?: string; password?: string; challenge_id?: string; code?: string };
  try { body = await req.json(); } catch { return json(origin, { error: "Invalid request." }, 400); }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (body.action === "request") {
    const requestStartedAt = performance.now();
    const timings: Record<string, number> = {};
    const mark = (stage: string, started: number) => { timings[stage] = Math.round(performance.now() - started); };
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length > 1024) {
      return json(origin, { error: "Enter a valid email address and password." }, 400);
    }

    // Verify the first factor without persisting or returning its session to the browser.
    const auth = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    let stageStartedAt = performance.now();
    const { data: authData, error: authError } = await auth.auth.signInWithPassword({ email, password });
    mark("password_auth_ms", stageStartedAt);
    if (authError || !authData.user || authData.user.email?.toLowerCase() !== email) {
      return json(origin, { error: "Unable to sign in with those credentials." }, 401);
    }

    stageStartedAt = performance.now();
    const { data: profile, error: profileError } = await admin
      .from("staff_profiles").select("role, active").eq("user_id", authData.user.id).maybeSingle();
    mark("role_check_ms", stageStartedAt);
    if (profileError) return json(origin, { error: "Unable to verify management permissions." }, 500);
    if (!profile?.active || !["staff", "system_admin"].includes(profile.role)) {
      return json(origin, { error: "This account is not authorized for management access." }, 403);
    }

    const now = Date.now();
    const cutoff = new Date(now - 15 * 60 * 1000).toISOString();
    const ip = req.headers.get("cf-connecting-ip")
      ?? req.headers.get("x-real-ip")
      ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      ?? "unknown";
    const ipHash = await hmac(`ip:${ip}`, serviceKey);

    stageStartedAt = performance.now();
    const [{ count: emailCount, error: emailCountError }, { count: ipCount, error: ipCountError }, { data: latest, error: latestError }] = await Promise.all([
      admin.from("staff_login_otp_challenges").select("id", { count: "exact", head: true }).eq("email", email).gt("created_at", cutoff),
      admin.from("staff_login_otp_challenges").select("id", { count: "exact", head: true }).eq("request_ip_hash", ipHash).gt("created_at", cutoff),
      admin.from("staff_login_otp_challenges").select("created_at").eq("email", email).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    mark("rate_limit_queries_ms", stageStartedAt);
    if (emailCountError || ipCountError || latestError) return json(origin, { error: "Unable to start email verification." }, 500);
    if (latest?.created_at && now - new Date(latest.created_at).getTime() < 60_000) {
      return json(origin, { error: "Please wait one minute before requesting another code." }, 429);
    }
    if ((emailCount ?? 0) >= 5 || (ipCount ?? 0) >= 10) {
      return json(origin, { error: "Too many verification requests. Please try again in 15 minutes." }, 429);
    }

    const code = createOtp();
    const expiresAt = new Date(now + 5 * 60 * 1000).toISOString();
    const codeHash = await hmac(`staff-login:${authData.user.id}:${code}`, serviceKey);
    const issuedAt = new Date(now).toISOString();

    stageStartedAt = performance.now();
    await admin.from("staff_login_otp_challenges")
      .update({ consumed_at: issuedAt }).eq("user_id", authData.user.id).is("consumed_at", null);

    const { data: challenge, error: insertError } = await admin
      .from("staff_login_otp_challenges")
      .insert({
        user_id: authData.user.id,
        email,
        code_hash: codeHash,
        request_ip_hash: ipHash,
        expires_at: expiresAt,
      })
      .select("id").single();
    mark("challenge_persistence_ms", stageStartedAt);
    if (insertError || !challenge) return json(origin, { error: "Unable to create the verification code." }, 500);

    const html = `<!doctype html><html><body style="margin:0;padding:32px;background:#ffffff;font-family:Arial,sans-serif;color:#f4f6f8"><div style="max-width:520px;margin:0 auto;padding:32px;background:#111820;border:1px solid #293746;border-radius:14px;text-align:center"><div style="text-align:center;margin:0 0 22px"><img src="https://ouxwimiirtopfkbbgpmg.supabase.co/storage/v1/object/public/email-assets/ap.jpg" alt="Artist Playground logo" width="176" style="display:block;width:176px;max-width:100%;height:auto;margin:0 auto;object-fit:contain"></div><div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#00b8df">ARTIST PLAYGROUND</div><h1 style="font-size:24px;margin:22px 0 8px">Your sign-in verification code</h1><p style="color:#bdc7d2;line-height:1.6">Use this one-time code to finish signing in to the management workspace.</p><div style="margin:26px 0;padding:18px;text-align:center;border:1px solid #34495e;border-radius:10px;background:#080d13;font-size:34px;font-weight:800;letter-spacing:10px;color:#f5e900">${code}</div><p style="color:#bdc7d2;line-height:1.6">This code expires in 5 minutes and can be used once. If you did not try to sign in, you can ignore this email and consider changing your password.</p><p style="font-size:12px;color:#83909e;margin-top:26px">Artist Playground · Authorized personnel only.</p></div></body></html>`;

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    stageStartedAt = performance.now();
    try {
      await transporter.sendMail({
        from: { name: fromName, address: fromEmail },
        to: email,
        subject: "Your Artist Playground sign-in code",
        html,
        text: `Your Artist Playground sign-in code is ${code}. It expires in 5 minutes and can be used once.`,
      });
    } catch {
      await admin.from("staff_login_otp_challenges").update({ consumed_at: new Date().toISOString() }).eq("id", challenge.id);
      return json(origin, { error: "We could not send your verification email. Please check the security mailbox SMTP settings and try again." }, 502);
    } finally {
      mark("smtp_send_ms", stageStartedAt);
      transporter.close();
    }

    mark("total_request_ms", requestStartedAt);
    console.log("[staff-login-otp] request timings", JSON.stringify(timings));
    return json(origin, { ok: true, challenge_id: challenge.id, masked_email: maskEmail(email) });
  }

  if (body.action === "verify") {
    const challengeId = typeof body.challenge_id === "string" ? body.challenge_id : "";
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code)) {
      return json(origin, { error: "Enter the six-digit verification code." }, 400);
    }

    const { data: challenge, error: challengeError } = await admin
      .from("staff_login_otp_challenges")
      .select("user_id,email")
      .eq("id", challengeId).maybeSingle();
    if (challengeError || !challenge) return json(origin, { error: "This verification code is invalid or expired. Request a new one." }, 400);

    const codeHash = await hmac(`staff-login:${challenge.user_id}:${code}`, serviceKey);
    const { data: verification, error: verifyError } = await admin.rpc("verify_staff_login_email_otp", {
      p_challenge_id: challengeId,
      p_code_hash: codeHash,
    });
    if (verifyError) return json(origin, { error: "Unable to verify the code. Please try again." }, 500);
    if (verification !== "verified") {
      const message = verification === "locked"
        ? "Too many incorrect codes. Request a new verification code."
        : verification === "expired"
          ? "This code has expired. Request a new verification code."
          : "The verification code is incorrect or has already been used.";
      return json(origin, { error: message }, 400);
    }

    const [{ data: profile, error: profileError }, { data: authUser, error: authUserError }] = await Promise.all([
      admin.from("staff_profiles").select("role,active").eq("user_id", challenge.user_id).maybeSingle(),
      admin.auth.admin.getUserById(challenge.user_id),
    ]);
    if (profileError || authUserError || !profile?.active || !["staff", "system_admin"].includes(profile.role)
      || !authUser.user || authUser.user.email?.toLowerCase() !== challenge.email) {
      return json(origin, { error: "This account is no longer authorized. Contact your system administrator." }, 403);
    }

    // Mint a one-use Supabase Auth token only after the custom email challenge is consumed.
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: challenge.email,
    });
    const tokenHash = linkData?.properties?.hashed_token;
    if (linkError || !tokenHash) return json(origin, { error: "Verification succeeded, but a secure session could not be created. Request a new code." }, 500);

    const { error: auditError } = await admin.from("audit_logs").insert({
      actor_user_id: challenge.user_id,
      action: "staff_login_email_otp_verified",
      entity_type: "staff_profile",
      entity_id: challenge.user_id,
      details: { role: profile.role, method: "password_and_email_otp" },
    });
    if (auditError) return json(origin, { error: "Unable to record the sign-in security event. Please try again." }, 500);

    return json(origin, { ok: true, token_hash: tokenHash });
  }

  return json(origin, { error: "Unsupported action." }, 400);
});
