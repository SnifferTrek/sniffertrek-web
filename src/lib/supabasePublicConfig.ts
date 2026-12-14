/** Gleiche Defaults wie next.config.ts — Client und API müssen dasselbe Projekt nutzen. */
const DEFAULT_URL = "https://nsbextebigfuhqujysev.supabase.co";
const DEFAULT_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5zYmV4dGViaWdmdWhxdWp5c2V2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzEzNDYzNjYsImV4cCI6MjA4NjkyMjM2Nn0.MSFCN4PhU5px0gjDitq4CjVxrxUXy2OVa6UuoQrBtp0";

function normalizeSupabaseUrl(raw: string | undefined): string {
  const trimmed = (raw || "").trim().replace(/^"|"$/g, "");
  if (!trimmed) return DEFAULT_URL;
  // Typo in Vercel-Env (`.supabase.c` statt `.co`) bricht Login im Browser.
  if (/\.supabase\.c$/i.test(trimmed) && !/\.supabase\.co$/i.test(trimmed)) {
    return `${trimmed}o`;
  }
  if (/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/i.test(trimmed)) {
    return trimmed.replace(/\/$/, "");
  }
  return DEFAULT_URL;
}

export function getSupabasePublicConfig(): { url: string; anonKey: string } {
  return {
    url: normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
    anonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_ANON).trim().replace(/^"|"$/g, ""),
  };
}
