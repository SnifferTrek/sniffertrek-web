import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { verifyMasterBearer } from "@/lib/verifyMasterRequest";

export const dynamic = "force-dynamic";

type ClickRow = {
  id: string;
  module: string;
  provider: string;
  target_url: string;
  trip_id: string | null;
  user_id: string | null;
  destination: string | null;
  page_url: string | null;
  session_id: string;
  clicked_at: string;
};

export async function GET(request: NextRequest) {
  const auth = await verifyMasterBearer(request.headers.get("authorization"));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const admin = createSupabaseAdmin();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "SUPABASE_SERVICE_ROLE_KEY fehlt auf dem Server. In Vercel unter Environment Variables setzen.",
      },
      { status: 503 }
    );
  }

  const days = Math.min(90, Math.max(7, Number(request.nextUrl.searchParams.get("days")) || 30));
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceIso = since.toISOString();

  const { data: clicks, error: clicksErr } = await admin
    .from("affiliate_clicks")
    .select(
      "id, module, provider, target_url, trip_id, user_id, destination, page_url, session_id, clicked_at"
    )
    .gte("clicked_at", sinceIso)
    .order("clicked_at", { ascending: false })
    .limit(500);

  if (clicksErr) {
    return NextResponse.json(
      { error: `affiliate_clicks: ${clicksErr.message}` },
      { status: 502 }
    );
  }

  const rows = (clicks || []) as ClickRow[];
  const byProvider: Record<string, number> = {};
  const byModule: Record<string, number> = {};
  const sessions = new Set<string>();
  const userIds = new Set<string>();

  for (const row of rows) {
    byProvider[row.provider] = (byProvider[row.provider] || 0) + 1;
    byModule[row.module] = (byModule[row.module] || 0) + 1;
    if (row.session_id) sessions.add(row.session_id);
    if (row.user_id) userIds.add(row.user_id);
  }

  const { count: tripCount, error: tripsErr } = await admin
    .from("trips")
    .select("id", { count: "exact", head: true });

  let authUserCount: number | null = null;
  try {
    const { data: usersData, error: usersErr } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1,
    });
    if (!usersErr && usersData) {
      authUserCount = usersData.total ?? usersData.users?.length ?? null;
    }
  } catch {
    authUserCount = null;
  }

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    periodDays: days,
    affiliateClicks: {
      total: rows.length,
      uniqueSessions: sessions.size,
      loggedInClicks: userIds.size,
      byProvider,
      byModule,
      recent: rows.slice(0, 80),
    },
    cloud: {
      tripsInDb: tripsErr ? null : tripCount ?? 0,
      registeredUsers: authUserCount,
    },
    viewer: { email: auth.email },
    notes: [
      "Keine allgemeinen Seitenaufrufe – nur getrackte Partner-Klicks (Planer/Lastminute).",
      "Vercel Web Analytics: separates Dashboard auf vercel.com.",
    ],
  });
}
