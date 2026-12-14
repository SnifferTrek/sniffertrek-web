"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ImagePlus, Info, Loader2, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { AiPoiSuggestion, PlannedActivity, RouteStop } from "@/lib/types";
import { roleLabel, stopHasBriefContent } from "@/lib/stopBrief";

type RouteStopBriefPanelProps = {
  stop: RouteStop;
  expanded: boolean;
  onToggleExpand: () => void;
  loading: boolean;
  onLoadBrief: () => void;
  included: boolean;
  onSetIncluded: (included: boolean) => void;
  onClearBrief: () => void;
  onSaveDescription: (text: string) => void;
  onPhotoDataUrl: (dataUrl: string | undefined) => void;
  onReloadPhoto: () => void;
  onAlternatePhoto: () => void;
  imageUrlToDataUrl: (url: string) => Promise<string | undefined>;
  fileToDataUrl: (file: File) => Promise<string | undefined>;
  /** nested = unter Route; list = Ortsinfo-Tab (Stopp-Liste); card = immer offen. */
  layout?: "nested" | "card" | "list";
  activities?: PlannedActivity[];
  onAddActivity?: () => void;
  onUpdateActivity?: (id: string, patch: Partial<PlannedActivity>) => void;
  onRemoveActivity?: (id: string) => void;
  activitySuggestions?: AiPoiSuggestion[];
  activitySuggestionsLoading?: boolean;
  activitySuggestionsError?: string | null;
  onDiscoverActivities?: () => void;
  onAdoptActivitySuggestion?: (suggestion: AiPoiSuggestion) => void;
  adoptedActivityNames?: Set<string>;
  suggestionPhotos?: Record<string, string>;
};

export default function RouteStopBriefPanel({
  stop,
  expanded,
  onToggleExpand,
  loading,
  onLoadBrief,
  included,
  onSetIncluded,
  onClearBrief,
  onSaveDescription,
  onPhotoDataUrl,
  onReloadPhoto,
  onAlternatePhoto,
  imageUrlToDataUrl,
  fileToDataUrl,
  layout = "nested",
  activities = [],
  onAddActivity,
  onUpdateActivity,
  onRemoveActivity,
  activitySuggestions = [],
  activitySuggestionsLoading = false,
  activitySuggestionsError,
  onDiscoverActivities,
  onAdoptActivitySuggestion,
  adoptedActivityNames = new Set<string>(),
  suggestionPhotos = {},
}: RouteStopBriefPanelProps) {
  const locale = useLocale();
  const tt = useTranslations("planerTabs");
  const [draft, setDraft] = useState(stop.discoveryDescription || "");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(stop.discoveryDescription || "");
  }, [stop.id, stop.discoveryDescription]);
  const hasContent = stopHasBriefContent(stop);
  const photoSrc = stop.discoveryPhotoDataUrl || stop.discoveryPhotoUrl;

  const showBody = layout === "card" || expanded;

  return (
    <div
      className={
        layout === "list"
          ? "mb-1"
          : layout === "card"
            ? "mb-2"
            : "ml-9 mr-1 -mt-0.5 mb-1"
      }
    >
      {layout === "list" && (
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${
            expanded
              ? "border-blue-200 bg-blue-50/60 shadow-sm"
              : "border-gray-100 bg-white hover:border-gray-200 hover:bg-gray-50/80"
          }`}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-gray-900">{stop.name}</span>
            <span className="text-xs font-medium text-gray-500">{roleLabel(stop, locale)}</span>
          </span>
          <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            {hasContent ? (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                {tt("stopBriefLabel")}
              </span>
            ) : null}
            {included ? (
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                PDF
              </span>
            ) : null}
            {expanded ? (
              <ChevronUp className="h-4 w-4 text-gray-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-gray-500" />
            )}
          </span>
        </button>
      )}
      {layout === "nested" && (
        <button
          type="button"
          onClick={onToggleExpand}
          className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left text-xs font-medium text-gray-500 hover:bg-gray-50 hover:text-gray-800"
        >
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>
            {hasContent ? tt("stopBriefLabel") : tt("stopBriefAdd")}
            {hasContent ? ` · ${roleLabel(stop, locale)}` : ""}
          </span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5 ml-auto" /> : <ChevronDown className="h-3.5 w-3.5 ml-auto" />}
        </button>
      )}

      {showBody && (
        <div className="mt-2 rounded-xl border border-gray-100 bg-gray-50/80 p-3 space-y-3">
          <label className="flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={included}
              onChange={(e) => onSetIncluded(e.target.checked)}
              className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            {tt("includeInReport")}
          </label>
          {stop.lat == null || stop.lng == null ? (
            <p className="text-[10px] text-amber-700">{tt("stopBriefNoCoords")}</p>
          ) : null}
          <div
            className={`flex gap-4 ${layout === "card" ? "flex-col" : "flex-col sm:flex-row"}`}
          >
            <div className={layout === "card" ? "w-full" : "shrink-0"}>
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt=""
                  className="h-48 w-full max-w-md rounded-lg object-cover border border-gray-200 bg-white"
                />
              ) : (
                <div className="flex h-48 w-full max-w-md items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white text-[10px] text-gray-400">
                  {tt("noImage")}
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <label className="flex flex-1 min-w-[7rem] cursor-pointer items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-600 hover:border-blue-300">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {tt("ownImage")}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (!file) return;
                      void fileToDataUrl(file).then((url) => onPhotoDataUrl(url));
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={loading || !stop.name.trim()}
                  onClick={onReloadPhoto}
                  className="flex-1 min-w-[7rem] rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-600 hover:border-blue-300 disabled:opacity-50"
                >
                  {tt("reloadPhoto")}
                </button>
                <button
                  type="button"
                  disabled={loading || !stop.name.trim()}
                  onClick={onAlternatePhoto}
                  className="flex-1 min-w-[7rem] rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-600 hover:border-blue-300 disabled:opacity-50"
                >
                  {tt("altPhoto")}
                </button>
              </div>
            </div>
            <div className="min-w-0 w-full flex-1">
              <label className="mb-1 block text-xs font-medium text-gray-600">{tt("stopBriefLabel")}</label>
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => {
                  const trimmed = draft.trim();
                  if (trimmed !== (stop.discoveryDescription || "").trim()) {
                    onSaveDescription(trimmed);
                  }
                }}
                rows={7}
                placeholder={tt("placeInfoPlaceholder")}
                className="w-full resize-y rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm leading-relaxed text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading || !stop.name.trim()}
              onClick={onLoadBrief}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {tt("loadInfo")}
            </button>
            {hasContent && (
              <button
                type="button"
                onClick={onClearBrief}
                className="text-xs text-red-600 hover:underline"
              >
                {tt("removePlaceInfo")}
              </button>
            )}
          </div>
          {onAddActivity && (
            <div className="border-t border-gray-200 pt-3 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-gray-700">Aktivitäten vor Ort</label>
                <div className="flex gap-1.5">
                  {onDiscoverActivities && <button type="button" onClick={onDiscoverActivities} disabled={activitySuggestionsLoading} className="rounded-lg border border-purple-200 bg-purple-50 px-2 py-1 text-[11px] font-semibold text-purple-700 disabled:opacity-50">{activitySuggestionsLoading ? "Suche…" : "10 Aktivitäten entdecken"}</button>}
                  <button type="button" onClick={onAddActivity} className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700">+ Aktivität</button>
                </div>
              </div>
              {activitySuggestionsError ? <p className="text-[11px] text-red-600">{activitySuggestionsError}</p> : null}
              {activitySuggestions.length > 0 ? (
                <div className="space-y-1.5 rounded-lg border border-purple-100 bg-purple-50/50 p-2">
                  <p className="text-[11px] font-semibold text-purple-800">Vorschläge für {stop.name}</p>
                  {activitySuggestions.slice(0, 10).map((suggestion) => {
                    const adopted = adoptedActivityNames.has(suggestion.name.trim().toLowerCase());
                    return <div key={suggestion.name} className="rounded border border-gray-200 bg-white p-2">
                      <div className="flex items-start gap-2">{suggestionPhotos[suggestion.name] ? <img src={suggestionPhotos[suggestion.name]} alt="" className="h-12 w-16 shrink-0 rounded object-cover" /> : null}<div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><div><p className="text-xs font-semibold text-gray-800">{suggestion.name}</p><p className="text-[10px] text-gray-500">{suggestion.category}</p></div><button type="button" disabled={adopted} onClick={() => onAdoptActivitySuggestion?.(suggestion)} className="shrink-0 rounded border border-blue-200 px-2 py-1 text-[10px] font-semibold text-blue-700 disabled:border-emerald-200 disabled:text-emerald-700">{adopted ? "Übernommen" : "Übernehmen"}</button></div></div></div>
                      {suggestion.description ? <p className="mt-1 text-[11px] leading-snug text-gray-600">{suggestion.description}</p> : null}
                    </div>;
                  })}
                </div>
              ) : null}
              {activities.map((activity) => (
                <div key={activity.id} className="rounded-lg border border-gray-200 bg-white p-2 space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input value={activity.title} onChange={(e) => onUpdateActivity?.(activity.id, { title: e.target.value })} placeholder="Titel" className="col-span-2 rounded border border-gray-200 px-2 py-1 text-xs" />
                    <input type="date" value={activity.date} onChange={(e) => onUpdateActivity?.(activity.id, { date: e.target.value })} className="rounded border border-gray-200 px-2 py-1 text-xs" />
                    <input value={activity.time || ""} onChange={(e) => onUpdateActivity?.(activity.id, { time: e.target.value })} placeholder="Zeit (optional)" className="rounded border border-gray-200 px-2 py-1 text-xs" />
                    <input value={activity.duration || ""} onChange={(e) => onUpdateActivity?.(activity.id, { duration: e.target.value })} placeholder="Dauer" className="rounded border border-gray-200 px-2 py-1 text-xs" />
                    <input value={activity.category || ""} onChange={(e) => onUpdateActivity?.(activity.id, { category: e.target.value })} placeholder="Kategorie" className="rounded border border-gray-200 px-2 py-1 text-xs" />
                  </div>
                  <textarea value={activity.description || ""} onChange={(e) => onUpdateActivity?.(activity.id, { description: e.target.value })} placeholder="Notizen, z. B. Parkplatz am Dorfrand" rows={2} className="w-full rounded border border-gray-200 px-2 py-1 text-xs" />
                  {activity.photoDataUrl ? <img src={activity.photoDataUrl} alt="" className="h-24 w-full rounded object-cover" /> : null}
                  <label className="inline-flex cursor-pointer items-center rounded border border-gray-200 px-2 py-1 text-[11px] text-gray-600">
                    Foto hinzufügen
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (file) void fileToDataUrl(file).then((url) => onUpdateActivity?.(activity.id, { photoDataUrl: url }));
                    }} />
                  </label>
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1 text-[11px] text-gray-600"><input type="checkbox" checked={activity.includeInReport !== false} onChange={(e) => onUpdateActivity?.(activity.id, { includeInReport: e.target.checked })} /> Im PDF</label>
                    <button type="button" onClick={() => onRemoveActivity?.(activity.id)} className="text-[11px] text-red-600 hover:underline">Entfernen</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
