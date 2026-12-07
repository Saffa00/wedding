import * as ZXing from "html5-qrcode/third_party/zxing-js.umd";

/**
 * Real-time QR code decoder for live <video> streams.
 * Uses hardware-accelerated BarcodeDetector when supported (Android Chrome),
 * and falls back seamlessly to ZXing on an offscreen canvas (iOS Safari & others).
 */
export async function createQrFrameDecoder() {
  let barcodeDetector = null;

  if (typeof window !== "undefined" && typeof window.BarcodeDetector === "function") {
    try {
      const supported = typeof window.BarcodeDetector.getSupportedFormats === "function"
        ? await window.BarcodeDetector.getSupportedFormats()
        : ["qr_code"];
      if (Array.isArray(supported) && supported.includes("qr_code")) {
        barcodeDetector = new window.BarcodeDetector({ formats: ["qr_code"] });
      }
    } catch {
      barcodeDetector = null;
    }
  }

  const reader = new ZXing.QRCodeReader();
  const hints = new Map();
  hints.set(ZXing.DecodeHintType.TRY_HARDER, true);

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let tick = 0;

  const decodeCanvas = (tryInverted) => {
    const baseSource = new ZXing.HTMLCanvasElementLuminanceSource(canvas);
    const source = tryInverted ? new ZXing.InvertedLuminanceSource(baseSource) : baseSource;
    const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source));
    const result = reader.decode(bitmap, hints);
    return result?.getText?.() || result?.text || null;
  };

  return {
    engine: barcodeDetector ? "BarcodeDetector+ZXing" : "ZXing",

    async decodeFrame(video) {
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        return null;
      }

      tick += 1;

      // Primary path on modern Android Chrome: native BarcodeDetector directly on video
      if (barcodeDetector) {
        try {
          const detected = await barcodeDetector.detect(video);
          for (const item of detected) {
            if (item?.rawValue) return item.rawValue;
          }
          // Every 5th tick also run ZXing as a backup in case of glare/angle
          if (tick % 5 !== 0) return null;
        } catch {
          // Disable broken native detector and fall through to ZXing
          barcodeDetector = null;
        }
      }

      if (!ctx) return null;

      const vw = video.videoWidth;
      const vh = video.videoHeight;

      // Alternate between center-cropped viewfinder square (even ticks) and full scaled frame (odd ticks)
      if (tick % 2 === 0) {
        const cropSize = Math.round(Math.min(vw, vh) * 0.72);
        const sx = Math.max(0, Math.round((vw - cropSize) / 2));
        const sy = Math.max(0, Math.round((vh - cropSize) / 2));
        const targetSize = Math.min(cropSize, 520);
        if (canvas.width !== targetSize || canvas.height !== targetSize) {
          canvas.width = targetSize;
          canvas.height = targetSize;
        }
        ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, targetSize, targetSize);
      } else {
        const maxSide = 640;
        const scale = Math.min(1, maxSide / Math.max(vw, vh));
        const tw = Math.max(1, Math.round(vw * scale));
        const th = Math.max(1, Math.round(vh * scale));
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
        ctx.drawImage(video, 0, 0, vw, vh, 0, 0, tw, th);
      }

      try {
        const text = decodeCanvas(false);
        if (text) return text;
      } catch {
        // Expected when no QR code is present in the frame
      }

      // Periodically try inverted luminance for dark-mode phone screens
      if (tick % 4 === 3) {
        try {
          const invertedText = decodeCanvas(true);
          if (invertedText) return invertedText;
        } catch {
          // Not found
        }
      }

      return null;
    },
  };
}
