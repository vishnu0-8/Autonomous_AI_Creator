import 'server-only';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Server-only Supabase client using the service_role key.
// This must NEVER be imported from a client component ('use client').
// The service_role key bypasses Row Level Security, so this module
// should only ever be used from Route Handlers / server modules.

let cachedClient: SupabaseClient | undefined;

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable'
    );
  }

  cachedClient = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return cachedClient;
}
