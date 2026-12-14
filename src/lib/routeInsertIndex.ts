import type { RouteStop } from "@/lib/types";

type LatLng = { lat: number; lng: number };

export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = (result & 1) ? ~(result >> 1) : (result >> 1);
    lat += dlat;
    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = (result & 1) ? ~(result >> 1) : (result >> 1);
    lng += dlng;
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function distPointToSegmentKm(p: LatLng, a: LatLng, b: LatLng): number {
  const ab = haversineKm(a.lat, a.lng, b.lat, b.lng);
  if (ab < 0.001) return haversineKm(p.lat, p.lng, a.lat, a.lng);
  const ap = haversineKm(a.lat, a.lng, p.lat, p.lng);
  const bp = haversineKm(b.lat, b.lng, p.lat, p.lng);
  const s = (ap + bp + ab) / 2;
  const areaSq = Math.max(0, s * (s - ap) * (s - bp) * (s - ab));
  const height = (2 * Math.sqrt(areaSq)) / ab;
  if (ap * ap > bp * bp + ab * ab) return bp;
  if (bp * bp > ap * ap + ab * ab) return ap;
  return height;
}

/** Lotfusspunkt auf Segment (lat/lng-linear, ausreichend für Routenabschnitte). */
function closestOnSegment(p: LatLng, a: LatLng, b: LatLng): { t: number; distKm: number } {
  const dy = b.lat - a.lat;
  const dx = b.lng - a.lng;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-14) {
    return { t: 0, distKm: haversineKm(p.lat, p.lng, a.lat, a.lng) };
  }
  let t = ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const proj = { lat: a.lat + t * dy, lng: a.lng + t * dx };
  return { t, distKm: haversineKm(p.lat, p.lng, proj.lat, proj.lng) };
}

function projectPointOnPath(
  path: LatLng[],
  point: LatLng
): { arcKm: number; minDistKm: number } {
  if (path.length < 2) {
    return { arcKm: 0, minDistKm: path.length === 1 ? haversineKm(point.lat, point.lng, path[0].lat, path[0].lng) : Infinity };
  }
  let arc = 0;
  let best = { arcKm: 0, minDistKm: Infinity };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const segLen = haversineKm(a.lat, a.lng, b.lat, b.lng);
    const { t, distKm } = closestOnSegment(point, a, b);
    if (distKm < best.minDistKm) {
      best = { arcKm: arc + t * segLen, minDistKm: distKm };
    }
    arc += segLen;
  }
  return best;
}

/** Zwischen welchen Stopps (Liste) liegt der Ort geografisch am nächsten? */
function insertIndexFromNearestGap(stops: RouteStop[], point: LatLng): number {
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) continue;
    if (!a.name.trim() || !b.name.trim()) continue;
    const d = distPointToSegmentKm(point, { lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i + 1;
    }
  }
  if (bestIdx >= 0) return Math.max(1, Math.min(stops.length, bestIdx));
  return insertIndexFromDetour(stops, point);
}

function insertIndexFromPolylineArc(stops: RouteStop[], point: LatLng, path: LatLng[]): number {
  const gapFallback = insertIndexFromNearestGap(stops, point);
  const click = projectPointOnPath(path, point);

  const anchors: Array<{ stopIndex: number; arcKm: number }> = [];
  let lastArc = 0;
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    if (s.lat == null || s.lng == null || !s.name.trim()) continue;
    let arc = projectPointOnPath(path, { lat: s.lat, lng: s.lng }).arcKm;
    arc = Math.max(arc, lastArc);
    lastArc = arc;
    anchors.push({ stopIndex: i, arcKm: arc });
  }
  if (anchors.length < 2) return gapFallback;

  for (let k = 0; k < anchors.length - 1; k++) {
    const a = anchors[k];
    const b = anchors[k + 1];
    if (click.arcKm >= a.arcKm && click.arcKm <= b.arcKm) {
      return b.stopIndex;
    }
  }
  if (click.arcKm < anchors[0].arcKm) return Math.max(1, anchors[0].stopIndex);
  const afterLast = anchors[anchors.length - 1].stopIndex + 1;
  return Math.max(1, Math.min(stops.length, afterLast > gapFallback ? afterLast : gapFallback));
}

function insertIndexFromDetour(stops: RouteStop[], point: LatLng): number {
  let bestIdx = stops.findIndex((s) => s.type === "end");
  if (bestIdx < 0) bestIdx = stops.length;
  let minDetour = Infinity;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) continue;
    if (!a.name.trim() || !b.name.trim()) continue;
    const ab = haversineKm(a.lat, a.lng, b.lat, b.lng);
    const ac = haversineKm(a.lat, a.lng, point.lat, point.lng);
    const cb = haversineKm(point.lat, point.lng, b.lat, b.lng);
    const detour = ac + cb - ab;
    if (detour < minDetour) {
      minDetour = detour;
      bestIdx = i + 1;
    }
  }
  return Math.max(1, Math.min(stops.length, bestIdx));
}

const ROUTE_SNAP_KM = 150;

/** Beste Listenposition für einen neuen Stopp (0…stops.length, vor stops[bestIdx]). */
export function resolveBestStopInsertIndex(
  stops: RouteStop[],
  point: LatLng,
  routePath?: LatLng[] | null
): number {
  if (stops.length < 2) return stops.length;

  const gapIdx = insertIndexFromNearestGap(stops, point);
  if (!routePath || routePath.length < 2) {
    return gapIdx;
  }

  const snap = projectPointOnPath(routePath, point);
  // Weit ab von der bereits berechneten Linie → geografisch zwischen den passendsten Stopps
  if (snap.minDistKm > ROUTE_SNAP_KM) {
    return gapIdx;
  }

  const polyIdx = insertIndexFromPolylineArc(stops, point, routePath);
  if (Number.isFinite(polyIdx) && polyIdx > 0) return polyIdx;
  return gapIdx > 0 ? gapIdx : insertIndexFromDetour(stops, point);
}