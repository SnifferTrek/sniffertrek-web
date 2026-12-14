import {
  buildTripFileBlobAsync,
  downloadTripFile,
  parseTripFileBlob,
  suggestTripFileName,
  TRIP_FILE_EXTENSION,
  TRIP_FILE_EXTENSION_LEGACY,
  TRIP_FILE_EXTENSION_PLAIN,
  TRIP_FILE_MIME,
} from "./tripLocalFileDocument";
import { mergeStopsById, syncTripRouteStops } from "./tripStopMerge";
import type { Trip } from "./types";

const LINK_META_KEY = "sniffertrek_trip_file_links";
const IDB_NAME = "sniffertrek_trip_file_handles";
const IDB_STORE = "handles";

type FileLinkMeta = {
  fileName: string;
  linkedAt: string;
};

type StoredHandleRow = {
  tripId: string;
  handle: FileSystemFileHandle;
  fileName: string;
};

export type TripFileLinkState =
  | { status: "none" }
  | { status: "linked"; fileName: string }
  | { status: "needs_reconnect"; fileName: string }
  | { status: "write_failed"; fileName: string; message?: string }
  | { status: "picker_failed" };

declare global {
  interface Window {
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
      types?: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<FileSystemFileHandle>;
    showOpenFilePicker?: (options?: {
      multiple?: boolean;
      types?: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<FileSystemFileHandle[]>;
  }
}

const PICKER_TYPES_TRIP = [
  {
    description: "SnifferTrek Reise",
    accept: {
      "application/zip": [TRIP_FILE_EXTENSION, TRIP_FILE_EXTENSION_PLAIN, ".zip"],
      "application/json": [TRIP_FILE_EXTENSION_LEGACY, ".json"],
    },
  },
];

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== "undefined" && typeof window.showSaveFilePicker === "function";
}

function canOpenFilePicker(): boolean {
  return typeof window !== "undefined" && typeof window.showOpenFilePicker === "function";
}

async function pickTripFileViaInput(): Promise<{ blob: Blob; fileName: string }> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    // Kein accept-Filter: macOS graut .sniffertrek sonst aus (unbekannte Extension)
    input.style.display = "none";
    input.onchange = () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      resolve({ blob: file, fileName: file.name });
    };
    document.body.appendChild(input);
    input.click();
  });
}

/** Safari (und iOS) meldet teils API-Support, der Speichern-Dialog scheitert trotzdem oft. */
export function isSafariBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /Safari/i.test(ua) && !/Chrom|Edg|CriOS|FxiOS|OPR/i.test(ua);
}

export function isLinkedFileAutoSaveReliable(): boolean {
  return isFileSystemAccessSupported() && !isSafariBrowser();
}

const SAFARI_HINT_LAST_KEY = "sniffertrek_safari_save_hint_last";
const SAFARI_HINT_OFF_KEY = "sniffertrek_safari_save_hint_off";
export const SAFARI_SAVE_HINT_INTERVAL_MS = 5 * 60 * 1000;

export function isSafariSaveHintDisabled(): boolean {
  if (typeof window === "undefined") return true;
  return localStorage.getItem(SAFARI_HINT_OFF_KEY) === "1";
}

export function disableSafariSaveHintForever(): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SAFARI_HINT_OFF_KEY, "1");
}

export function shouldShowSafariSaveHint(): boolean {
  if (typeof window === "undefined" || !isSafariBrowser() || isSafariSaveHintDisabled()) return false;
  const last = Number(localStorage.getItem(SAFARI_HINT_LAST_KEY) || 0);
  return Date.now() - last >= SAFARI_SAVE_HINT_INTERVAL_MS;
}

export function markSafariSaveHintShown(): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SAFARI_HINT_LAST_KEY, String(Date.now()));
}

export type SaveTripToFileResult = {
  linkState: TripFileLinkState;
  outcome: "linked" | "download" | "cancelled" | "failed";
  fileName?: string;
};

export type PickSaveFileResult = { handle: FileSystemFileHandle | null; cancelled: boolean };

/** Im Klick-Handler synchron aufrufen – nur ein showSaveFilePicker (Retries verlieren die User-Gesture). */
export function startSaveFilePickerInUserGesture(trip: Trip):
  | { kind: "unsupported" }
  | { kind: "started"; promise: Promise<FileSystemFileHandle> } {
  if (typeof window === "undefined" || typeof window.showSaveFilePicker !== "function") {
    return { kind: "unsupported" };
  }
  if (!window.isSecureContext) {
    return { kind: "unsupported" };
  }
  const suggestedName = suggestTripFileName(trip);
  // Ohne types: auf macOS/Chrome zuverlässiger in der User-Gesture.
  // suggestedName endet auf .sniffertrek.zip – Retry mit types würde die Gesture verlieren.
  const promise = window.showSaveFilePicker({ suggestedName });
  return { kind: "started", promise };
}

/** Safari-Fallback: Teilen-Sheet – asynchron ZIP bauen, dann share. */
export function startShareTripFileInUserGesture(
  trip: Trip,
  beforeWrite?: () => void
): { kind: "unsupported" } | { kind: "started"; promise: Promise<void>; fileName: string } {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return { kind: "unsupported" };
  }
  beforeWrite?.();
  const fileName = suggestTripFileName(trip);
  const promise = (async () => {
    const blob = await buildTripFileBlobAsync(trip);
    const file = new File([blob], fileName, { type: TRIP_FILE_MIME });
    if (typeof navigator.canShare === "function" && !navigator.canShare({ files: [file] })) {
      throw new Error("share_unsupported");
    }
    await navigator.share({
      files: [file],
      title: trip.name && trip.name !== "Neue Reise" ? trip.name : "SnifferTrek-Reise",
    });
  })();
  return { kind: "started", promise, fileName };
}

/** @deprecated Prefer startSaveFilePickerInUserGesture from click handler. */
export function pickSaveFileForTrip(trip: Trip): Promise<PickSaveFileResult> {
  return pickSaveFileHandle(suggestTripFileName(trip));
}

export async function saveTripToChosenHandle(
  trip: Trip,
  handle: FileSystemFileHandle,
  session: TripLocalFileSession = tripLocalFileSession,
  beforeWrite?: () => void
): Promise<SaveTripToFileResult> {
  const state = await session.linkToSaveHandle(trip, handle, beforeWrite);
  if (state.status === "linked") {
    return { linkState: state, outcome: "linked", fileName: state.fileName };
  }
  return { linkState: state, outcome: "failed" };
}

/** Ein Einstieg «Datei speichern»: Systemdialog wenn möglich, Download nur ohne API (nicht Safari). */
export async function saveTripToFile(
  trip: Trip,
  session: TripLocalFileSession = tripLocalFileSession,
  beforeWrite?: () => void
): Promise<SaveTripToFileResult> {
  const suggested = suggestTripFileName(trip);
  const pick = await pickSaveFileHandle(suggested);
  if (pick.cancelled) {
    return { linkState: { status: "none" }, outcome: "cancelled" };
  }
  if (pick.handle) {
    return saveTripToChosenHandle(trip, pick.handle, session, beforeWrite);
  }
  if (isSafariBrowser() || isFileSystemAccessSupported()) {
    return { linkState: { status: "picker_failed" }, outcome: "failed" };
  }
  downloadTripFile(trip, suggested);
  return { linkState: { status: "none" }, outcome: "download", fileName: suggested };
}

/** Safari bricht oft bei strikten custom types ab – zuerst ohne, dann mit .json. */
async function pickSaveFileHandle(suggestedName: string): Promise<PickSaveFileResult> {
  if (!isFileSystemAccessSupported()) return { handle: null, cancelled: false };
  const attempts: (() => Promise<FileSystemFileHandle>)[] = [
    () => window.showSaveFilePicker!({ suggestedName }),
    () => window.showSaveFilePicker!({ suggestedName, types: PICKER_TYPES_TRIP }),
  ];
  for (const attempt of attempts) {
    try {
      return { handle: await attempt(), cancelled: false };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return { handle: null, cancelled: true };
      }
      console.warn("[TripLocalFileSession] showSaveFilePicker attempt failed", err);
    }
  }
  return { handle: null, cancelled: false };
}

function readLinkMetaMap(): Record<string, FileLinkMeta> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LINK_META_KEY);
    return raw ? (JSON.parse(raw) as Record<string, FileLinkMeta>) : {};
  } catch {
    return {};
  }
}

function writeLinkMetaMap(map: Record<string, FileLinkMeta>): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LINK_META_KEY, JSON.stringify(map));
}

export function getTripFileLinkMeta(tripId: string): FileLinkMeta | null {
  return readLinkMetaMap()[tripId] ?? null;
}

function setTripFileLinkMeta(tripId: string, meta: FileLinkMeta): void {
  const map = readLinkMetaMap();
  map[tripId] = meta;
  writeLinkMetaMap(map);
}

/** Nach Speichern (auch Safari-Download): Dateiname merken → nächster Besuch = Datei öffnen. */
export function markTripSavedToFile(tripId: string, fileName: string): void {
  if (!tripId || !fileName) return;
  setTripFileLinkMeta(tripId, { fileName, linkedAt: new Date().toISOString() });
}

export function clearTripFileLinkMeta(tripId: string): void {
  const map = readLinkMetaMap();
  delete map[tripId];
  writeLinkMetaMap(map);
}

const JUST_OPENED_FILE_KEY = "sniffertrek_just_opened_file";
const PENDING_IMPORT_KEY = "sniffertrek_pending_file_import";

/** Nach erfolgreichem «Datei öffnen» – nächster Planer-Mount überspringt den Datei-Hinweis. */
export function markTripFileJustOpened(tripId: string): void {
  if (typeof window === "undefined" || !tripId) return;
  try {
    sessionStorage.setItem(JUST_OPENED_FILE_KEY, tripId);
  } catch {
    /* ignore */
  }
}

/**
 * Reise direkt nach Datei-Import parken (vor Navigation zum Planer).
 * Falls localStorage voll/fehlschlägt, kann der Planer die Datei trotzdem laden.
 */
export function stashPendingFileImport(trip: Trip): void {
  if (typeof window === "undefined" || !trip?.id) return;
  try {
    sessionStorage.setItem(PENDING_IMPORT_KEY, JSON.stringify(trip));
  } catch (err) {
    console.warn("[stashPendingFileImport] sessionStorage failed", err);
  }
}

/** Einmalig: importierte Reise aus sessionStorage holen (und löschen). */
export function consumePendingFileImport(): Trip | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PENDING_IMPORT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_IMPORT_KEY);
    const trip = JSON.parse(raw) as Trip;
    return trip?.id ? trip : null;
  } catch {
    try {
      sessionStorage.removeItem(PENDING_IMPORT_KEY);
    } catch {
      /* ignore */
    }
    return null;
  }
}

/** Einmalig konsumieren (Seitenladen mit bekannter Datei sonst → Hinweis). */
export function consumeTripFileJustOpened(tripId: string): boolean {
  if (typeof window === "undefined" || !tripId) return false;
  try {
    const v = sessionStorage.getItem(JUST_OPENED_FILE_KEY);
    if (v === tripId) {
      sessionStorage.removeItem(JUST_OPENED_FILE_KEY);
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE, { keyPath: "tripId" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutHandle(tripId: string, handle: FileSystemFileHandle, fileName: string): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.objectStore(IDB_STORE).put({ tripId, handle, fileName } satisfies StoredHandleRow);
  });
  db.close();
}

async function idbGetHandle(tripId: string): Promise<StoredHandleRow | null> {
  const db = await openIdb();
  const row = await new Promise<StoredHandleRow | undefined>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    tx.onerror = () => reject(tx.error);
    const req = tx.objectStore(IDB_STORE).get(tripId);
    req.onsuccess = () => resolve(req.result as StoredHandleRow | undefined);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return row ?? null;
}

async function idbDeleteHandle(tripId: string): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.objectStore(IDB_STORE).delete(tripId);
  });
  db.close();
}

type WritableFileHandle = FileSystemFileHandle & {
  queryPermission?(descriptor: { mode: "read" | "readwrite" }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: "read" | "readwrite" }): Promise<PermissionState>;
  createWritable(): Promise<FileSystemWritableFileStream>;
};

async function queryWritePermission(handle: FileSystemFileHandle): Promise<PermissionState | "unknown"> {
  const h = handle as WritableFileHandle;
  if (!h.queryPermission) return "unknown";
  try {
    return await h.queryPermission({ mode: "readwrite" });
  } catch {
    return "unknown";
  }
}

/** Nur in User-Gesture (Speichern-Klick) aufrufen – sonst Chrome-Dialoge beim Öffnen. */
async function ensureWritePermission(handle: FileSystemFileHandle): Promise<boolean> {
  const h = handle as WritableFileHandle;
  const opts = { mode: "readwrite" as const };
  const q = await queryWritePermission(handle);
  if (q === "granted") return true;
  if (q === "unknown" && !h.requestPermission) return true;
  if (h.requestPermission) {
    return (await h.requestPermission(opts)) === "granted";
  }
  return true;
}

/**
 * trip.stops und routes.route.stops zusammenführen (längere Liste gewinnt als Basis).
 * Verhindert, dass UI und Route-Kopie divergieren und Stopps beim Speichern fehlen.
 */
export function coalesceTripStopsForFile(trip: Trip): Trip {
  const a = trip.stops || [];
  const b = trip.routes?.route?.stops || [];
  const stops = a.length >= b.length ? mergeStopsById(a, b) : mergeStopsById(b, a);
  return syncTripRouteStops({
    ...trip,
    stops,
    updatedAt: trip.updatedAt || new Date().toISOString(),
  });
}

/** Stoppliste zum Speichern-Zeitpunkt einfrieren (keine späteren Mutation/Stale-Refs). */
export function freezeTripForFile(trip: Trip): Trip {
  const coalesced = coalesceTripStopsForFile(trip);
  try {
    return JSON.parse(JSON.stringify(coalesced)) as Trip;
  } catch {
    return {
      ...coalesced,
      stops: (coalesced.stops || []).map((s) => ({ ...s })),
      routes: coalesced.routes
        ? {
            ...coalesced.routes,
            route: coalesced.routes.route
              ? {
                  ...coalesced.routes.route,
                  stops: (coalesced.routes.route.stops || []).map((s) => ({ ...s })),
                  viaPoints: [...(coalesced.routes.route.viaPoints || [])],
                }
              : coalesced.routes.route,
          }
        : coalesced.routes,
    };
  }
}

async function writeToHandle(handle: FileSystemFileHandle, trip: Trip): Promise<void> {
  const expectedStops = trip.stops?.length || 0;
  const blob = await buildTripFileBlobAsync(trip);
  // Verifikation vor dem Schreiben: ZIP muss mindestens so viele Stopps haben
  try {
    const check = await parseTripFileBlob(blob);
    const got = check.stops?.length || 0;
    if (expectedStops > 0 && got < expectedStops) {
      throw new Error(
        `stop_count_mismatch: expected ${expectedStops} stops in ZIP, got ${got}`
      );
    }
  } catch (err) {
    if (String(err).includes("stop_count_mismatch")) throw err;
    console.warn("[writeToHandle] pre-write parse check skipped", err);
  }
  const h = handle as WritableFileHandle;
  const writable = await h.createWritable();
  await writable.write(blob);
  await writable.close();
}

export class TripLocalFileSession {
  private handle: FileSystemFileHandle | null = null;
  private fileName = "";
  private tripId = "";
  private writeQueue: Promise<void> = Promise.resolve();
  /** Nächster zu schreibender Stand. */
  private pendingWriteTrip: Trip | null = null;
  /** Stand, der gerade geschrieben wird (gegen ärmere Pending-Snapshots). */
  private writingTrip: Trip | null = null;
  private pendingWriteSeq = 0;

  get linkedFileName(): string {
    return this.fileName;
  }

  get hasActiveHandle(): boolean {
    return !!this.handle;
  }

  /** Älteren Snapshot nicht über einen reicheren (mehr Stopps / neuer) legen. */
  private static isRicherOrSame(candidate: Trip, current: Trip | null): boolean {
    if (!current) return true;
    const cStops = candidate.stops?.length || 0;
    const pStops = current.stops?.length || 0;
    if (cStops !== pStops) return cStops > pStops;
    const cTime = Date.parse(candidate.updatedAt || "") || 0;
    const pTime = Date.parse(current.updatedAt || "") || 0;
    return cTime >= pTime;
  }

  private setPendingWriteTrip(trip: Trip): boolean {
    const frozen = freezeTripForFile(trip);
    const baseline = this.pendingWriteTrip || this.writingTrip;
    if (!TripLocalFileSession.isRicherOrSame(frozen, baseline)) {
      return false;
    }
    this.pendingWriteTrip = frozen;
    this.pendingWriteSeq += 1;
    return true;
  }

  /** Schreibt in einer Queue immer den zuletzt gesetzten Trip (kein veraltetes ZIP mehr). */
  private enqueueDiskWrite(): Promise<void> {
    this.writeQueue = this.writeQueue.catch(() => undefined).then(async () => {
      while (this.pendingWriteTrip && this.handle) {
        const trip = this.pendingWriteTrip;
        const seq = this.pendingWriteSeq;
        this.pendingWriteTrip = null;
        this.writingTrip = trip;
        try {
          const ok = await ensureWritePermission(this.handle);
          if (!ok) {
            this.handle = null;
            throw new Error("permission_denied");
          }
          await writeToHandle(this.handle, trip);
        } finally {
          this.writingTrip = null;
        }
        // Während des Schreibens kam ein neuerer (reicherer) Stand → Schleife erneut
        if (this.pendingWriteSeq === seq && !this.pendingWriteTrip) break;
      }
    });
    return this.writeQueue;
  }

  async resolveLinkState(tripId: string): Promise<TripFileLinkState> {
    this.tripId = tripId;
    const meta = getTripFileLinkMeta(tripId);
    if (!meta) return { status: "none" };

    this.fileName = meta.fileName;
    const stored = await idbGetHandle(tripId);
    if (!stored?.handle) {
      return { status: "needs_reconnect", fileName: meta.fileName };
    }

    this.handle = stored.handle;
    // Nur query – kein requestPermission (sonst Dialog beim Laden/Öffnen)
    const perm = await queryWritePermission(stored.handle);
    if (perm === "denied") {
      this.handle = null;
      return { status: "needs_reconnect", fileName: meta.fileName };
    }
    return { status: "linked", fileName: meta.fileName };
  }

  async linkSaveAs(trip: Trip, beforeWrite?: () => void): Promise<TripFileLinkState> {
    this.tripId = trip.id;
    const suggested = suggestTripFileName(trip);

    const { handle, cancelled } = await pickSaveFileHandle(suggested);
    if (!handle) {
      if (cancelled) return this.resolveLinkState(trip.id);
      if (!isFileSystemAccessSupported()) return { status: "picker_failed" };
      return { status: "picker_failed" };
    }
    return this.linkToSaveHandle(trip, handle, beforeWrite);
  }

  async linkToSaveHandle(
    trip: Trip,
    handle: FileSystemFileHandle,
    beforeWrite?: () => void
  ): Promise<TripFileLinkState> {
    const frozen = freezeTripForFile(trip);
    this.tripId = frozen.id;
    const suggested = suggestTripFileName(frozen);

    try {
      const ok = await ensureWritePermission(handle);
      if (!ok) return { status: "picker_failed" };
      beforeWrite?.();
      await writeToHandle(handle, frozen);
      this.handle = handle;
      this.fileName = handle.name || suggested;
      this.pendingWriteTrip = null;
      setTripFileLinkMeta(frozen.id, { fileName: this.fileName, linkedAt: new Date().toISOString() });
      await idbPutHandle(frozen.id, handle, this.fileName);
      return { status: "linked", fileName: this.fileName };
    } catch (err) {
      console.warn("[TripLocalFileSession] save to handle failed", err);
      return { status: "picker_failed" };
    }
  }

  /**
   * Datei erneut wählen und als Speicherziel für tripId verknüpfen.
   * ID-Mismatch blockiert nicht mehr: die Datei wird Ziel für die aktuelle Reise
   * (Aufrufer schreibt danach den UI-Stand per flushWrite).
   */
  async reconnectOpen(
    tripId: string
  ): Promise<{ state: TripFileLinkState } | { cancelled: true } | null> {
    const restored = await this.tryRestoreLinkedFile(tripId);
    if (restored) return { state: restored };

    if (!isFileSystemAccessSupported()) return null;
    try {
      let handle: FileSystemFileHandle | undefined;
      try {
        const handles = await window.showOpenFilePicker!({ multiple: false });
        handle = handles[0];
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return { cancelled: true };
        }
        return null;
      }
      if (!handle) return null;

      const file = await handle.getFile();
      // Parse nur zur Validierung (SnifferTrek-Datei) – ID darf abweichen.
      try {
        await parseTripFileBlob(file);
      } catch (parseErr) {
        console.warn("[TripLocalFileSession] reconnect: not a trip file", parseErr);
        return null;
      }
      const ok = await ensureWritePermission(handle);
      if (!ok) throw new Error("permission_denied");

      const fileName = handle.name || file.name;
      this.tripId = tripId;
      this.handle = handle;
      this.fileName = fileName;
      setTripFileLinkMeta(tripId, { fileName, linkedAt: new Date().toISOString() });
      await idbPutHandle(tripId, handle, fileName);
      return { state: { status: "linked", fileName } };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return { cancelled: true };
      }
      console.warn("[TripLocalFileSession] reconnect failed", err);
      return null;
    }
  }

  /** Nach Tab-Neustart: Handle wiederherstellen, Schreibrecht erst bei Speichern anfordern. */
  async tryRestoreLinkedFile(tripId: string): Promise<TripFileLinkState | null> {
    const meta = getTripFileLinkMeta(tripId);
    if (!meta) return null;
    const stored = await idbGetHandle(tripId);
    if (!stored?.handle) return null;
    const perm = await queryWritePermission(stored.handle);
    if (perm === "denied") return null;
    this.tripId = tripId;
    this.handle = stored.handle;
    this.fileName = meta.fileName;
    return { status: "linked", fileName: meta.fileName };
  }

  /** Datei-Handle von OS/PWA-Launch übernehmen (Doppelklick / Öffnen mit). */
  async adoptFileHandle(
    tripId: string,
    handle: FileSystemFileHandle,
    fileName?: string,
  ): Promise<void> {
    const name = fileName || handle.name || "Reise.sniffertrek.zip";
    this.tripId = tripId;
    this.handle = handle;
    this.fileName = name;
    setTripFileLinkMeta(tripId, { fileName: name, linkedAt: new Date().toISOString() });
    try {
      await idbPutHandle(tripId, handle, name);
    } catch (err) {
      console.warn("[TripLocalFileSession] adoptFileHandle idb failed", err);
    }
  }

  async openFileAsNewTrip(): Promise<Trip | null> {
    try {
      let fileBlob: Blob;
      let fileName = "";
      let handle: FileSystemFileHandle | null = null;

      // Safari: File System Access oft unzuverlässig → klassischer File-Input.
      const preferInput = isSafariBrowser() || !canOpenFilePicker();

      if (!preferInput) {
        try {
          // Ohne types: .sniffertrek ist auf macOS sonst oft ausgegraut
          const handles = await window.showOpenFilePicker!({ multiple: false });
          handle = handles[0];
          const file = await handle.getFile();
          fileBlob = file;
          fileName = handle.name || file.name;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return null;
          const picked = await pickTripFileViaInput();
          fileBlob = picked.blob;
          fileName = picked.fileName;
        }
      } else {
        const picked = await pickTripFileViaInput();
        fileBlob = picked.blob;
        fileName = picked.fileName;
      }

      if (!fileBlob || fileBlob.size === 0) {
        throw new Error(
          `Leere Datei${fileName ? ` (${fileName})` : ""}. Bitte «….sniffertrek.zip» wählen (nicht die .json).`,
        );
      }

      const trip = await parseTripFileBlob(fileBlob);
      markTripFileJustOpened(trip.id);
      stashPendingFileImport(trip);
      if (handle) {
        // Handle merken für späteres Speichern – kein requestPermission / createWritable
        // (sonst Chrome: «Änderungen speichern?» schon beim Öffnen).
        this.handle = handle;
        this.tripId = trip.id;
        this.fileName = fileName;
        setTripFileLinkMeta(trip.id, { fileName, linkedAt: new Date().toISOString() });
        try {
          await idbPutHandle(trip.id, handle, fileName);
        } catch (linkErr) {
          console.warn("[TripLocalFileSession] link after open failed", linkErr);
        }
      } else if (fileName) {
        setTripFileLinkMeta(trip.id, { fileName, linkedAt: new Date().toISOString() });
      }
      return trip;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return null;
      throw err;
    }
  }

  /**
   * Auto-Write: nur reicheren Stand merken. Kein erzwungenes Überschreiben.
   * Explizites Speichern nutzt flushWrite (ebenfalls nur wenn nicht ärmer).
   */
  scheduleWrite(trip: Trip): void {
    if (!this.handle || trip.id !== this.tripId) return;
    this.setPendingWriteTrip(trip);
    void this.enqueueDiskWrite().catch((err) => {
      console.warn("[TripLocalFileSession] auto-write failed", err);
    });
  }

  async flushWrite(trip: Trip): Promise<TripFileLinkState> {
    // Handle ggf. aus IDB wiederherstellen – aber danach unbedingt schreiben
    if (!this.handle || trip.id !== this.tripId) {
      const restored = await this.resolveLinkState(trip.id);
      if (restored.status !== "linked" || !this.handle) {
        return restored;
      }
    }
    // WICHTIG: nie einen ärmeren Snapshot (weniger Stopps) erzwingen –
    // sonst überschreibt Autosave/Stale-Closure eine laufende Speicherung.
    const accepted = this.setPendingWriteTrip(trip);
    try {
      await this.enqueueDiskWrite();
      if (!this.handle) {
        return { status: "needs_reconnect", fileName: this.fileName };
      }
      if (this.pendingWriteTrip) {
        await this.enqueueDiskWrite();
      }
      // Auch wenn dieser Snapshot abgelehnt wurde: Queue hat reicheren Stand geschrieben
      if (!accepted && !this.writingTrip && !this.pendingWriteTrip) {
        return { status: "linked", fileName: this.fileName };
      }
      return { status: "linked", fileName: this.fileName };
    } catch (err) {
      console.warn("[TripLocalFileSession] flush failed", err);
      if (String(err).includes("permission_denied")) {
        return { status: "needs_reconnect", fileName: this.fileName };
      }
      return { status: "write_failed", fileName: this.fileName, message: String(err) };
    }
  }

  async unlink(tripId: string): Promise<void> {
    if (this.tripId === tripId) {
      this.handle = null;
      this.fileName = "";
      this.pendingWriteTrip = null;
    }
    clearTripFileLinkMeta(tripId);
    await idbDeleteHandle(tripId);
  }
}

export const tripLocalFileSession = new TripLocalFileSession();
