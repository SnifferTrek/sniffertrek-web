"use client";

import { useEffect, useState } from "react";
import { Zap, Plus, Loader2, Download, ChevronDown } from "lucide-react";
import {
  EV_OPERATOR_OPTIONS,
  EV_REGION_PRESETS,
  polylineToSamplePoints,
  type EvChargeSite,
  type EvOperatorId,
} from "@/lib/evCharging";
import { searchEvChargersGooglePlaces } from "@/lib/evChargingGoogle";
import {
  buildEvChargersJsonDocument,
  downloadEvChargersJson,
  evSitesToTripData,
  suggestEvChargersFileName,
  tripEvChargersToSites,
} from "@/lib/evChargersFile";
import type { TripEvChargersData } from "@/lib/types";

type Props = {
  overviewPolyline?: string;
  tripId?: string;
  tripName?: string;
  savedChargers?: TripEvChargersData;
  showOnMap?: boolean;
  onChargersSaved?: (data: TripEvChargersData) => void;
  onShowOnMapChange?: (show: boolean) => void;
  onAddStop: (name: string, lat: number, lng: number) => void;
  labels: {
    title: string;
    minKw: string;
    search: string;
    preset: string;
    operators: string;
    emptyRoute: string;
    noResults: string;
    add: string;
    loading: string;
    hint: string;
    saveJson: string;
    savedCount: string;
    ocmKeyHint: string;
    mapOn: string;
    mapOff: string;
    jsonAuto: string;
  };
};

export default function EvChargersAlongRoute({
  overviewPolyline,
  tripId,
  tripName,
  savedChargers,
  showOnMap = false,
  onChargersSaved,
  onShowOnMapChange,
  onAddStop,
  labels,
}: Props) {
  const [minKw, setMinKw] = useState(100);
  const [operators, setOperators] = useState<EvOperatorId[]>(["all"]);
  const [loading, setLoading] = useState(false);
  const [sites, setSites] = useState<EvChargeSite[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usedGoogleFallback, setUsedGoogleFallback] = useState(false);
  const [jsonSavedHint, setJsonSavedHint] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!savedChargers?.sites?.length) return;
    setSites(tripEvChargersToSites(savedChargers));
    setMinKw(savedChargers.minKw);
    setOperators(
      savedChargers.operators.length ? (savedChargers.operators as EvOperatorId[]) : ["all"]
    );
    setSearched(true);
  }, [savedChargers?.searchedAt]);

  const saveJsonFile = () => {
    if (!sites.length) return;
    const data = evSitesToTripData(sites, minKw, operators);
    const doc = buildEvChargersJsonDocument(data, { tripId, tripName });
    downloadEvChargersJson(doc, suggestEvChargersFileName(tripName));
  };

  const toggleOperator = (id: EvOperatorId) => {
    if (id === "all") {
      setOperators(["all"]);
      return;
    }
    setOperators((prev) => {
      const withoutAll = prev.filter((x) => x !== "all");
      const has = withoutAll.includes(id);
      const next = has ? withoutAll.filter((x) => x !== id) : [...withoutAll, id];
      return next.length === 0 ? ["all"] : next;
    });
  };

  const applyPreset = (presetId: string) => {
    const p = EV_REGION_PRESETS.find((x) => x.id === presetId);
    if (p) setOperators([...p.operators]);
  };

  const search = async () => {
    const points = polylineToSamplePoints(overviewPolyline, 32);
    if (points.length < 2) {
      setError(labels.emptyRoute);
      setSites([]);
      setSearched(true);
      return;
    }
    setLoading(true);
    setError(null);
    setUsedGoogleFallback(false);
    try {
      const res = await fetch("/api/ev-chargers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ points, minKw, operators, radiusKm: 35 }),
      });
      const data = (await res.json()) as {
        sites?: EvChargeSite[];
        error?: string;
        ocmKeyMissing?: boolean;
      };
      if (!res.ok) throw new Error(data.error || "Suche fehlgeschlagen");
      let found = data.sites || [];
      let googleUsed = false;
      if (found.length === 0) {
        found = await searchEvChargersGooglePlaces(points, minKw, operators);
        googleUsed = found.length > 0;
      }
      setSites(found);
      setSearched(true);
      setUsedGoogleFallback(googleUsed);
      if (found.length > 0) {
        const data = evSitesToTripData(found, minKw, operators, { showOnMap: true });
        onChargersSaved?.(data);
        onShowOnMapChange?.(true);
        const doc = buildEvChargersJsonDocument(data, { tripId, tripName });
        downloadEvChargersJson(doc, suggestEvChargersFileName(tripName));
        setJsonSavedHint(labels.jsonAuto);
      }
      if (found.length === 0) {
        setError(null);
      } else if (data.ocmKeyMissing && googleUsed) {
        setError(labels.ocmKeyHint);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Suche fehlgeschlagen");
      setSites([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4 space-y-3">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="flex w-full items-start gap-2 text-left"
      >
        <Zap className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-emerald-900">{labels.title}</p>
          <p className="text-xs text-emerald-700 mt-0.5">{labels.hint}</p>
        </div>
        <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-emerald-700 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && <>

      <div className="flex flex-wrap gap-2">
        {EV_REGION_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-gray-700">
          {labels.minKw}
          <input
            type="number"
            min={22}
            max={400}
            step={10}
            value={minKw}
            onChange={(e) => setMinKw(Number(e.target.value) || 50)}
            className="mt-1 block w-24 rounded-lg border border-gray-200 px-2 py-1.5 text-sm"
          />
        </label>
        <button
          type="button"
          disabled={loading}
          onClick={() => void search()}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
          {loading ? labels.loading : labels.search}
        </button>
      </div>

      <div>
        <p className="text-[11px] font-medium text-gray-600 mb-1.5">{labels.operators}</p>
        <div className="flex flex-wrap gap-1.5">
          {EV_OPERATOR_OPTIONS.map((op) => {
            const active = operators.includes(op.id);
            return (
              <button
                key={op.id}
                type="button"
                onClick={() => toggleOperator(op.id)}
                className={`text-[11px] px-2 py-1 rounded-full border transition-colors ${
                  active
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-white text-gray-600 border-gray-200 hover:border-emerald-300"
                }`}
              >
                {op.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {jsonSavedHint && (
        <p className="text-xs text-emerald-900 bg-emerald-100/80 border border-emerald-200 rounded-lg px-3 py-2">
          {jsonSavedHint}
        </p>
      )}

      {searched && !loading && sites.length === 0 && !error && (
        <p className="text-xs text-gray-600">{labels.noResults}</p>
      )}

      {sites.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs text-emerald-800">
              {labels.savedCount.replace("{count}", String(sites.length))}
              {usedGoogleFallback ? " · Google Places" : ""}
            </p>
            {onShowOnMapChange && (
              <button
                type="button"
                onClick={() => onShowOnMapChange(!showOnMap)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold border ${
                  showOnMap
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-100"
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                {showOnMap ? labels.mapOff : labels.mapOn}
              </button>
            )}
            <button
              type="button"
              onClick={saveJsonFile}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Download className="w-3.5 h-3.5" />
              {labels.saveJson}
            </button>
          </div>
          <ul className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
            {sites.map((s) => (
              <li
                key={s.id}
                className="flex items-center gap-2 rounded-xl border border-white bg-white/90 px-2.5 py-2 text-xs"
              >
                <SiteRow site={s} />
                <button
                  type="button"
                  onClick={() =>
                    onAddStop(
                      `${s.operator} — ${s.name}${s.town ? `, ${s.town}` : ""}`,
                      s.lat,
                      s.lng
                    )
                  }
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-orange-100 text-orange-800 px-2 py-1 font-semibold hover:bg-orange-200"
                  title={labels.add}
                >
                  <Plus className="w-3.5 h-3.5" />
                  {labels.add}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      </>}
    </div>
  );
}

function SiteRow({ site }: { site: EvChargeSite }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="font-medium text-gray-900 truncate">{site.operator}</p>
      <p className="text-gray-600 truncate">
        {site.name}
        {site.town ? ` · ${site.town}` : ""}
        {site.country ? ` (${site.country})` : ""}
      </p>
      <p className="text-emerald-700 font-semibold">{site.maxKw} kW max</p>
    </div>
  );
}
