import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// One Supabase client for the whole browser tab. It only uses the publishable
// key, which is safe to send to the browser: the database decides what it may
// do (see supabase/migrations/).

let client: SupabaseClient | undefined;

export function getSupabaseBrowserClient(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!url || !key) {
      throw new Error(
        "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local",
      );
    }

    client = createClient(url, key, {
      // Quizzle has no login, so there is no session to keep.
      auth: { persistSession: false },
    });
  }
  return client;
}
