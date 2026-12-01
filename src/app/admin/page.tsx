'use client';

import { useCallback, useEffect, useState } from 'react';
import { appPath, createAdminSupabaseBrowserClient } from '@/lib/supabase/browser';

type StaffRecord = {
  user_id: string;
  display_name: string;
  email: string;
  role: 'staff' | 'system_admin';
  active: boolean;
  email_confirmed: boolean;
  invited_at: string | null;
  last_sign_in_at: string | null;
  created_at: string;
};

export default function AdminDashboardPage() {
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [staffName, setStaffName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [roleMenuId, setRoleMenuId] = useState('');
  const [roleMenuPosition, setRoleMenuPosition] = useState<{top:number;left:number;width:number}|null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState<'success' | 'error'>('success');
  const [activeSection, setActiveSection] = useState<'overview' | 'productions' | 'payments' | 'email' | 'monitoring' | 'apiHealth' | 'security' | 'staff' | 'maintenance'>('overview');
  type AdminCategory = { id: string; name: string; price: number; allocation: number; reserved_count: number; sold_count: number; active: boolean };
  type AdminPerformance = { id: string; starts_at: string; venue_name: string; capacity: number; status: string; ticket_categories: AdminCategory[] };
  type AdminProduction = { id: string; slug: string; title: string; description: string | null; status: string; performances: AdminPerformance[] };
  const [productions, setProductions] = useState<AdminProduction[]>([]);
  const [productionsLoading, setProductionsLoading] = useState(false);
  const [productionsError, setProductionsError] = useState('');
  type RelatedBooking = { booking_reference?: string; purchaser_name?: string };
  type PaymentRow = { id: string; booking_id: string; method: string; provider: string; amount: number; currency: string; status: string; verified_at: string | null; failure_reason: string | null; created_at: string; bookings: RelatedBooking | null };
  type EmailRow = { id: string; booking_id: string; recipient_email: string; provider: string; attempt_number: number; status: string; error_message: string | null; sent_at: string | null; created_at: string; bookings: Pick<RelatedBooking, 'booking_reference'> | null };
  type WebhookRow = { event_id: string; event_type: string; livemode: boolean; processed_at: string };
  type AuditRow = { id: number; action: string; entity_type: string; entity_id: string | null; details: Record<string, unknown>; created_at: string };
  type ScanRow = { id: string; scan_result: string; scanned_at: string; device_label: string | null; tickets: { ticket_reference: string; attendees: { full_name: string } | null } | null };
  type SystemSignals = { active_staff_accounts: number; pending_payments: number; failed_or_bounced_emails: number; recent_ticket_scans: number; denied_entries: number };
  const [operations, setOperations] = useState<{payments:PaymentRow[];payment_counts_recent:Record<string,number>;email_deliveries:EmailRow[];email_counts_recent:Record<string,number>;webhook_events:WebhookRow[];audit_logs:AuditRow[];ticket_scans:ScanRow[];system_signals:SystemSignals} | null>(null);
  const [operationsLoading, setOperationsLoading] = useState(false);
  const [operationsError, setOperationsError] = useState('');
  type HealthCheck = { id:number; service_key:string; status:'operational'|'degraded'|'down'; latency_ms:number|null; message:string|null; checked_at:string };
  type HealthIncident = { id:number; service_key:string; status:'degraded'|'down'|'resolved'; summary:string; started_at:string; resolved_at:string|null; last_notified_at:string|null };
  const [healthChecks, setHealthChecks] = useState<HealthCheck[]>([]);
  const [healthLatest, setHealthLatest] = useState<Record<string,HealthCheck>>({});
  const [healthIncidents, setHealthIncidents] = useState<HealthIncident[]>([]);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthRunning, setHealthRunning] = useState(false);
  const [healthError, setHealthError] = useState('');
  const [overview, setOverview] = useState<{metrics:{active_productions:number;upcoming_performances:number;tickets_issued:number;pending_bookings:number;paid_revenue:number};upcoming:{id:string;title:string;starts_at:string;venue_name:string;remaining:number}[];recent_bookings:{booking_reference:string;purchaser_name:string;status:string;total_amount:number;currency:string;created_at:string}[]}|null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('We are making improvements to our website. We will be back soon. Thank you for your patience!');
  const [maintenanceLoading, setMaintenanceLoading] = useState(false);
  const [maintenanceError, setMaintenanceError] = useState('');
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const [listPages, setListPages] = useState<Record<string, number>>({});
  const pageSize = 10;
  const currentPage = (key: string) => listPages[key] || 1;
  const pageItems = <T,>(key: string, items: T[]) => { const page = Math.min(currentPage(key), Math.max(1, Math.ceil(items.length / pageSize))); return items.slice((page - 1) * pageSize, page * pageSize); };
  const renderPagination = (key: string, total: number) => {
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(currentPage(key), pages);
    if (total <= pageSize) return null;
    return <div className="admin-pagination"><span>Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</span><div><button type="button" disabled={page <= 1} onClick={() => setListPages(previous => ({ ...previous, [key]: page - 1 }))}>Previous</button><span>Page {page} of {pages}</span><button type="button" disabled={page >= pages} onClick={() => setListPages(previous => ({ ...previous, [key]: page + 1 }))}>Next</button></div></div>;
  };

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true); setOverviewError('');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('staff-overview', { body: {} });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to load overview.');
      setOverview(data);
    } catch (error) {
      setOverviewError(error instanceof Error ? error.message : 'Unable to load overview.');
    } finally { setOverviewLoading(false); }
  }, []);

  const loadProductions = useCallback(async () => {
    setProductionsLoading(true); setProductionsError('');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('manage-productions', { body: { action: 'list' } });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to load productions.');
      setProductions(data.productions as AdminProduction[]);
    } catch (error) {
      setProductionsError(error instanceof Error ? error.message : 'Unable to load productions.');
    } finally { setProductionsLoading(false); }
  }, []);

  const loadOperations = useCallback(async () => {
    setOperationsLoading(true); setOperationsError('');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('system-admin-overview', { body: {} });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to load system operations.');
      setOperations(data);
    } catch (error) {
      setOperationsError(error instanceof Error ? error.message : 'Unable to load system operations.');
    } finally { setOperationsLoading(false); }
  }, []);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true); setHealthError('');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('api-health-monitor', { body: { action: 'history' } });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to load API health history.');
      setHealthChecks(data.checks || []);
      setHealthLatest(data.latest || {});
      setHealthIncidents(data.incidents || []);
    } catch (error) {
      setHealthError(error instanceof Error ? error.message : 'Unable to load API health history.');
    } finally { setHealthLoading(false); }
  }, []);

  useEffect(() => {
    if (activeSection !== 'apiHealth') return;
    const supabase = createAdminSupabaseBrowserClient();
    void loadHealth();
    const channel = supabase
      .channel('admin-api-health-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'api_health_checks' }, () => { void loadHealth(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'api_health_incidents' }, () => { void loadHealth(); })
      .subscribe((status: string) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setHealthError('Live updates are temporarily unavailable. Reconnecting…');
        }
      });
    return () => { void supabase.removeChannel(channel); };
  }, [activeSection, loadHealth]);

  async function runHealthCheck() {
    setHealthRunning(true); setHealthError('');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('api-health-monitor', { body: { action: 'check' } });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to run health checks.');
      await loadHealth();
      notify('Health checks completed.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to run health checks.';
      setHealthError(message);
      notify(message, 'error');
    } finally { setHealthRunning(false); }
  }

  const loadMaintenance = useCallback(async () => {
    setMaintenanceLoading(true);
    setMaintenanceError('');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('maintenance-control', { body: { action: 'status' } });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to load maintenance status.');
      setMaintenanceEnabled(data.enabled === true);
      if (typeof data.message === 'string' && data.message) setMaintenanceMessage(data.message);
    } catch (error) {
      setMaintenanceError(error instanceof Error ? error.message : 'Unable to load maintenance status.');
    } finally { setMaintenanceLoading(false); }
  }, []);

  async function updateMaintenance(enabled: boolean) {
    setMaintenanceBusy(true);
    setNotice('');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('maintenance-control', {
        body: { action: 'update', enabled, message: maintenanceMessage },
      });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to update maintenance mode.');
      setMaintenanceEnabled(data.enabled === true);
      notify(enabled ? 'Maintenance mode is now enabled. Public visitors will see the maintenance page.' : 'Maintenance mode is disabled. The public website is available again.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to update maintenance mode.', 'error');
    } finally { setMaintenanceBusy(false); }
  }

  const notify = (message: string, type: 'success' | 'error' = 'success') => {
    setNotice(message); setNoticeType(type);
  };

  const loadStaff = useCallback(async () => {
    const supabase = createAdminSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('manage-staff', { body: { action: 'list' } });
    if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to load management accounts.');
    setStaff(data.staff as StaffRecord[]);
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const supabase = createAdminSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { window.location.replace(appPath('/staff/login/')); return; }
        const { data: profile, error } = await supabase.from('staff_profiles')
          .select('display_name, role, active').eq('user_id', user.id).maybeSingle();
        if (error || !profile?.active || profile.role !== 'system_admin') {
          await supabase.auth.signOut({ scope: 'local' });
          window.location.replace(appPath('/staff/login/?error=unauthorized'));
          return;
        }
        if (active) {
          setStaffName(profile.display_name || user.email || 'System Admin');
          await Promise.all([loadStaff(), loadOverview(), loadOperations(), loadMaintenance()]);
        }
      } catch (error) {
        if (active) notify(error instanceof Error ? error.message : 'Unable to load the management workspace.', 'error');
      } finally { if (active) setLoading(false); }
    }
    void initialize();
    return () => { active = false; };
  }, [loadStaff, loadOverview, loadOperations, loadMaintenance]);

  async function inviteStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setInviteBusy(true); setNotice('');
    const form = new FormData(formElement);
    const email = String(form.get('email') ?? '').trim().toLowerCase();
    const display_name = String(form.get('display_name') ?? '').trim();
    const role = String(form.get('role') ?? 'staff');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('provision-staff', { body: { email, display_name, role } });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Invitation failed.');
      notify(`Invitation sent to ${email}.`);
      formElement.reset();
      await loadStaff();
    } catch (error) { notify(error instanceof Error ? error.message : 'Invitation failed.', 'error'); }
    finally { setInviteBusy(false); }
  }

  async function deleteStaff(member: StaffRecord) {
    if (member.active) { notify('Deactivate this account before deleting it.', 'error'); return; }
    const confirmed = window.confirm(`Permanently delete ${member.display_name} ( ${member.email} ) from Authentication and management accounts? This cannot be undone.`);
    if (!confirmed) return;
    setBusyId(member.user_id); setNotice('');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('manage-staff', {
        body: { action: 'delete', user_id: member.user_id },
      });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to permanently delete account.');
      notify(`${member.display_name}'s account was permanently deleted.`);
      await loadStaff();
    } catch (error) { notify(error instanceof Error ? error.message : 'Unable to permanently delete account.', 'error'); }
    finally { setBusyId(''); }
  }

  async function updateStaff(member: StaffRecord, changes: { role?: string; active?: boolean }) {
    setBusyId(member.user_id); setNotice('');
    try {
      const supabase = createAdminSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('manage-staff', {
        body: { action: 'update', user_id: member.user_id, ...changes },
      });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to update management account.');
      setRoleMenuId('');
      notify(`${member.display_name}'s account was updated.`);
      await loadStaff();
    } catch (error) { notify(error instanceof Error ? error.message : 'Unable to update management account.', 'error'); }
    finally { setBusyId(''); }
  }

  async function signOut() {
    const supabase = createAdminSupabaseBrowserClient();
    await supabase.auth.signOut({ scope: 'local' });
    window.location.replace(appPath('/staff/login/'));
  }

  const activeCount = staff.filter((member) => member.active).length;
  const pendingCount = staff.filter((member) => member.active && !member.email_confirmed).length;

  return (
    <div className="staff-admin">
      <aside className="admin-sidebar">
        <div className="sidebar-brand"><img className="admin-brand-logo" src={appPath('/ap.jpg')} alt="Artist Playground logo" /><span>ARTIST PLAYGROUND<small>SYSTEM ADMIN</small></span></div>
        <p className="sidebar-label">WORKSPACE</p>
        <button type="button" className={`sidebar-link ${activeSection === 'overview' ? 'active' : ''}`} onClick={() => setActiveSection('overview')}><span>▦</span> Overview</button>
        <button type="button" className={`sidebar-link ${activeSection === 'productions' ? 'active' : ''}`} onClick={() => { setActiveSection('productions'); void loadProductions(); }}><span>▣</span> Production management</button>
        <button type="button" className={`sidebar-link ${activeSection === 'payments' ? 'active' : ''}`} onClick={() => setActiveSection('payments')}><span>₱</span> Payment monitoring</button>
        <button type="button" className={`sidebar-link ${activeSection === 'email' ? 'active' : ''}`} onClick={() => setActiveSection('email')}><span>✉</span> Email delivery</button>
        <button type="button" className={`sidebar-link ${activeSection === 'monitoring' ? 'active' : ''}`} onClick={() => setActiveSection('monitoring')}><span>⌁</span> System monitoring</button>
        <button type="button" className={`sidebar-link ${activeSection === 'apiHealth' ? 'active' : ''}`} onClick={() => { setActiveSection('apiHealth'); void loadHealth(); }}><span>◉</span> API Health</button>
        <button type="button" className={`sidebar-link ${activeSection === 'security' ? 'active' : ''}`} onClick={() => { setActiveSection('security'); void Promise.all([loadStaff(), loadOperations()]); }}><span>♧</span> Security & access</button>
        <button type="button" className={`sidebar-link ${activeSection === 'staff' ? 'active' : ''}`} onClick={() => setActiveSection('staff')}><span>♙</span> Management accounts</button>
        <button type="button" className={`sidebar-link ${activeSection === 'maintenance' ? 'active' : ''}`} onClick={() => { setActiveSection('maintenance'); void loadMaintenance(); }}><span>☼</span> Maintenance mode</button>
        <div className="sidebar-bottom">
          <div className="signed-user"><span className="user-avatar">SA</span><span>{staffName || 'System Admin'}<small>System Admin</small></span></div>
          <button type="button" className="signout" onClick={signOut}>Sign out</button>
        </div>
      </aside>

      <main className="admin-main" id="staff">

        {notice && <div className={noticeType === 'success' ? 'notice success' : 'notice error'} role="status">{notice}</div>}

        {activeSection === 'overview' && <section className="admin-overview">
          {overviewLoading && !overview ? <div className="empty-state">Loading system overview…</div> : overviewError ? <div className="notice error" role="alert">{overviewError}</div> : overview && <>
            <section className="stats">
              <article className="stat-card"><span>Active productions</span><strong>{overview.metrics.active_productions}</strong><small>Published productions</small></article>
              <article className="stat-card"><span>Upcoming performances</span><strong>{overview.metrics.upcoming_performances}</strong><small>Scheduled performances</small></article>
              <article className="stat-card"><span>Tickets issued / redeemed</span><strong>{overview.metrics.tickets_issued}</strong><small>Ticket records in circulation</small></article>
              <article className="stat-card"><span>Pending bookings</span><strong>{overview.metrics.pending_bookings}</strong><small>Awaiting payment</small></article>
              <article className="stat-card"><span>Paid revenue</span><strong>₱{overview.metrics.paid_revenue.toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong><small>Recorded paid payments</small></article>
            </section>
            <section className="panel overview-panel"><div className="panel-heading"><div><h2>Upcoming performances</h2><p className="muted">Scheduled published productions.</p></div></div>
              {renderPagination('overview-upcoming', overview.upcoming.length)}{overview.upcoming.length ? pageItems('overview-upcoming', overview.upcoming).map(item => <div className="overview-row" key={item.id}><div><strong>{item.title}</strong><small>{new Date(item.starts_at).toLocaleString()} · {item.venue_name}</small></div><span>{item.remaining} seats remaining</span></div>) : <div className="empty-state">No upcoming performances.</div>}
            </section>
            <section className="panel overview-panel"><div className="panel-heading"><div><h2>Recent bookings</h2><p className="muted">Latest customer booking activity.</p></div></div>
              {renderPagination('overview-bookings', overview.recent_bookings.length)}{overview.recent_bookings.length ? pageItems('overview-bookings', overview.recent_bookings).map(item => <div className="overview-row" key={item.booking_reference}><div><strong>{item.purchaser_name}</strong><small>{item.booking_reference} · {new Date(item.created_at).toLocaleString()}</small></div><span>{item.status} · {item.currency} {Number(item.total_amount).toLocaleString()}</span></div>) : <div className="empty-state">No bookings recorded yet.</div>}
            </section>
          </>}
        </section>}

        {activeSection === 'productions' && <section className="admin-overview">
          {productionsLoading && !productions.length ? <div className="empty-state">Loading productions…</div> : productionsError ? <div className="notice error" role="alert">{productionsError}</div> : productions.length ? pageItems('productions', productions).map(show => <section className="panel overview-panel" key={show.id}>
            <div className="panel-heading"><div><h2>{show.title}</h2><p className="muted">{show.slug} · {show.status} · {show.performances.length} performance(s)</p></div><span className={`status ${show.status === 'published' ? 'active' : show.status === 'archived' ? 'inactive' : 'pending'}`}>{show.status}</span></div>
            {show.description && <p className="muted">{show.description}</p>}
            {show.performances.length ? show.performances.map(perf => {
              const allocated = perf.ticket_categories.reduce((sum, cat) => sum + cat.allocation, 0);
              const sold = perf.ticket_categories.reduce((sum, cat) => sum + cat.sold_count, 0);
              const reserved = perf.ticket_categories.reduce((sum, cat) => sum + cat.reserved_count, 0);
              return <div className="production-admin-performance" key={perf.id}>
                <div className="overview-row"><div><strong>{new Date(perf.starts_at).toLocaleString()} · {perf.venue_name}</strong><small>Capacity {perf.capacity} · {allocated} allocated · {sold} sold · {reserved} reserved</small></div><span className={`status ${perf.status === 'scheduled' ? 'active' : 'pending'}`}>{perf.status}</span></div>
                {perf.ticket_categories.length ? <div className="table-wrap"><table><thead><tr><th>CATEGORY</th><th>PRICE</th><th>ALLOCATION</th><th>SOLD</th><th>RESERVED</th><th>AVAILABILITY</th><th>STATUS</th></tr></thead><tbody>{perf.ticket_categories.map(cat => <tr key={cat.id}><td><strong>{cat.name}</strong></td><td>₱{Number(cat.price).toLocaleString('en-PH',{minimumFractionDigits:2})}</td><td>{cat.allocation}</td><td>{cat.sold_count}</td><td>{cat.reserved_count}</td><td>{Math.max(0,cat.allocation-cat.sold_count-cat.reserved_count)}</td><td><span className={`status ${cat.active ? 'active' : 'inactive'}`}>{cat.active ? 'Active' : 'Inactive'}</span></td></tr>)}</tbody></table></div> : <div className="empty-state">No ticket categories configured.</div>}
              </div>;
            }) : <div className="empty-state">No performances scheduled for this production.</div>}
          </section>) : <div className="empty-state">No productions found.</div>}{renderPagination('productions', productions.length)}
        </section>}

        {(activeSection === 'payments' || activeSection === 'email') && <section className="admin-overview">
          {operationsLoading && !operations ? <div className="empty-state">Loading operational records…</div> : operationsError ? <div className="notice error" role="alert">{operationsError}</div> : operations && <>
            {activeSection === 'payments' ? <>
              <section className="stats">
                {Object.entries(operations.payment_counts_recent).map(([status,count]) => <article className="stat-card" key={status}><span>{status.replaceAll('_',' ')}</span><strong>{count}</strong><small>Latest 1,000 payment records</small></article>)}
              </section>
              <section className="panel overview-panel"><div className="panel-heading"><div><h2>Recent payments</h2><p className="muted">Payment method, provider reference and verification state.</p></div></div>
                {renderPagination('payments', operations.payments.length)}{operations.payments.length ? <div className="table-wrap"><table><thead><tr><th>BOOKING</th><th>CUSTOMER</th><th>METHOD / PROVIDER</th><th>AMOUNT</th><th>STATUS</th><th>VERIFIED</th><th>CREATED</th></tr></thead><tbody>{pageItems('payments', operations.payments).map(row => <tr key={row.id}><td>{row.bookings?.booking_reference || row.booking_id}</td><td>{row.bookings?.purchaser_name || '—'}</td><td>{row.method} / {row.provider}</td><td>{row.currency} {Number(row.amount).toLocaleString()}</td><td><span className={`status ${row.status === 'paid' ? 'active' : row.status === 'failed' ? 'inactive' : 'pending'}`}>{row.status}</span>{row.failure_reason && <small>{row.failure_reason}</small>}</td><td>{row.verified_at ? new Date(row.verified_at).toLocaleString() : '—'}</td><td>{new Date(row.created_at).toLocaleString()}</td></tr>)}</tbody></table></div> : <div className="empty-state">No payment records found.</div>}
              </section>
              <section className="panel overview-panel"><div className="panel-heading"><div><h2>PayMongo webhook events</h2><p className="muted">Most recently processed payment notifications.</p></div></div>
                {renderPagination('webhooks', operations.webhook_events.length)}{operations.webhook_events.length ? pageItems('webhooks', operations.webhook_events).map(row => <div className="overview-row" key={row.event_id}><div><strong>{row.event_type}</strong><small>{row.event_id}</small></div><span>{row.livemode ? 'Live mode' : 'Test mode'} · {new Date(row.processed_at).toLocaleString()}</span></div>) : <div className="empty-state">No webhook events recorded.</div>}
              </section>
            </> : <>
              <section className="stats">
                {Object.entries(operations.email_counts_recent).map(([status,count]) => <article className="stat-card" key={status}><span>{status.replaceAll('_',' ')}</span><strong>{count}</strong><small>Latest 1,000 delivery attempts</small></article>)}
              </section>
              <section className="panel overview-panel"><div className="panel-heading"><div><h2>Recent email deliveries</h2><p className="muted">Delivery status from the email provider callback and send process.</p></div></div>
                {renderPagination('email-deliveries', operations.email_deliveries.length)}{operations.email_deliveries.length ? <div className="table-wrap"><table><thead><tr><th>BOOKING</th><th>RECIPIENT</th><th>PROVIDER</th><th>ATTEMPT</th><th>STATUS</th><th>SENT</th><th>CREATED</th></tr></thead><tbody>{pageItems('email-deliveries', operations.email_deliveries).map(row => <tr key={row.id}><td>{row.bookings?.booking_reference || row.booking_id}</td><td>{row.recipient_email}</td><td>{row.provider}</td><td>{row.attempt_number}</td><td><span className={`status ${row.status === 'delivered' || row.status === 'sent' ? 'active' : row.status === 'failed' || row.status === 'bounced' ? 'inactive' : 'pending'}`}>{row.status}</span>{row.error_message && <small>{row.error_message}</small>}</td><td>{row.sent_at ? new Date(row.sent_at).toLocaleString() : '—'}</td><td>{new Date(row.created_at).toLocaleString()}</td></tr>)}</tbody></table></div> : <div className="empty-state">No email delivery records found.</div>}
              </section>
            </>}
            <section className="panel overview-panel"><div className="panel-heading"><div><h2>Recent administrative activity</h2><p className="muted">Audit log entries from the last 30 days.</p></div></div>
              {renderPagination('audit-logs', operations.audit_logs.length)}{operations.audit_logs.length ? pageItems('audit-logs', operations.audit_logs).map(row => <div className="overview-row" key={row.id}><div><strong>{row.action} · {row.entity_type}</strong><small>{row.entity_id || 'No entity reference'} · {JSON.stringify(row.details || {})}</small></div><span>{new Date(row.created_at).toLocaleString()}</span></div>) : <div className="empty-state">No audit activity recorded in the last 30 days.</div>}
            </section>
          </>}
        </section>}

        {activeSection === 'monitoring' && <section className="admin-overview">
          {operationsLoading && !operations ? <div className="empty-state">Loading system signals…</div> : operationsError ? <div className="notice error" role="alert">{operationsError}</div> : operations && <>
            <section className="stats">
              <article className="stat-card"><span>Active management accounts</span><strong>{operations.system_signals.active_staff_accounts}</strong><small>Enabled management profiles</small></article>
              <article className="stat-card"><span>Pending payments</span><strong>{operations.system_signals.pending_payments}</strong><small>Awaiting verification</small></article>
              <article className="stat-card"><span>Failed / bounced emails</span><strong>{operations.system_signals.failed_or_bounced_emails}</strong><small>Recorded delivery failures</small></article>
              <article className="stat-card"><span>Recent ticket scans</span><strong>{operations.system_signals.recent_ticket_scans}</strong><small>Latest 1,000 scan records</small></article>
              <article className="stat-card"><span>Denied entries</span><strong>{operations.system_signals.denied_entries}</strong><small>Within latest 1,000 scans</small></article>
            </section>
            <section className="panel overview-panel"><div className="panel-heading"><div><h2>Recent ticket scan activity</h2><p className="muted">Accepted, denied and other recorded scan outcomes.</p></div></div>
              {renderPagination('ticket-scans', operations.ticket_scans.length)}{operations.ticket_scans.length ? pageItems('ticket-scans', operations.ticket_scans).map(row => <div className="overview-row" key={row.id}><div><strong>{row.tickets?.attendees?.full_name || 'Attendee unavailable'} · {row.tickets?.ticket_reference || 'Ticket unavailable'}</strong><small>{row.device_label || 'Unlabelled device'}</small></div><span><span className={`status ${row.scan_result === 'accepted' ? 'active' : row.scan_result === 'denied' ? 'inactive' : 'pending'}`}>{row.scan_result}</span> · {new Date(row.scanned_at).toLocaleString()}</span></div>) : <div className="empty-state">No ticket scans recorded yet.</div>}
            </section>
            <section className="panel overview-panel"><div className="panel-heading"><div><h2>Recent webhook processing</h2><p className="muted">Latest PayMongo events received and recorded.</p></div></div>
              {renderPagination('monitoring-webhooks', operations.webhook_events.length)}{operations.webhook_events.length ? pageItems('monitoring-webhooks', operations.webhook_events).map(row => <div className="overview-row" key={row.event_id}><div><strong>{row.event_type}</strong><small>{row.event_id}</small></div><span>{row.livemode ? 'Live mode' : 'Test mode'} · {new Date(row.processed_at).toLocaleString()}</span></div>) : <div className="empty-state">No webhook events recorded.</div>}
            </section>
            <section className="panel overview-panel"><div className="panel-heading"><div><h2>Administrative audit trail</h2><p className="muted">Actions recorded during the last 30 days.</p></div></div>
              {renderPagination('monitoring-audit', operations.audit_logs.length)}{operations.audit_logs.length ? pageItems('monitoring-audit', operations.audit_logs).map(row => <div className="overview-row" key={row.id}><div><strong>{row.action} · {row.entity_type}</strong><small>{row.entity_id || 'No entity reference'} · {JSON.stringify(row.details || {})}</small></div><span>{new Date(row.created_at).toLocaleString()}</span></div>) : <div className="empty-state">No audit activity recorded in the last 30 days.</div>}
            </section>
          </>}
        </section>}

        {activeSection === 'apiHealth' && <section className="admin-overview">
          <div className="admin-tab-actions">
            <button type="button" className="outline-button" disabled={healthRunning || healthLoading} onClick={() => void runHealthCheck()}>{healthRunning ? 'Checking services…' : 'Run checks now'}</button>
          </div>
          <section className="panel overview-panel">
            <div className="panel-heading"><div><h2>Service health</h2><p className="muted">Live updates are delivered through Supabase Realtime. Scheduled service checks run every 5 minutes; email alerts go to active System Admin accounts after confirmed outages and recovery.</p></div></div>
            {healthError && <div className="notice error" role="alert">{healthError}</div>}
            {healthLoading && !healthChecks.length ? <div className="empty-state">Loading health history…</div> : <div className="health-service-grid">
              {[
                ['hostinger_website','Hostinger · Next.js website'],
                ['supabase_database','Supabase · Database'],
                ['supabase_edge_functions','Supabase · Edge Functions'],
                ['paymongo','PayMongo · Platform status'],
                ['resend','Resend · Email platform status'],
              ].map(([key,label]) => {
                const item = healthLatest[key];
                const status = item?.status || 'unknown';
                const tone = status === 'operational' ? 'active' : status === 'degraded' ? 'pending' : status === 'down' ? 'inactive' : 'pending';
                return <article className="stat-card health-service-card" key={key}>
                  <div className="health-service-top"><span>{label}</span><span className={`status ${tone}`}>{status}</span></div>
                  <strong>{item?.latency_ms != null ? `${item.latency_ms} ms` : '—'}</strong>
                  <small>{item?.message || 'Waiting for first health check.'}</small>
                  <small>{item?.checked_at ? `Last checked ${new Date(item.checked_at).toLocaleString()}` : 'No check recorded'}</small>
                </article>;
              })}
            </div>}
          </section>
          <section className="panel overview-panel">
            <div className="panel-heading"><div><h2>Recent incidents</h2><p className="muted">Confirmed service interruptions and recovery events.</p></div></div>
            {renderPagination('health-incidents', healthIncidents.length)}{healthIncidents.length ? pageItems('health-incidents', healthIncidents).map(item => <div className="overview-row" key={item.id}>
              <div><strong>{item.service_key.replaceAll('_',' ')}</strong><small>{item.summary}</small><small>Started {new Date(item.started_at).toLocaleString()}{item.resolved_at ? ` · Resolved ${new Date(item.resolved_at).toLocaleString()}` : ''}</small></div>
              <span className={`status ${item.status === 'resolved' ? 'active' : item.status === 'degraded' ? 'pending' : 'inactive'}`}>{item.status}</span>
            </div>) : <div className="empty-state">No confirmed incidents recorded.</div>}
          </section>
          <section className="panel overview-panel">
            <div className="panel-heading"><div><h2>Recent health checks</h2><p className="muted">Latest recorded service probes.</p></div></div>
            {renderPagination('health-checks', healthChecks.length)}{healthChecks.length ? pageItems('health-checks', healthChecks).map(item => <div className="overview-row" key={item.id}>
              <div><strong>{item.service_key.replaceAll('_',' ')}</strong><small>{item.message || 'No additional details'} · {item.latency_ms != null ? `${item.latency_ms} ms` : 'No response time'}</small></div>
              <span><span className={`status ${item.status === 'operational' ? 'active' : item.status === 'degraded' ? 'pending' : 'inactive'}`}>{item.status}</span> · {new Date(item.checked_at).toLocaleString()}</span>
            </div>) : <div className="empty-state">No health checks have been recorded yet.</div>}
          </section>
        </section>}

        {activeSection === 'security' && <section className="admin-overview">
          <section className="stats">
            <article className="stat-card"><span>Active accounts</span><strong>{staff.filter(member => member.active).length}</strong><small>Currently enabled profiles</small></article>
            <article className="stat-card"><span>System administrators</span><strong>{staff.filter(member => member.active && member.role === 'system_admin').length}</strong><small>Active admin role assignments</small></article>
            <article className="stat-card"><span>Pending invitations</span><strong>{staff.filter(member => member.active && !member.email_confirmed).length}</strong><small>Awaiting email confirmation</small></article>
          </section>
          <section className="panel overview-panel"><div className="panel-heading"><div><h2>Account access directory</h2><p className="muted">Use Management Accounts to change roles or deactivate an account.</p></div></div>
            {renderPagination('accounts', staff.length)}{loading ? <div className="empty-state">Loading account directory…</div> : staff.length ? <div className="table-wrap"><table><thead><tr><th>ACCOUNT</th><th>ROLE</th><th>EMAIL STATUS</th><th>ACCESS</th><th>CREATED</th></tr></thead><tbody>{pageItems('accounts', staff).map(member => <tr key={member.user_id}><td><strong>{member.display_name}</strong><small>{member.email}</small></td><td>{member.role === 'system_admin' ? 'System Admin' : 'Staff'}</td><td><span className={`status ${member.email_confirmed ? 'active' : 'pending'}`}>{member.email_confirmed ? 'Confirmed' : 'Pending'}</span></td><td><span className={`status ${member.active ? 'active' : 'inactive'}`}>{member.active ? 'Active' : 'Deactivated'}</span></td><td>{new Date(member.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div> : <div className="empty-state">No management profiles found.</div>}
            <p className="table-note">The system requires at least one active System Admin. Role and account changes are performed through the protected Management Accounts workflow.</p>
          </section>
          <section className="panel overview-panel"><div className="panel-heading"><div><h2>Recent access-related audit events</h2><p className="muted">Audit records from the last 30 days. Only events actually written to the audit log appear here.</p></div></div>
            {operationsLoading && !operations ? <div className="empty-state">Loading audit events…</div> : operationsError ? <div className="notice error" role="alert">{operationsError}</div> : operations && operations.audit_logs.filter(row => /staff|role|access|admin|invitation|account/i.test(row.action + ' ' + row.entity_type)).length ? <>{renderPagination('security-audit', operations.audit_logs.filter(row => /staff|role|access|admin|invitation|account/i.test(row.action + ' ' + row.entity_type)).length)}{pageItems('security-audit', operations.audit_logs.filter(row => /staff|role|access|admin|invitation|account/i.test(row.action + ' ' + row.entity_type))).map(row => <div className="overview-row" key={row.id}><div><strong>{row.action} · {row.entity_type}</strong><small>{row.entity_id || 'No entity reference'} · {JSON.stringify(row.details || {})}</small></div><span>{new Date(row.created_at).toLocaleString()}</span></div>)}</> : <div className="empty-state">No access-related audit events found in the available 30-day audit window.</div>}
          </section>
        </section>}

        {activeSection === 'maintenance' && <section className="admin-overview">
          <section className="panel overview-panel">
            {maintenanceError && <div className="notice error" role="alert">{maintenanceError}</div>}
            <div className="panel-heading"><div><h2>Maintenance mode</h2><p className="muted">Management and System Admin workspaces remain accessible when maintenance is enabled.</p></div><span className={'status ' + (maintenanceEnabled ? 'pending' : 'active')}>{maintenanceEnabled ? 'Maintenance enabled' : 'Website online'}</span></div>
            <div className="overview-row"><div><strong>Public website</strong><small>{maintenanceEnabled ? 'Visitors see the maintenance page instead of public pages.' : 'Visitors can browse the public website normally.'}</small></div><span>{maintenanceEnabled ? 'Temporarily unavailable' : 'Available'}</span></div>
            <div className="overview-row"><div><strong>Ticket booking and checkout</strong><small>Checkout is also blocked securely on the server while maintenance is enabled.</small></div><span>{maintenanceEnabled ? 'Blocked' : 'Available'}</span></div>
            <div className="overview-row"><div><strong>Management and System Admin</strong><small>Existing management operations and administrator access are not disabled.</small></div><span>Always accessible</span></div>
            <label htmlFor="maintenance-message" style={{display:'block',marginTop:'1.2rem',fontSize:'.75rem',color:'#cbd1d9'}}>Visitor message</label>
            <textarea id="maintenance-message" value={maintenanceMessage} maxLength={300} onChange={event => setMaintenanceMessage(event.target.value)} rows={3} style={{boxSizing:'border-box',width:'100%',marginTop:'.5rem',padding:'.8rem',resize:'vertical',background:'#0b0e12',border:'1px solid #343b45',borderRadius:7,color:'#f4f6f8',font:'inherit',fontSize:'.8rem'}} />
            <div style={{display:'flex',gap:'.7rem',flexWrap:'wrap',marginTop:'1rem'}}>
              <button
                type="button"
                className="management-action-button"
                disabled={maintenanceBusy || maintenanceLoading}
                onClick={() => void updateMaintenance(!maintenanceEnabled)}
              >
                {maintenanceBusy ? 'Saving…' : maintenanceEnabled ? 'Disable maintenance mode' : 'Enable maintenance mode'}
              </button>
            </div>
            <p className="table-note">Enabling maintenance affects public website visitors and blocks new ticket checkout attempts. It does not cancel existing bookings or payments already in progress.</p>
          </section>
        </section>}

        {activeSection === 'staff' && <>
        <section className="stats">
          <article className="stat-card"><span>Total accounts</span><strong>{staff.length}</strong><small>Registered management profiles</small></article>
          <article className="stat-card"><span>Active accounts</span><strong>{activeCount}</strong><small>Can access management tools</small></article>
          <article className="stat-card"><span>Pending invitations</span><strong>{pendingCount}</strong><small>Awaiting first confirmation</small></article>
        </section>

        <section className="content-grid">
          <div className="panel staff-panel">
            {renderPagination('accounts', staff.length)}{loading ? <div className="empty-state">Loading management accounts…</div> : staff.length === 0 ? <div className="empty-state">No management accounts found.</div> : (
              <div className="table-wrap"><table><thead><tr><th>TEAM MEMBER</th><th>ROLE</th><th>STATUS</th><th>LAST SIGN IN</th><th>ACTIONS</th></tr></thead><tbody>
                {pageItems('accounts', staff).map(member => <tr key={member.user_id}>
                  <td><strong>{member.display_name}</strong><small>{member.email}</small></td>
                  <td><div className="admin-role-picker">
                    <button type="button" className={`admin-role-trigger${roleMenuId===member.user_id?' is-open':''}`} aria-label={`Role for ${member.display_name}`} aria-haspopup="listbox" aria-expanded={roleMenuId===member.user_id} disabled={busyId===member.user_id} onClick={event=>{if(roleMenuId===member.user_id){setRoleMenuId('');setRoleMenuPosition(null);return;}const rect=event.currentTarget.getBoundingClientRect();setRoleMenuId(member.user_id);setRoleMenuPosition({top:rect.bottom+5,left:rect.left,width:rect.width});}}>
                      <span>{member.role==='system_admin'?'System Admin':'Management'}</span><span className="admin-role-chevron">⌄</span>
                    </button>
                    {roleMenuId===member.user_id&&<div className="admin-role-menu" style={roleMenuPosition?{top:roleMenuPosition.top,left:roleMenuPosition.left,width:roleMenuPosition.width}:undefined} role="listbox" aria-label={`Choose role for ${member.display_name}`}>
                      <button type="button" role="option" aria-selected={member.role==='staff'} className={member.role==='staff'?'selected':''} onClick={()=>{setRoleMenuId('');setRoleMenuPosition(null);if(member.role!=='staff')void updateStaff(member,{role:'staff'});}}>Management</button>
                      <button type="button" role="option" aria-selected={member.role==='system_admin'} className={member.role==='system_admin'?'selected':''} onClick={()=>{setRoleMenuId('');setRoleMenuPosition(null);if(member.role!=='system_admin')void updateStaff(member,{role:'system_admin'});}}>System Admin</button>
                    </div>}
                  </div></td>
                  <td><span className={`status ${!member.active ? 'inactive' : member.email_confirmed ? 'active' : 'pending'}`}>{!member.active ? 'Inactive' : member.email_confirmed ? 'Active' : 'Invitation pending'}</span></td>
                  <td>{member.last_sign_in_at ? new Date(member.last_sign_in_at).toLocaleDateString() : '—'}</td>
                  <td className="staff-actions"><button type="button" className={member.active ? 'text-action danger' : 'text-action'} disabled={busyId === member.user_id} onClick={() => void updateStaff(member, { active: !member.active })}>{busyId === member.user_id ? 'Saving…' : member.active ? 'Deactivate' : 'Activate'}</button>{!member.active && <button type="button" className="text-action danger" disabled={busyId === member.user_id} onClick={() => void deleteStaff(member)}>{busyId === member.user_id ? 'Deleting…' : 'Delete'}</button>}</td>
                </tr>)}
              </tbody></table></div>
            )}
            <p className="table-note">Deactivated accounts cannot access management operations. At least one active System Admin must remain.</p>
          </div>

          <section className="panel invite-panel">
            <div className="panel-heading"><div><h2>Invite a team member</h2><p className="muted">Send a secure account invitation.</p></div><span className="invite-icon">＋</span></div>
            <form onSubmit={inviteStaff} className="invite-form">
              <label htmlFor="display_name">Full name</label><input id="display_name" name="display_name" type="text" maxLength={120} placeholder="Enter full name" required />
              <label htmlFor="email">Email address</label><input id="email" name="email" type="email" maxLength={254} placeholder="name@example.com" required />
              <label htmlFor="role">Account role</label><select id="role" name="role" defaultValue="staff"><option value="staff">Management</option><option value="system_admin">System Admin</option></select>
              <button className="management-action-button" type="submit" disabled={inviteBusy}>{inviteBusy ? 'Sending invitation…' : 'Send invitation'}</button>
            </form>
            <div className="invite-help"><strong>Invitation process</strong><p>The team member receives an email link to set their password. Accounts remain pending until the email invitation is accepted.</p></div>
          </section>
        </section>
        </>}
      </main>

      <style>{`
        .admin-pagination{order:99;display:flex;align-items:center;justify-content:space-between;gap:.8rem;flex-wrap:wrap;padding:.75rem 0;color:#929ba8;font-size:.72rem}
        .admin-pagination>div{display:flex;align-items:center;gap:.65rem}
        .admin-pagination button{border:1px solid #155e75;border-radius:6px;background:#10232b;color:#a5f3fc;padding:.42rem .7rem;font:600 .7rem Inter,Arial,sans-serif;cursor:pointer}
        .admin-pagination button:disabled{opacity:.4;cursor:not-allowed}
        .management-action-button{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-height:38px;padding:.6rem 1rem;border:1px solid #155e75;border-radius:7px;background:#10232b;color:#a5f3fc;font:600 .75rem Inter,Arial,sans-serif;cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease}
        .management-action-button:hover:not(:disabled){background:#12313b;border-color:#0e7490;color:#cffafe}
        .management-action-button:disabled{opacity:.55;cursor:not-allowed}
        .staff-admin{min-height:100vh;background:#090a0c;color:#f5f6f8;display:grid;grid-template-columns:248px minmax(0,1fr);font-family:Inter,Arial,sans-serif}
        .admin-sidebar{background:#0e1013;border-right:1px solid #25282e;padding:1.5rem 1rem;display:flex;flex-direction:column;min-height:100vh;position:sticky;top:0;height:100vh}
        .sidebar-brand{display:flex;align-items:center;gap:.75rem;padding:.4rem .5rem 2.2rem;font-size:.72rem;font-weight:800;letter-spacing:.08em}
        .sidebar-brand small,.signed-user small{display:block;color:#818894;font-size:.65rem;letter-spacing:.12em;margin-top:.3rem}
        .admin-brand-logo{display:block;flex:0 0 38px;width:38px;height:38px;object-fit:contain;border:0;border-radius:0}
        .sidebar-label{padding:0 .65rem;color:#737b87;font-size:.65rem;letter-spacing:.16em;font-weight:800}
        .sidebar-link{display:flex;align-items:center;gap:.7rem;width:100%;padding:.8rem .75rem;border:1px solid transparent;border-radius:8px;background:transparent;text-align:left;color:#e5e7eb;font:inherit;font-size:.85rem;cursor:pointer}
        .sidebar-link.active{background:#19242b;color:#55d5f5;border:1px solid #174052}
        .sidebar-bottom{margin-top:auto;border-top:1px solid #25282e;padding-top:1rem}
        .signed-user{display:flex;align-items:center;gap:.65rem;font-size:.8rem;font-weight:700;padding:.5rem}
        .user-avatar{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:#24313a;color:#7ee1ff;font-size:.7rem}
        .signout{margin-top:.8rem;width:100%;padding:.65rem;border:1px solid #343942;border-radius:7px;background:#171a1f;color:#d8dce2;cursor:pointer}
        .admin-main{padding:2.4rem clamp(1.25rem,3vw,3rem);min-width:0}
        .page-top{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:1.8rem}
        .eyebrow{color:#00b8e6;letter-spacing:.16em;font-size:.68rem;font-weight:800;margin:0 0 .6rem}
        .page-top h1{font-size:clamp(1.8rem,3vw,2.4rem);margin:0;letter-spacing:-.04em}
        .muted{color:#929aa6;font-size:.82rem;line-height:1.55;margin:.45rem 0 0}
        .admin-chip{font-size:.65rem;letter-spacing:.12em;color:#f5e900;border:1px solid #514d17;padding:.5rem .7rem;border-radius:99px}
        .notice{padding:.85rem 1rem;border-radius:8px;margin-bottom:1.2rem;font-size:.85rem}.notice.success{background:#10251b;border:1px solid #245a3c;color:#a8e8c2}.notice.error{background:#2a1517;border:1px solid #713237;color:#ffc0c4}
        .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem;margin-bottom:1.2rem}
        .stat-card,.panel{background:#111419;border:1px solid #282d35;border-radius:12px}
        .stat-card{padding:1.1rem 1.2rem}.stat-card span,.stat-card small{display:block;color:#9ba3ae;font-size:.76rem}.stat-card strong{display:block;font-size:1.8rem;margin:.35rem 0}.stat-card small{font-size:.68rem;color:#727b87}
        .content-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(280px,.8fr);gap:1.2rem;align-items:start}
        .overview-heading{display:flex;justify-content:space-between;align-items:flex-end;gap:1rem;margin-bottom:1rem}.overview-heading h2{font-size:1rem;margin:0}.overview-panel{margin-top:1rem;display:flex;flex-direction:column}.production-admin-performance{border-top:1px solid #282d35;margin-top:1rem;padding-top:.4rem}.production-admin-performance table{min-width:720px}.overview-row{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:.9rem 0;border-top:1px solid #282d35;font-size:.75rem}.overview-row>div{display:grid;gap:.3rem;min-width:0}.overview-row strong{color:#f4f5f7}.overview-row small,.overview-row>span{color:#929aa6;font-size:.68rem}.overview-row>span{text-align:right}
        .panel{padding:1.2rem;min-width:0}.panel-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:.75rem;margin-bottom:1.2rem}.panel-heading h2{font-size:1rem;margin:0}.outline-button{background:transparent;border:1px solid #39414b;color:#e3e7ec;border-radius:7px;padding:.55rem .8rem;cursor:pointer;font-size:.75rem}

        .admin-role-picker{position:relative;display:inline-block;width:120px;min-width:120px;box-sizing:border-box}
        .admin-role-trigger{display:flex;align-items:center;justify-content:space-between;gap:.7rem;width:100%;min-width:0;box-sizing:border-box;padding:.55rem .65rem;border:1px solid #39414b;border-radius:7px;background:#151a20;color:#e8edf3;font:inherit;font-size:.72rem;cursor:pointer;white-space:nowrap;transition:border-color .15s,background .15s}
        .admin-role-trigger:hover,.admin-role-trigger.is-open{border-color:#1685a1;background:#17232a}
        .admin-role-trigger:focus-visible{outline:2px solid #00c8f5;outline-offset:2px}
        .admin-role-trigger:disabled{opacity:.55;cursor:wait}
        .admin-role-chevron{color:#62cce8;font-size:.9rem;line-height:1}
        .admin-role-menu{position:fixed;z-index:9999;min-width:120px;box-sizing:border-box;padding:4px;border:1px solid #394650;border-radius:8px;background:#111820;box-shadow:0 12px 30px #000b}
        .admin-role-menu button{display:block;width:100%;padding:.55rem .65rem;border:0;border-radius:5px;background:transparent;color:#dce3eb;text-align:left;font:inherit;font-size:.72rem;white-space:nowrap;cursor:pointer}
        .admin-role-menu button:hover,.admin-role-menu button.selected{background:#17313b;color:#8ce8ff}
        .admin-role-menu button:focus-visible{outline:1px solid #00c8f5;outline-offset:-1px}
        .table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:680px;text-align:left}th{color:#7f8996;font-size:.62rem;letter-spacing:.1em;font-weight:700;padding:.75rem .65rem;border-bottom:1px solid #2b3038}td{padding:.9rem .65rem;border-bottom:1px solid #242932;font-size:.76rem;color:#cbd1d9}td strong,td small{display:block}td strong{color:#f4f5f7;font-size:.78rem}td small{color:#828c99;margin-top:.3rem;font-size:.68rem}td select{background:#171b21;border:1px solid #343b45;color:#e8ebef;padding:.45rem;border-radius:6px;font-size:.72rem}
        .health-service-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}
         .health-service-card{min-width:0}
         .health-service-top{display:flex;align-items:center;justify-content:space-between;gap:.6rem}
         .health-service-top>span:first-child{color:#cbd1d9;font-size:.76rem}
         .health-service-card strong{font-size:1.55rem;margin:.8rem 0 .35rem}
         .health-service-card small{line-height:1.5;overflow-wrap:anywhere}
         .status{display:inline-block;border-radius:99px;padding:.35rem .55rem;font-size:.65rem;white-space:nowrap}.status.active{background:#123323;color:#8de0ad}.status.pending{background:#382d13;color:#f2d27b}.status.inactive{background:#30252a;color:#e4a5b1}
        .text-action{background:none;border:0;color:#69d3f2;font-size:.72rem;cursor:pointer}.text-action.danger{color:#f19aa4}.text-action:disabled{opacity:.5;cursor:wait}.table-note{color:#727c89;font-size:.68rem;line-height:1.5;margin:1rem 0 0}
        .invite-icon{width:32px;height:32px;border-radius:8px;display:grid;place-items:center;background:#18313a;color:#68d7f5;font-size:1.3rem}
        .invite-form{display:grid;gap:.55rem}.invite-form label{font-size:.72rem;color:#cbd1d9;margin-top:.45rem}.invite-form input,.invite-form select{width:100%;padding:.75rem .8rem;background:#0b0e12;border:1px solid #343b45;border-radius:7px;color:#f4f6f8;font:inherit;font-size:.78rem}.invite-form input::placeholder{color:#66707d}.primary-button{margin-top:.7rem;padding:.8rem;border:0;border-radius:7px;background:#f5e900;color:#080808;font-weight:800;cursor:pointer}.primary-button:disabled{opacity:.65;cursor:wait}
        .invite-help{border-top:1px solid #2b3038;margin-top:1.3rem;padding-top:1rem}.invite-help strong{font-size:.75rem}.invite-help p{color:#858e9b;font-size:.7rem;line-height:1.55;margin:.45rem 0 0}.empty-state{padding:2rem 1rem;text-align:center;color:#929aa6;font-size:.8rem}
        @media(max-width:1150px){.content-grid{grid-template-columns:1fr}.invite-panel{max-width:none}}
        @media(max-width:760px){.health-service-grid{grid-template-columns:1fr}.staff-admin{grid-template-columns:1fr}.admin-sidebar{position:static;height:auto;min-height:0;padding:1rem}.sidebar-brand{padding-bottom:1rem}.sidebar-label,.sidebar-bottom{display:none}.stats{grid-template-columns:1fr}.admin-main{padding:1.5rem 1rem}.page-top{align-items:flex-start}.overview-heading{align-items:flex-start;flex-direction:column}.overview-row{align-items:flex-start;flex-direction:column}.overview-row>span{text-align:left}}
      `}</style>
    </div>
  );
}
