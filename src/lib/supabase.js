import { createClient } from '@supabase/supabase-js';

// Only VITE_-prefixed variables reach the browser. These two are public by design:
// what anyone can do with them is limited by Row Level Security in the database.
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const configError = !url || !key
  ? 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env, fill them in and restart npm run dev.'
  : null;

export const supabase = configError ? null : createClient(url, key, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
