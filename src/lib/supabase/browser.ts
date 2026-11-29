import { createBrowserClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';

type BrowserSupabaseClient = ReturnType<typeof createBrowserClient>;

let browserClient: BrowserSupabaseClient | undefined;
let staffClient: BrowserSupabaseClient | undefined;
let adminClient: BrowserSupabaseClient | undefined;

function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ouxwimiirtopfkbbgpmg.supabase.co';
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Q05Dh5wlieMw8Y4AD0cxgg_kG532rvR';
  if (!url || !key) throw new Error('Supabase environment variables are not configured.');
  return { url, key };
}

// Public/customer authentication keeps the project's default Supabase cookie.
export function createSupabaseBrowserClient() {
  const { url, key } = getSupabaseConfig();
  browserClient ??= createBrowserClient(url, key);
  return browserClient;
}

// Staff and System Admin use separate cookie names so both accounts can stay
// authenticated in the same browser without overwriting one another.
export function createStaffSupabaseBrowserClient() {
  const { url, key } = getSupabaseConfig();
  staffClient ??= createBrowserClient(url, key, {
    isSingleton: false,
    cookieOptions: { name: 'ap-staff-auth' },
    auth: { storageKey: 'ap-staff-auth' },
  });
  return staffClient;
}

export function createAdminSupabaseBrowserClient() {
  const { url, key } = getSupabaseConfig();
  adminClient ??= createBrowserClient(url, key, {
    isSingleton: false,
    cookieOptions: { name: 'ap-admin-auth' },
    auth: { storageKey: 'ap-admin-auth' },
  });
  return adminClient;
}

// Used only to validate credentials before placing the returned session into
// the role-specific cookie. It deliberately does not persist its own session.
export function createSupabaseAuthClient() {
  const { url, key } = getSupabaseConfig();
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function appPath(path: string) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
  return `${basePath}${path.startsWith('/') ? path : `/${path}`}`;
}
