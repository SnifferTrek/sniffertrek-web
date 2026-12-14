"use client";

import { useEffect } from "react";
import { saveTrip, setActiveTripId } from "@/lib/tripStorage";
import {
  markTripFileJustOpened,
  markTripSavedToFile,
  stashPendingFileImport,
  tripLocalFileSession,
} from "@/lib/tripLocalFileAccess";
import { parseTripFileBlob } from "@/lib/tripLocalFileDocument";

type LaunchParamsLike = {
  files?: FileSystemFileHandle[];
};

type LaunchQueueLike = {
  setConsumer: (cb: (params: LaunchParamsLike) => void | Promise<void>) => void;
};

function looksLikeTripFileName(name: string): boolean {
  const n = name.toLowerCase();
  return (
    n.endsWith(".sniffertrek.zip") ||
    n.endsWith(".sniffertrek") ||
    n.endsWith(".sniffertrek.json") ||
    n.endsWith(".zip") ||
    n.endsWith(".json")
  );
}

async function openTripFromBlob(
  blob: Blob,
  fileName: string,
  handle?: FileSystemFileHandle | null,
): Promise<void> {
  const trip = await parseTripFileBlob(blob);
  if (handle) {
    await tripLocalFileSession.adoptFileHandle(trip.id, handle, fileName || handle.name);
  } else if (fileName) {
    markTripSavedToFile(trip.id, fileName);
  }
  markTripFileJustOpened(trip.id);
  stashPendingFileImport(trip);
  saveTrip(trip);
  setActiveTripId(trip.id);
  window.location.assign("/planer");
}

function alertOpenFailed(err: unknown): void {
  console.error("[FileLaunchHandler] open failed", err);
  const detail = err instanceof Error && err.message ? `\n\n(${err.message})` : "";
  window.alert(
    `Die Datei konnte nicht als SnifferTrek-Reise geladen werden.${detail}\n\nBitte «….sniffertrek.zip» verwenden.`,
  );
}

/**
 * 1) Doppelklick / «Öffnen mit» installierte PWA → launchQueue
 * 2) Drag & Drop einer .sniffertrek.zip auf die Seite
 */
export default function FileLaunchHandler() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => {
        /* optional */
      });
    }

    const launchQueue = (window as Window & { launchQueue?: LaunchQueueLike }).launchQueue;
    if (launchQueue?.setConsumer) {
      launchQueue.setConsumer(async (launchParams) => {
        const handles = launchParams.files || [];
        if (!handles.length) return;
        const handle = handles[0];
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          if ((handle as any).kind && (handle as any).kind !== "file") return;
          const file = await handle.getFile();
          await openTripFromBlob(file, handle.name || file.name, handle);
        } catch (err) {
          alertOpenFailed(err);
        }
      });
    }

    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    };

    const onDrop = (e: DragEvent) => {
      const file = e.dataTransfer?.files?.[0];
      if (!file || !looksLikeTripFileName(file.name)) return;
      e.preventDefault();
      e.stopPropagation();
      void openTripFromBlob(file, file.name, null).catch(alertOpenFailed);
    };

    document.addEventListener("dragover", onDragOver);
    document.addEventListener("drop", onDrop);
    return () => {
      document.removeEventListener("dragover", onDragOver);
      document.removeEventListener("drop", onDrop);
    };
  }, []);

  return null;
}
