import {
  filterChargeSites,
  pickSitesForRouteSamples,
  type EvChargeSite,
  type EvOperatorId,
} from "@/lib/evCharging";

function placeIdHash(placeId: string): number {
  let h = 0;
  for (let i = 0; i < placeId.length; i++) {
    h = (Math.imul(31, h) + placeId.charCodeAt(i)) | 0;
  }
  return Math.abs(h) || 1;
}

/** Fallback ohne Open Charge Map Key – Google Places entlang der Route. */
export async function searchEvChargersGooglePlaces(
  points: Array<{ lat: number; lng: number }>,
  minKw: number,
  operators: EvOperatorId[]
): Promise<EvChargeSite[]> {
  if (typeof window === "undefined" || !window.google?.maps?.places) {
    return [];
  }

  const dummy = document.createElement("div");
  const service = new google.maps.places.PlacesService(dummy);
  const byPlaceId = new Map<string, EvChargeSite>();
  const sample = points.slice(0, 24);

  for (const p of sample) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>((resolve) => {
      const request: google.maps.places.PlaceSearchRequest = {
        location: new google.maps.LatLng(p.lat, p.lng),
        radius: 30_000,
        type: "electric_vehicle_charging_station",
      };

      service.nearbySearch(request, (results, status) => {
        if (status === google.maps.places.PlacesServiceStatus.OK && results) {
          for (const r of results) {
            const pid = r.place_id;
            const loc = r.geometry?.location;
            if (!pid || !loc) continue;
            const name = (r.name || "Ladestation").trim();
            const site: EvChargeSite = {
              id: placeIdHash(pid),
              name,
              operator: name,
              maxKw: 0,
              lat: loc.lat(),
              lng: loc.lng(),
              town: r.vicinity || undefined,
            };
            if (!byPlaceId.has(pid)) byPlaceId.set(pid, site);
          }
        }
        resolve();
      });
    });
  }

  const filtered = filterChargeSites(Array.from(byPlaceId.values()), minKw, operators);
  return pickSitesForRouteSamples(filtered, sample, 4, 100);
}