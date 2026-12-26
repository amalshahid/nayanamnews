import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  'https://cevpoxrelwntwaeptytq.supabase.co';

// Supabase publishable key is designed for public browser clients protected by Row Level Security.
export const SUPABASE_PUBLISHABLE_KEY =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  'sb_publishable_-9pLxReJU4_oIRiB34thVw_91m-72vs';

export const ADMIN_EMAIL = 'sidrafriends25@gmail.com';

export const SUPABASE_SQL_EDITOR_URL =
  'https://supabase.com/dashboard/project/cevpoxrelwntwaeptytq/sql/new';
export const SUPABASE_AUTH_USERS_URL =
  'https://supabase.com/dashboard/project/cevpoxrelwntwaeptytq/auth/users';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
