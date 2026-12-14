import { decodePolyline } from "@/lib/routeInsertIndex";

export type EvOperatorId =
  | "ionity"
  | "fastned"
  | "enelx"
  | "tesla"
  | "shell"
  | "totalenergies"
  | "electra"
  | "all";

export const EV_OPERATOR_OPTIONS: { id: EvOperatorId; label: string; match: RegExp | null }[] = [
  { id: "ionity", label: "Ionity", match: /ionity/i },
  { id: "fastned", label: "Fastned", match: /fastned/i },
  { id: "enelx", label: "Enel X Way", match: /enel\s*x|enelx/i },
  { id: "tesla", label: "Tesla Supercharger", match: /tesla/i },
  { id: "shell", label: "Shell Recharge", match: /shell/i },
  { id: "totalenergies", label: "TotalEnergies", match: /total\s*energies|totalenergies/i },
  { id: "electra", label: "Electra", match: /electra/i },
  { id: "all", label: "Alle Netze", match: null },
];

/** Voreinstellungen pro Reise-Region (Operatoren). */
export const EV_REGION_PRESETS: { id: string; label: string; operators: EvOperatorId[] }[] = [
  { id: "dach_ionity", label: "DACH — Schwerpunkt Ionity", operators: ["ionity", "fastned", "shell"] },
  { id: "fr_it", label: "Frankreich & Italien — Ionity", operators: ["ionity", "totalenergies", "enelx"] },
  { id: "eu_mix", label: "Europa — Mix (Ionity, Fastned, Tesla)", operators: ["ionity", "fastned", "tesla", "shell"] },
];

type LatLng = { lat: number; lng: number };

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Gleichmässig von Start bis Ziel – wichtig für lange Routen (nicht nur ersten Abschnitt). */
export function samplePointsEvenly(path: LatLng[], maxPoints = 32): LatLng[] {
  if (path.length === 0) return [];
  if (path.length === 1) return [{ ...path[0] }];
  if (path.length <= maxPoints) return path.map((p) => ({ ...p }));

  const cumDist: number[] = [0];
  for (let i = 1; i < path.length; i++) {
    cumDist.push(
      cumDist[i - 1] + haversineKm(path[i - 1].lat, path[i - 1].lng, path[i].lat, path[i].lng)
    );
  }
  const total = cumDist[cumDist.length - 1];
  if (total <= 0) return [{ ...path[0] }];

  const out: LatLng[] = [];
  for (let k = 0; k < maxPoints; k++) {
    const target = maxPoints === 1 ? 0 : (k / (maxPoints - 1)) * total;
    let segIdx = 1;
    while (segIdx < cumDist.length - 1 && cumDist[segIdx] < target) segIdx++;
    const d0 = cumDist[segIdx - 1];
    const d1 = cumDist[segIdx];
    const t = d1 > d0 ? (target - d0) / (d1 - d0) : 0;
    const p0 = path[segIdx - 1];
    const p1 = path[segIdx];
    out.push({
      lat: p0.lat + t * (p1.lat - p0.lat),
      lng: p0.lng + t * (p1.lng - p0.lng),
    });
  }
  return out;
}

export function samplePointsAlongPath(path: LatLng[], stepKm = 55, maxPoints = 32): LatLng[] {
  return samplePointsEvenly(path, maxPoints);
}

/** Top-kW je Routenabschnitt, damit nicht nur ein dichtes Gebiet (z. B. Italien) dominiert. */
export function pickSitesForRouteSamples(
  sites: EvChargeSite[],
  samplePoints: LatLng[],
  perSegment = 5,
  maxTotal = 120
): EvChargeSite[] {
  if (!sites.length || !samplePoints.length) return sites;
  const buckets: EvChargeSite[][] = samplePoints.map(() => []);
  for (const site of sites) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < samplePoints.length; i++) {
      const sp = samplePoints[i];
      const d = haversineKm(site.lat, site.lng, sp.lat, sp.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    buckets[bestIdx].push(site);
  }
  const seen = new Set<number>();
  const out: EvChargeSite[] = [];
  for (const bucket of buckets) {
    bucket.sort((a, b) => b.maxKw - a.maxKw);
    for (const s of bucket.slice(0, perSegment)) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      out.push(s);
      if (out.length >= maxTotal) return out;
    }
  }
  return out;
}

type OcmConnection = { PowerKW?: number; ConnectionType?: { Title?: string } };
type OcmPoi = {
  ID: number;
  AddressInfo?: {
    Title?: string;
    AddressLine1?: string;
    Town?: string;
    Country?: { ISOCode?: string; Title?: string };
    Latitude: number;
    Longitude: number;
  };
  OperatorInfo?: { Title?: string };
  Connections?: OcmConnection[];
};

export function maxPowerKwFromConnections(connections?: OcmConnection[]): number {
  if (!connections?.length) return 0;
  let max = 0;
  for (const c of connections) {
    const kw = Number(c.PowerKW);
    if (Number.isFinite(kw) && kw > max) max = kw;
  }
  return max;
}

export function matchesOperators(label: string, selected: EvOperatorId[]): boolean {
  if (selected.includes("all") || selected.length === 0) return true;
  for (const id of selected) {
    const opt = EV_OPERATOR_OPTIONS.find((o) => o.id === id);
    if (!opt?.match) continue;
    if (opt.match.test(label)) return true;
  }
  return false;
}

/** Google/OCM ohne Leistungsdaten – grobe Schätzung für Filter. */
export function estimateMaxKw(label: string): number {
  const s = label.toLowerCase();
  if (/ionity|supercharger|fastned|electra|bp\s*pulse|ionity/i.test(s)) return 150;
  if (/enel\s*x|shell\s*recharge|totalenergies|mega\s*charger|hpc|350\s*kw/i.test(s)) return 100;
  if (/charger|ladestation|charging|ladesäule|ev\b/i.test(s)) return 50;
  return 22;
}

export function effectiveMaxKw(site: EvChargeSite): number {
  const label = `${site.operator} ${site.name}`;
  return site.maxKw > 0 ? site.maxKw : estimateMaxKw(label);
}

export type EvChargeSite = {
  id: number;
  name: string;
  operator: string;
  maxKw: number;
  lat: number;
  lng: number;
  country?: string;
  town?: string;
};

export function mapOcmPoi(poi: OcmPoi): EvChargeSite | null {
  const ai = poi.AddressInfo;
  if (!ai || !Number.isFinite(ai.Latitude) || !Number.isFinite(ai.Longitude)) return null;
  const maxKw = maxPowerKwFromConnections(poi.Connections);
  const operator = (poi.OperatorInfo?.Title || "").trim();
  return {
    id: poi.ID,
    name: (ai.Title || operator || "Ladestation").trim(),
    operator: operator || "Unbekannt",
    maxKw,
    lat: ai.Latitude,
    lng: ai.Longitude,
    country: ai.Country?.ISOCode || ai.Country?.Title,
    town: ai.Town,
  };
}

export function filterChargeSites(
  sites: EvChargeSite[],
  minKw: number,
  operators: EvOperatorId[]
): EvChargeSite[] {
  return sites
    .filter((s) => {
      const label = `${s.operator} ${s.name}`;
      return matchesOperators(label, operators) && effectiveMaxKw(s) >= minKw;
    })
    .map((s) => (s.maxKw > 0 ? s : { ...s, maxKw: effectiveMaxKw(s) }));
}

export function polylineToSamplePoints(encoded: string | undefined, maxPoints = 32): LatLng[] {
  if (!encoded?.trim()) return [];
  return samplePointsEvenly(decodePolyline(encoded), maxPoints);
}