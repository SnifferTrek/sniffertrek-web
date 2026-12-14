import { supabase } from "@/lib/supabase";

/** Frisches JWT für Admin-APIs (nicht nur gecachte Session). */
export async function getAdminAccessToken(): Promise<string | null> {
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
    if (refreshErr || !refreshed.session?.access_token) return null;
    return refreshed.session.access_token;
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (token) return token;

  const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
  if (refreshErr || !refreshed.session?.access_token) return null;
  return refreshed.session.access_token;
}
