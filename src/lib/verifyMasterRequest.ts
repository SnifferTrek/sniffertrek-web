import { createClient } from "@supabase/supabase-js";
import { isMasterUser } from "@/lib/isMasterUser";
import { getSupabasePublicConfig } from "@/lib/supabasePublicConfig";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function verifyMasterBearer(
  authHeader: string | null
): Promise<{ ok: true; userId: string; email: string } | { ok: false; status: number; error: string }> {
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Nicht angemeldet" };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: "Nicht angemeldet" };
  }

  const { url, anonKey } = getSupabasePublicConfig();

  const admin = createSupabaseAdmin();
  let user = admin
    ? (await admin.auth.getUser(token)).data.user
    : null;

  if (!user) {
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      return {
        ok: false,
        status: 401,
        error: error?.message?.includes("fetch")
          ? "Supabase nicht erreichbar (Projekt pausiert?)"
          : "Session ungültig – bitte ab- und wieder anmelden",
      };
    }
    user = data.user;
  }

  const email = user.email || "";
  if (!isMasterUser({ email })) {
    return { ok: false, status: 403, error: "Kein Admin-Zugang" };
  }

  return { ok: true, userId: user.id, email };
}
