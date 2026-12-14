import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "@/lib/supabasePublicConfig";

/** Server-only: Service Role für Admin-Statistik (niemals an den Client geben). */
export function createSupabaseAdmin(): SupabaseClient | null {
  const { url } = getSupabasePublicConfig();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
