"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ExternalLink,
  Users,
  MousePointerClick,
  Database,
  RefreshCw,
} from "lucide-react";
import { getAdminAccessToken } from "@/lib/getAdminAccessToken";

type StatsResponse = {
  generatedAt: string;
  periodDays: number;
  affiliateClicks: {
    total: number;
    uniqueSessions: number;
    loggedInClicks: number;
    byProvider: Record<string, number>;
    byModule: Record<string, number>;
    recent: {
      id: string;
      module: string;
      provider: string;
      target_url: string;
      user_id: string | null;
      clicked_at: string;
    }[];
  };
  cloud: {
    tripsInDb: number | null;
    registeredUsers: number | null;
  };
  notes: string[];
};

export function AdminStatistikPanel({ active }: { active: boolean }) {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [days, setDays] = useState(30);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    setFetchError(null);
    try {
      const token = await getAdminAccessToken();
      if (!token) {
        setFetchError("Bitte ab- und wieder anmelden.");
        return;
      }
      const res = await fetch(`/api/admin/stats?days=${days}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const body = (await res.json()) as StatsResponse & { error?: string };
      if (!res.ok) {
        setFetchError(body.error || `Fehler ${res.status}`);
        setStats(null);
        return;
      }
      setStats(body);
    } catch {
      setFetchError("Netzwerkfehler beim Laden der Statistik.");
    } finally {
      setLoadingStats(false);
    }
  }, [days]);

  useEffect(() => {
    if (active) {
      void loadStats();
    }
  }, [active, loadStats]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-gray-500">
          Partner-Klicks aus Supabase · kein allgemeines Seiten-Tracking
        </p>
        <div className="flex items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm"
          >
            <option value={7}>7 Tage</option>
            <option value={30}>30 Tage</option>
            <option value={90}>90 Tage</option>
          </select>
          <button
            type="button"
            onClick={() => void loadStats()}
            disabled={loadingStats}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loadingStats ? "animate-spin" : ""}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {fetchError ? (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {fetchError}
        </div>
      ) : null}

      {stats ? (
        <>
          <div className="mb-8 grid gap-4 sm:grid-cols-3">
            <StatCard
              icon={MousePointerClick}
              label="Partner-Klicks"
              value={String(stats.affiliateClicks.total)}
              sub={`${stats.affiliateClicks.uniqueSessions} Sessions · ${stats.periodDays} Tage`}
            />
            <StatCard
              icon={Database}
              label="Reisen in Cloud"
              value={stats.cloud.tripsInDb != null ? String(stats.cloud.tripsInDb) : "—"}
              sub="Tabelle trips"
            />
            <StatCard
              icon={Users}
              label="Registrierte Nutzer"
              value={
                stats.cloud.registeredUsers != null
                  ? String(stats.cloud.registeredUsers)
                  : "—"
              }
              sub="Supabase Auth"
            />
          </div>

          <div className="mb-8 grid gap-6 md:grid-cols-2">
            <ProviderBreakdown title="Nach Anbieter" data={stats.affiliateClicks.byProvider} />
            <ProviderBreakdown title="Nach Modul" data={stats.affiliateClicks.byModule} />
          </div>

          <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
              Letzte Klicks
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-gray-500">
                    <th className="py-2 pr-2">Zeit</th>
                    <th className="py-2 pr-2">Provider</th>
                    <th className="py-2 pr-2">Modul</th>
                    <th className="py-2 pr-2">Ziel</th>
                    <th className="py-2">Login</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.affiliateClicks.recent.map((row) => (
                    <tr key={row.id} className="border-b border-gray-50">
                      <td className="whitespace-nowrap py-2 pr-2 text-xs text-gray-600">
                        {new Date(row.clicked_at).toLocaleString("de-CH")}
                      </td>
                      <td className="py-2 pr-2 font-medium">{row.provider}</td>
                      <td className="py-2 pr-2 text-gray-600">{row.module}</td>
                      <td className="max-w-[200px] truncate py-2 pr-2 text-xs">
                        <a
                          href={row.target_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                        >
                          Link <ExternalLink className="h-3 w-3" />
                        </a>
                      </td>
                      <td className="py-2 text-xs">{row.user_id ? "ja" : "nein"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <ul className="mt-6 list-disc space-y-1 pl-5 text-xs text-gray-500">
            {stats.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      ) : !fetchError && loadingStats ? (
        <p className="text-sm text-gray-500">Lade…</p>
      ) : null}
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-2 flex items-center gap-2 text-gray-500">
        <Icon className="h-4 w-4" />
        <span className="text-xs font-semibold uppercase tracking-wide">{label}</span>
      </div>
      <p className="text-3xl font-bold text-gray-900">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{sub}</p>
    </div>
  );
}

function ProviderBreakdown({
  title,
  data,
}: {
  title: string;
  data: Record<string, number>;
}) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = entries[0]?.[1] || 1;
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-sm font-semibold text-gray-800">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-gray-400">Keine Daten im Zeitraum.</p>
      ) : (
        <ul className="space-y-3">
          {entries.map(([name, count]) => (
            <li key={name}>
              <div className="mb-1 flex justify-between text-sm">
                <span className="font-medium">{name}</span>
                <span className="text-gray-500">{count}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-blue-500"
                  style={{ width: `${Math.round((count / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
