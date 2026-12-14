/**
 * Feature-Flag: Auth/Login UI und Supabase-Session.
 * Code bleibt im Repo – bei `false` nur deaktiviert.
 * Default: aktiv (Flag weglassen oder `true`).
 */
export function isAuthEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_AUTH_ENABLED;
  if (raw === undefined || raw === "") return true;
  return raw !== "0" && raw.toLowerCase() !== "false" && raw !== "off";
}
