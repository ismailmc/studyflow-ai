import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { getSupabaseConfig, isSupabaseConfigured } from './env';

export { isSupabaseConfigured };

export function createClient(): SupabaseClient<Database> {
  const { url, anonKey } = getSupabaseConfig();
  return createBrowserClient<Database>(
    url,
    anonKey
  ) as unknown as SupabaseClient<Database>;
}
