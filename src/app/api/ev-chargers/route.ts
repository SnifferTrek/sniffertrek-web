import { NextRequest, NextResponse } from "next/server";
import {
  filterChargeSites,
  mapOcmPoi,
  pickSitesForRouteSamples,
  type EvChargeSite,
  type EvOperatorId,
} from "@/lib/evCharging";

type Body = {
  points?: Array<{ lat: number; lng: number }>;
  minKw?: number;
  operators?: EvOperatorId[];
  radiusKm?: number;
};

const OCM_KEY = process.env.OPEN_CHARGE_MAP_API_KEY?.trim() || "";

async function fetchOcmAt(lat: number, lng: number, radiusKm: number): Promise<EvChargeSite[]> {
  const keyPart = OCM_KEY ? `&key=${encodeURIComponent(OCM_KEY)}` : "";
  const url =
    `https://api.openchargemap.io/v3/poi/?output=json&latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lng))}&distance=${encodeURIComponent(String(radiusKm))}` +
    `&distanceunit=KM&maxresults=45&compact=true&verbose=false${keyPart}`;

  const res = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
  const text = await res.text();
  if (!res.ok || text.includes("API key")) return [];
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: EvChargeSite[] = [];
  for (const raw of data) {
    const mapped = mapOcmPoi(raw as Parameters<typeof mapOcmPoi>[0]);
    if (mapped) out.push(mapped);
  }
  return out;
}

export async function POST(request: NextRequest) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const points = (body.points || []).filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)
  );
  if (points.length === 0) {
    return NextResponse.json({ error: "Missing route sample points" }, { status: 400 });
  }

  if (!OCM_KEY) {
    return NextResponse.json(
      { sites: [], total: 0, ocmKeyMissing: true, source: "none" as const },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const minKw = Math.max(0, Number(body.minKw) || 50);
  const operators = (body.operators?.length ? body.operators : ["all"]) as EvOperatorId[];
  const radiusKm = Math.min(80, Math.max(15, Number(body.radiusKm) || 40));

  const byId = new Map<number, EvChargeSite>();
  const batch = points.slice(0, 32);
  const results = await Promise.all(
    batch.map((p) => fetchOcmAt(p.lat, p.lng, radiusKm).catch(() => []))
  );
  for (const list of results) {
    for (const site of list) {
      if (!byId.has(site.id)) byId.set(site.id, site);
    }
  }

  const filtered = filterChargeSites(Array.from(byId.values()), minKw, operators);
  const alongRoute = pickSitesForRouteSamples(filtered, batch, 5, 120);

  return NextResponse.json(
    { sites: alongRoute, total: alongRoute.length },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}