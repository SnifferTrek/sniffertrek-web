"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import GoogleMap, { useGoogleAutocomplete } from "@/components/GoogleMap";
import { PlannedDayTrip, RouteStop } from "@/lib/types";

type Props = {
  trip: PlannedDayTrip;
  hotel: RouteStop;
  onChange: (patch: Partial<PlannedDayTrip>) => void;
  onRemove: () => void;
};

export default function DayTripRouteEditor({ trip, hotel, onChange, onRemove }: Props) {
  const { ready, attachAutocomplete } = useGoogleAutocomplete();
  const [mapRevision, setMapRevision] = useState(0);
  const [expanded, setExpanded] = useState(true);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const waypointStops = useMemo(() => {
    if (trip.routeStops?.length) return trip.routeStops.filter((s) => s.type === "stop");
    return (trip.stops || []).map((name, index) => ({
      id: `${trip.id}-legacy-${index}`,
      name,
      type: "stop" as const,
    }));
  }, [trip.id, trip.routeStops, trip.stops]);
  // A hotel stop can retain stale route coordinates after the main route was
  // edited (e.g. the label says Pontresina while the coordinates still point
  // to St. Moritz). For a day trip, resolve the displayed base place again by
  // name so start and return are guaranteed to be the selected hotel.
  const dayTripBase = useMemo<RouteStop>(() => ({
    ...hotel,
    lat: undefined,
    lng: undefined,
    bookingAddress: undefined,
  }), [hotel]);
  const routeStops = useMemo<RouteStop[]>(() => [
    { ...dayTripBase, id: `${trip.id}-start`, type: "start", isHotel: false },
    ...waypointStops.map((s) => ({ ...s, type: "stop" as const, isHotel: false })),
    { ...dayTripBase, id: `${trip.id}-end`, type: "end", isHotel: false },
  ], [dayTripBase, trip.id, waypointStops]);

  useEffect(() => {
    if (!ready) return;
    waypointStops.forEach((stop) => {
      const input = inputRefs.current[stop.id];
      if (!input) return;
      attachAutocomplete(input, (name, lat, lng) => {
        const next = waypointStops.map((current) => current.id === stop.id ? { ...current, name, lat, lng } : current);
        onChange({ routeStops: next, stops: next.map((s) => s.name) });
      });
    });
  }, [attachAutocomplete, onChange, ready, waypointStops]);

  const updateWaypoint = (id: string, patch: Partial<RouteStop>) => {
    const next = waypointStops.map((stop) => stop.id === id ? { ...stop, ...patch } : stop);
    onChange({ routeStops: next, stops: next.map((s) => s.name) });
  };
  const addWaypoint = () => {
    const next = [...waypointStops, { id: `${trip.id}-stop-${Date.now()}`, name: "", type: "stop" as const }];
    onChange({ routeStops: next, stops: next.map((s) => s.name) });
  };
  const removeWaypoint = (id: string) => {
    const next = waypointStops.filter((stop) => stop.id !== id);
    onChange({ routeStops: next, stops: next.map((s) => s.name) });
  };

  const isHike = trip.type === "hike";
  const complete = !!trip.title.trim() && !!trip.date && (isHike ? (trip.manualPath?.length || 0) >= 2 : waypointStops.some((stop) => stop.name.trim()));
  const googleMapsUrl = !isHike && waypointStops.some((stop) => stop.name.trim())
    ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(hotel.name)}&destination=${encodeURIComponent(hotel.name)}&waypoints=${encodeURIComponent(waypointStops.filter((stop) => stop.name.trim()).map((stop) => stop.name.trim()).join("|"))}&travelmode=driving`
    : "";
  return (
    <div className={`rounded-lg border p-2 space-y-2 ${complete ? "border-green-200 bg-green-50/60" : "border-purple-100 bg-white"}`}>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => setExpanded((value) => !value)} className="min-w-0 flex-1 text-left">
          <span className={`block truncate text-xs font-semibold ${complete ? "text-green-800" : "text-purple-900"}`}>{trip.title.trim() || "Neuer Tagesausflug"}</span>
          <span className={`block text-[11px] ${complete ? "text-green-700" : "text-gray-500"}`}>{trip.date || "Datum festlegen"}{trip.routeInfo ? ` · ${trip.routeInfo.distance} · ${trip.routeInfo.duration}` : ""}</span>
        </button>
        <button type="button" onClick={() => setExpanded((value) => !value)} className={`rounded px-2 py-1 text-xs ${complete ? "text-green-700" : "text-purple-700"}`}>{expanded ? "Zuklappen" : "Öffnen"}</button>
      </div>
      {!expanded ? null : <>
      <input value={trip.title} onChange={(e) => onChange({ title: e.target.value })} placeholder="z. B. Livigno-Rundfahrt" className="w-full rounded border border-gray-200 px-2 py-1 text-xs" />
      <div className="grid grid-cols-2 gap-1.5">
        <input type="date" value={trip.date} onChange={(e) => onChange({ date: e.target.value })} className="rounded border border-gray-200 px-2 py-1 text-xs" />
        <input value={trip.route || ""} onChange={(e) => onChange({ route: e.target.value })} placeholder="Routenname" className="rounded border border-gray-200 px-2 py-1 text-xs" />
      </div>
      <label className="block text-[11px] text-gray-500">Abfahrt für die Routenberechnung
        <input type="time" value={trip.departureTime || "08:00"} onChange={(e) => onChange({ departureTime: e.target.value })} className="mt-1 w-full rounded border border-gray-200 px-2 py-1 text-xs text-gray-800" />
      </label>
      <select value={trip.type || "drive"} onChange={(e) => onChange({ type: e.target.value as "drive" | "hike", routeInfo: undefined })} className="w-full rounded border border-gray-200 px-2 py-1 text-xs">
        <option value="drive">Autoroute ab {hotel.name}</option>
        <option value="hike">Wanderung – Weg frei auf Karte zeichnen</option>
      </select>
      {!isHike && <div className="rounded border border-gray-100 bg-gray-50 p-2 space-y-1">
        <div className="flex items-center justify-between text-[11px] font-semibold text-gray-700"><span>{hotel.name} → … → {hotel.name}</span><button type="button" onClick={addWaypoint} className="text-purple-700 hover:underline">+ Zwischenziel</button></div>
        {waypointStops.map((stop, index) => (
          <div key={stop.id} className="flex items-center gap-1">
            <span className="w-4 text-center text-[10px] text-gray-400">{index + 1}</span>
            <input ref={(el) => { inputRefs.current[stop.id] = el; }} value={stop.name} onChange={(e) => updateWaypoint(stop.id, { name: e.target.value, lat: undefined, lng: undefined })} placeholder="Ort eingeben" className="min-w-0 flex-1 rounded border border-gray-200 px-2 py-1 text-xs" />
            <button type="button" onClick={() => removeWaypoint(stop.id)} className="px-1 text-xs text-red-500">×</button>
          </div>
        ))}
        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500"><span>{trip.routeInfo ? `${trip.routeInfo.distance} · ${trip.routeInfo.duration}` : "Route noch nicht berechnet"}</span><button type="button" onClick={() => setMapRevision((v) => v + 1)} className="rounded border border-purple-200 bg-white px-2 py-1 font-semibold text-purple-700">Route berechnen</button></div>
        {googleMapsUrl && <div className="flex items-center justify-between gap-2 pt-1"><label className="flex items-center gap-1 text-[11px] text-amber-700"><input type="checkbox" checked={trip.seasonalRouteConfirmed === true} onChange={(e) => onChange({ seasonalRouteConfirmed: e.target.checked })} /> Saisonroute trotz Warnung bestätigt</label><a href={googleMapsUrl} target="_blank" rel="noreferrer" className="text-[11px] font-semibold text-blue-700 hover:underline">In Google Maps prüfen</a></div>}
      </div>}
      {isHike && <div className="flex items-center gap-2"><p className="flex-1 rounded border border-purple-100 bg-purple-50 px-2 py-1 text-[11px] text-purple-800">Klicke auf der Karte die Wanderpunkte nacheinander an. Es wird keine Autoroute berechnet.</p><button type="button" disabled={!trip.manualPath?.length} onClick={() => onChange({ manualPath: (trip.manualPath || []).slice(0, -1) })} className="rounded border border-purple-200 bg-white px-2 py-1 text-[11px] font-semibold text-purple-700 disabled:opacity-40">Letzten Punkt zurück</button><button type="button" onClick={() => onChange({ manualPath: [] })} className="rounded border border-purple-200 bg-white px-2 py-1 text-[11px] font-semibold text-purple-700">Weg löschen</button></div>}
      <div className="h-48 overflow-hidden rounded-lg"><GoogleMap key={`${trip.id}-${mapRevision}`} stops={isHike ? [hotel] : routeStops} viaPoints={isHike ? [] : (trip.viaPoints || [])} travelMode="auto" departureTime={!isHike && trip.date ? `${trip.date}T${trip.departureTime || "08:00"}:00` : undefined} preserveViewport manualDraw={isHike} manualPath={trip.manualPath || []} onManualPathChange={(path) => onChange({ manualPath: path })} onManualPathClear={() => onChange({ manualPath: [] })} onManualPathUndo={() => onChange({ manualPath: (trip.manualPath || []).slice(0, -1) })} onViaPointsChange={isHike ? undefined : (points) => onChange({ viaPoints: points })} onRouteCalculated={isHike ? undefined : (info) => onChange({ routeInfo: info, stops: waypointStops.map((s) => s.name) })} onError={() => onChange({ routeInfo: undefined })} /></div>
      <textarea value={trip.notes || ""} onChange={(e) => onChange({ notes: e.target.value })} placeholder="Notizen" rows={2} className="w-full rounded border border-gray-200 px-2 py-1 text-xs" />
      <div className="flex items-center justify-between"><label className="flex items-center gap-1 text-[11px] text-gray-600"><input type="checkbox" checked={trip.includeInReport !== false} onChange={(e) => onChange({ includeInReport: e.target.checked })} /> Im PDF</label><button type="button" onClick={onRemove} className="text-[11px] text-red-600 hover:underline">Entfernen</button></div>
      </>}
    </div>
  );
}
