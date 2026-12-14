import type { EvChargeSite } from "@/lib/evCharging";
import type { TripEvChargersData } from "@/lib/types";

export const EV_CHARGERS_FILE_FORMAT = "sniffertrek-ev-chargers" as const;

export type EvChargersJsonDocument = {
  format: typeof EV_CHARGERS_FILE_FORMAT;
  version: 1;
  exportedAt: string;
  tripId?: string;
  tripName?: string;
  search: {
    searchedAt: string;
    minKw: number;
    operators: string[];
  };
  stations: Array<{
    id: number;
    name: string;
    operator: string;
    maxKw: number;
    lat: number;
    lng: number;
    country?: string;
    town?: string;
  }>;
};

export function evSitesToTripData(
  sites: EvChargeSite[],
  minKw: number,
  operators: string[],
  options?: { showOnMap?: boolean }
): TripEvChargersData {
  return {
    searchedAt: new Date().toISOString(),
    minKw,
    operators: [...operators],
    showOnMap: options?.showOnMap ?? true,
    sites: sites.map((s) => ({
      id: s.id,
      name: s.name,
      operator: s.operator,
      maxKw: s.maxKw,
      lat: s.lat,
      lng: s.lng,
      country: s.country,
      town: s.town,
    })),
  };
}

export function tripEvChargersToSites(data: TripEvChargersData): EvChargeSite[] {
  return data.sites.map((s) => ({ ...s }));
}

export function buildEvChargersJsonDocument(
  data: TripEvChargersData,
  meta?: { tripId?: string; tripName?: string }
): EvChargersJsonDocument {
  return {
    format: EV_CHARGERS_FILE_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    tripId: meta?.tripId,
    tripName: meta?.tripName,
    search: {
      searchedAt: data.searchedAt,
      minKw: data.minKw,
      operators: data.operators,
    },
    stations: data.sites.map((s) => ({
      id: s.id,
      name: s.name,
      operator: s.operator,
      maxKw: s.maxKw,
      lat: s.lat,
      lng: s.lng,
      country: s.country,
      town: s.town,
    })),
  };
}

export function suggestEvChargersFileName(tripName?: string): string {
  const base =
    (tripName && tripName !== "Neue Reise" ? tripName : "SnifferTrek-Ladestationen")
      .replace(/[/\\?%*:|"<>]/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 72) || "SnifferTrek-Ladestationen";
  return `${base}-ladestationen.json`;
}

export function downloadEvChargersJson(doc: EvChargersJsonDocument, fileName: string): void {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}