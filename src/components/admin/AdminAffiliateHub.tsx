"use client";

import { useRouter } from "@/i18n/navigation";
import { BarChart3, Settings, ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { isMasterUser } from "@/lib/isMasterUser";
import { PartnerAffiliateAdmin } from "@/components/admin/PartnerAffiliateAdmin";
import { AdminStatistikPanel } from "@/components/admin/AdminStatistikPanel";

export type AdminHubTab = "partner" | "statistik";

export default function AdminAffiliateHub({ tab }: { tab: AdminHubTab }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const isAdmin = isMasterUser(user);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--st-bg)] pt-20">
        <div className="h-8 w-8 animate-spin rounded-full border-3 border-blue-200 border-t-blue-500" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[var(--st-bg)] pt-20">
        <div className="mx-auto max-w-md px-4 py-20 text-center">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-red-50">
            <ShieldAlert className="h-10 w-10 text-red-400" />
          </div>
          <h1 className="mb-3 text-2xl font-bold text-gray-900">Zugang verweigert</h1>
          <p className="mb-8 text-gray-500">Nur für den Admin-Account.</p>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--st-primary)] px-6 py-3 text-sm font-semibold text-white"
          >
            Zur Startseite
          </button>
        </div>
      </div>
    );
  }

  const goTab = (next: AdminHubTab) => {
    router.push(next === "partner" ? "/admin/partner" : "/admin/statistik");
  };

  return (
    <div className="min-h-screen bg-[var(--st-bg)] pb-16 pt-20">
      <div className="border-b border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-6">
        <div className="mx-auto max-w-7xl">
          <h1 className="text-2xl font-bold text-zinc-900">Administration</h1>
          <p className="mt-1 text-sm text-[var(--st-muted)]">
            Eingeloggt als {user?.email}
          </p>

          <nav className="mt-5 flex gap-1 border-b border-gray-200" aria-label="Admin-Bereiche">
            <TabButton
              active={tab === "partner"}
              onClick={() => goTab("partner")}
              icon={Settings}
              label="Partner & Affiliate"
            />
            <TabButton
              active={tab === "statistik"}
              onClick={() => goTab("statistik")}
              icon={BarChart3}
              label="Statistik"
            />
          </nav>

          {tab === "partner" ? (
            <p className="mt-4 text-sm text-[var(--st-muted)]">
              Verwalte Affiliate-Partner, API-Keys und Registrierungslinks (lokal im Browser).
            </p>
          ) : null}
        </div>
      </div>

      {tab === "partner" ? (
        <PartnerAffiliateAdmin />
      ) : (
        <AdminStatistikPanel active={tab === "statistik"} />
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ElementType;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
        active
          ? "border-blue-600 text-blue-700"
          : "border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-800"
      }`}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}
