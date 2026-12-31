"use client";

import { useEffect, useRef } from "react";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> };

/** Reads one frame at a time: with the browser's own reader where there is one, else with jsQR (iPhones, Firefox). */
async function reader(): Promise<(v: HTMLVideoElement) => Promise<string[]>> {
  const Native = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Native && (await Native.getSupportedFormats().catch(() => [] as string[])).includes("qr_code")) {
    const d = new Native({ formats: ["qr_code"] });
    return async (v) => (await d.detect(v)).map((x) => x.rawValue);
  }
  const jsQR = (await import("jsqr")).default;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (v) => {
    const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
    canvas.width = Math.round(v.videoWidth * k); canvas.height = Math.round(v.videoHeight * k);
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    return hit ? [hit.data] : [];
  };
}

/** The camera, looking for a QR code. `onText` returns true when the text was what it wanted; then it stops. */
export function QrCamera({ onText, onFail, label }: { onText: (text: string) => boolean; onFail: () => void; label: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let live = true, stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout>;
    const stop = () => { live = false; clearTimeout(timer); stream?.getTracks().forEach((x) => x.stop()); };
    void (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
        if (!live) { s.getTracks().forEach((x) => x.stop()); return; }
        stream = s;
        const v = video.current!;
        v.srcObject = s;
        await v.play();
        const read = await reader();
        const look = async () => {
          if (!live) return;
          const texts = v.videoWidth ? await read(v).catch(() => []) : [];
          if (live && texts.some(onText)) { stop(); return; }
          if (live) timer = setTimeout(look, 150);
        };
        await look();
      } catch { if (live) { stop(); onFail(); } }
    })();
    return stop;
  }, [onText, onFail]);
  return <video ref={video} muted playsInline aria-label={label} className="aspect-square w-full rounded-2xl bg-ink object-cover" data-testid="till-camera" />;
}
