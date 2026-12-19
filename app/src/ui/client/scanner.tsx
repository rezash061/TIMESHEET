"use client";

import { useEffect, useRef, useState } from "react";

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** Camera QR reader: BarcodeDetector where available, jsQR fallback. Only starts on user action. */
export function QrScanner({ onResult, onClose }: { onResult: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | undefined;
    let stop = false;
    let raf = 0;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("دوربین در این مرورگر در دسترس نیست");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector })
          .BarcodeDetector;
        const det = BD ? new BD({ formats: ["qr_code"] }) : null;
        const jsqr = det ? null : (await import("jsqr")).default;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        const tick = async () => {
          if (stop) return;
          if (v.readyState >= 2) {
            if (det) {
              const r = await det.detect(v).catch(() => []);
              if (r[0]) return onResult(r[0].rawValue);
            } else if (jsqr) {
              canvas.width = v.videoWidth;
              canvas.height = v.videoHeight;
              ctx.drawImage(v, 0, 0);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const r = jsqr(img.data, img.width, img.height);
              if (r) return onResult(r.data);
            }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch (e) {
        const n = (e as Error).name;
        setErr(
          n === "NotAllowedError"
            ? "اجازهٔ دوربین داده نشد. از تنظیمات مرورگر اجازه دهید یا نشانی QR را دستی وارد کنید."
            : (e as Error).message,
        );
      }
    })();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onResult]);
  return (
    <div className="stack-s">
      {err ? (
        <p className="banner err">{err}</p>
      ) : (
        <video
          ref={video}
          muted
          playsInline
          style={{ width: "100%", borderRadius: 12, background: "#000" }}
          aria-label="تصویر دوربین"
        />
      )}
      <button className="btn outline" onClick={onClose}>
        بستن دوربین
      </button>
    </div>
  );
}
