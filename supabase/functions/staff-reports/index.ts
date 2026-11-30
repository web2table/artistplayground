import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function money(value: number) { return Math.round(value * 100) / 100; }

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token || token === authorization) return json({ error: "Unauthorized." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Server configuration is incomplete." }, 500);

  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Unauthorized." }, 401);

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile, error: profileError } = await db.from("staff_profiles")
    .select("role,active").eq("user_id", authData.user.id).maybeSingle();
  if (profileError) return json({ error: "Unable to verify staff access." }, 500);
  if (!profile?.active || !["staff", "system_admin"].includes(profile.role))
    return json({ error: "An active staff account is required." }, 403);

  let body: { production_id?: string | null };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const productionId = typeof body.production_id === "string" && body.production_id.trim()
    ? body.production_id.trim()
    : "";
  if (productionId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productionId))
    return json({ error: "Invalid production selection." }, 400);

  const [paymentsResult, refundsResult, ticketsResult, categoriesResult, performancesResult, productionsResult, pendingResult] = await Promise.all([
    db.from("payments").select("id,booking_id,method,amount,currency,created_at").eq("status", "paid").order("created_at", { ascending: false }).limit(5000),
    db.from("refunds").select("booking_id,amount,created_at").eq("status", "succeeded").order("created_at", { ascending: false }).limit(5000),
    db.from("tickets").select("id,booking_id,performance_id,ticket_category_id,status,issued_at,redeemed_at").order("issued_at", { ascending: false }).limit(10000),
    db.from("ticket_categories").select("id,name,price,performance_id").limit(5000),
    db.from("performances").select("id,production_id,starts_at,venue_name,status").limit(5000),
    db.from("productions").select("id,title,status").limit(2000),
    db.from("bookings").select("id", { count: "exact", head: true }).eq("status", "pending_payment"),
  ]);
  const failures = [paymentsResult, refundsResult, ticketsResult, categoriesResult, performancesResult, productionsResult]
    .filter((r: any) => r.error);
  if (failures.length || pendingResult.error) {
    console.error("Staff reports query failed", failures.map((r: any) => r.error), pendingResult.error);
    return json({ error: "Unable to load reporting data. Please refresh and try again." }, 500);
  }

  const allTickets = ticketsResult.data ?? [];
  const categoryById = new Map((categoriesResult.data ?? []).map(c => [c.id, c]));
  const performanceById = new Map((performancesResult.data ?? []).map(p => [p.id, p]));
  const productionById = new Map((productionsResult.data ?? []).map(p => [p.id, p]));
  const productionTickets = allTickets.filter(ticket => {
    if (!productionId) return true;
    const performance: any = performanceById.get(ticket.performance_id);
    return performance?.production_id === productionId;
  });
  // A production report is lifetime ticket sales, not a date-windowed transaction report.
  // Keep refunded tickets in gross sales, then subtract successful refunds below.
  const soldTickets = productionTickets.filter(ticket => ["issued", "redeemed", "refunded"].includes(ticket.status));
  const bookingIds = new Set(soldTickets.map(ticket => ticket.booking_id));
  const bookingTicketValues = new Map<string, number>();
  const selectedProductionTicketValues = new Map<string, number>();
  const allSoldTickets = allTickets.filter(ticket => ["issued", "redeemed", "refunded"].includes(ticket.status));
  for (const ticket of allSoldTickets) {
    const category: any = categoryById.get(ticket.ticket_category_id);
    if (!category) continue;
    const value = Number(category.price);
    bookingTicketValues.set(ticket.booking_id, (bookingTicketValues.get(ticket.booking_id) ?? 0) + value);
    const performance: any = performanceById.get(ticket.performance_id);
    if (performance && (!productionId || performance.production_id === productionId)) {
      selectedProductionTicketValues.set(ticket.booking_id, (selectedProductionTicketValues.get(ticket.booking_id) ?? 0) + value);
    }
  }
  const grossTicketSales = soldTickets.reduce((sum, ticket) => {
    const category: any = categoryById.get(ticket.ticket_category_id);
    return sum + (category ? Number(category.price) : 0);
  }, 0);
  const refunds = (refundsResult.data ?? []).filter(refund => bookingIds.has(refund.booking_id));
  // When one booking contains tickets for multiple productions, attribute its refund
  // proportionally by ticket face value rather than assigning the entire refund to each.
  const refundTotal = refunds.reduce((sum, refund) => {
    const bookingTotal = bookingTicketValues.get(refund.booking_id) ?? 0;
    const selectedValue = selectedProductionTicketValues.get(refund.booking_id) ?? 0;
    const share = productionId && bookingTotal > 0 ? selectedValue / bookingTotal : 1;
    return sum + Number(refund.amount) * share;
  }, 0);
  const payments = (paymentsResult.data ?? []).filter(payment => bookingIds.has(payment.booking_id));
  const paymentTotal = payments.reduce((sum, payment) => {
    const bookingTotal = bookingTicketValues.get(payment.booking_id) ?? 0;
    const selectedValue = selectedProductionTicketValues.get(payment.booking_id) ?? 0;
    const share = productionId && bookingTotal > 0 ? selectedValue / bookingTotal : 1;
    return sum + Number(payment.amount) * share;
  }, 0);

  const byProduction = new Map<string, { production_id: string; title: string; tickets_sold: number; ticket_value: number; admissions: number; performances: Map<string, any> }>();
  const byPerformance = new Map<string, { id: string; title: string; starts_at: string; venue_name: string; status: string; tickets_sold: number; ticket_value: number; admissions: number }>();
  let ticketsSold = 0;
  let admissions = 0;
  let completedShowTickets = 0;
  let completedShowAdmissions = 0;
  const paymentMix = new Map<string, { method: string; transactions: number; amount: number }>();

  for (const p of payments) {
    const row = paymentMix.get(p.method) ?? { method: p.method, transactions: 0, amount: 0 };
    row.transactions += 1; row.amount += Number(p.amount); paymentMix.set(p.method, row);
  }

  for (const ticket of soldTickets) {
    const category: any = categoryById.get(ticket.ticket_category_id);
    const performance: any = performanceById.get(ticket.performance_id);
    if (!category || !performance) continue;
    const production: any = productionById.get(performance.production_id);
    const title = production?.title ?? "Unknown production";
    const faceValue = Number(category.price);
    const admitted = ticket.status === "redeemed";
    const validTicket = ticket.status === "issued" || ticket.status === "redeemed";
    ticketsSold += 1;
    if (admitted) admissions += 1;
    if (validTicket && performance.status === "completed") {
      completedShowTickets += 1;
      if (admitted) completedShowAdmissions += 1;
    }

    const productionRow = byProduction.get(performance.production_id) ?? {
      production_id: performance.production_id, title, tickets_sold: 0, ticket_value: 0, admissions: 0, performances: new Map(),
    };
    productionRow.tickets_sold += 1;
    productionRow.ticket_value += faceValue;
    if (admitted) productionRow.admissions += 1;
    byProduction.set(performance.production_id, productionRow);

    const performanceRow = byPerformance.get(performance.id) ?? {
      id: performance.id, title, starts_at: performance.starts_at, venue_name: performance.venue_name,
      status: performance.status, tickets_sold: 0, ticket_value: 0, admissions: 0,
    };
    performanceRow.tickets_sold += 1;
    performanceRow.ticket_value += faceValue;
    if (admitted) performanceRow.admissions += 1;
    byPerformance.set(performance.id, performanceRow);
  }

  const pendingBookings = pendingResult.count ?? 0;
  const result = {
    ok: true,
    generated_at: new Date().toISOString(),
    filters: { production_id: productionId },
    available_productions: (productionsResult.data ?? []).map(p => ({ id: p.id, title: p.title, status: p.status })).sort((a, b) => a.title.localeCompare(b.title)),
    metrics: {
      paid_revenue: money(paymentTotal),
      gross_ticket_sales: money(grossTicketSales),
      net_ticket_sales: money(grossTicketSales - refundTotal),
      successful_refunds: money(refundTotal),
      net_revenue: money(paymentTotal - refundTotal),
      paid_transactions: payments.length,
      tickets_sold: ticketsSold,
      admissions,
      completed_show_attendance_rate: completedShowTickets ? Math.round(completedShowAdmissions / completedShowTickets * 1000) / 10 : null,
      completed_show_tickets: completedShowTickets,
      completed_show_admissions: completedShowAdmissions,
      pending_bookings: pendingBookings,
    },
    payment_methods: [...paymentMix.values()].map(x => ({ ...x, amount: money(x.amount) })).sort((a, b) => b.amount - a.amount),
    productions: [...byProduction.values()].map(x => ({
      production_id: x.production_id, title: x.title, tickets_sold: x.tickets_sold,
      ticket_value: money(x.ticket_value), admissions: x.admissions,
    })).sort((a, b) => b.ticket_value - a.ticket_value),
    performances: [...byPerformance.values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map(x => ({ ...x, ticket_value: money(x.ticket_value) })),
  };

  await db.from("audit_logs").insert({
    actor_user_id: authData.user.id,
    action: "staff_reports_viewed",
    entity_type: "report",
    details: { production_id: productionId || null, tickets_sold: ticketsSold, gross_ticket_sales: money(grossTicketSales), net_ticket_sales: money(grossTicketSales - refundTotal) },
  });
  return json(result);
});
