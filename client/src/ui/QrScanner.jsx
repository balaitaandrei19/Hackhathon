import { useEffect, useRef, useState } from "react";
import { ErrorText } from "./bits.jsx";
import Sheet from "./Sheet.jsx";

/** Codul premiului din textul unui QR (adresa /claim/… sau doar codul); null dacă e alt QR. */
export function claimCode(text) {
  const raw = text.match(/\/claim\/([0-9a-f]{12})\/?$/i)?.[1] ?? text.replace(/[\s-]/g, "");
  return /^[0-9a-f]{12}$/i.test(raw) ? raw.toUpperCase() : null;
}

/** Caută un QR într-un cadru video sau într-o poză, micșorate la cel mult `max` pixeli. */
function decode(jsQR, canvas, source, width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data || null;
}

const NOT_OURS = "That isn't a QuestMap reward code.";

/**
 * Scanner pentru QR-ul premiilor. Camera live merge doar pe https (sau localhost);
 * altfel se poate fotografia QR-ul cu butonul de dedesubt.
 */
export default function QrScanner({ onCode, onClose }) {
  const video = useRef(null);
  const fileInput = useRef(null);
  const found = useRef(onCode);
  found.current = onCode;
  const [live, setLive] = useState(false);
  const [noCamera, setNoCamera] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true, stream, timer;
    (async () => {
      try {
        const [{ default: jsQR }, media] = await Promise.all([
          import("jsqr"),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }),
        ]);
        stream = media;
        if (!alive) return stop();
        video.current.srcObject = stream;
        await video.current.play();
        if (!alive) return;
        setLive(true);
        const canvas = document.createElement("canvas");
        const scan = () => {
          const v = video.current;
          const text = v?.videoWidth ? decode(jsQR, canvas, v, v.videoWidth, v.videoHeight, 640) : null;
          const code = text && claimCode(text);
          if (code) return found.current(code);
          if (text) setError(NOT_OURS);
          timer = setTimeout(scan, 150);
        };
        scan();
      } catch {
        if (alive) setNoCamera(true); // fără https, fără cameră sau permisiune refuzată
      }
    })();
    function stop() { stream?.getTracks().forEach((t) => t.stop()); }
    return () => { alive = false; clearTimeout(timer); stop(); };
  }, []);

  async function fromPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    const url = URL.createObjectURL(file);
    try {
      const { default: jsQR } = await import("jsqr");
      const img = new Image();
      img.src = url;
      await img.decode();
      const text = decode(jsQR, document.createElement("canvas"), img, img.naturalWidth, img.naturalHeight, 1200);
      const code = text && claimCode(text);
      if (code) onCode(code);
      else setError(text ? NOT_OURS : "No QR code found. Get closer and keep the whole code in the photo.");
    } catch {
      setError("That photo couldn't be read. Try again.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return (
    <Sheet onClose={onClose} label="Scan a reward QR">
      <h2>Scan a reward QR</h2>
      {noCamera ? (
        <div className="notice warn small">The live camera isn't available here. It needs permission and an https address. Take a photo of the QR code instead.</div>
      ) : (
        <div className="scanner">
          <video ref={video} playsInline muted />
          <i className="scanner-frame" />
          {!live && <span className="muted small">Starting the camera…</span>}
        </div>
      )}
      <input ref={fileInput} type="file" accept="image/*" capture="environment" hidden onChange={fromPhoto} />
      <button type="button" className={`btn block ${noCamera ? "primary" : ""}`} onClick={() => fileInput.current.click()}>📷 Take a photo of the QR</button>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}
