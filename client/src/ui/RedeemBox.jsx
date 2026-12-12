import { useState } from "react";
import { navigate } from "../router.jsx";
import QrScanner, { claimCode } from "./QrScanner.jsx";

/** Verificarea unui premiu: scanner sau cod scris de mână (portalul partenerilor și consola adminului). */
export default function RedeemBox() {
  const [typed, setTyped] = useState("");
  const [scanning, setScanning] = useState(false);
  const code = claimCode(typed);
  return (
    <section className="card stack">
      <div className="row spread wrap">
        <div>
          <h2 className="section-title">🎁 Hand out a reward</h2>
          <p className="muted small">Scan the fan's QR code, or type the code under it.</p>
        </div>
        <button className="btn primary" onClick={() => setScanning(true)}>📷 Scan QR</button>
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (code) navigate(`/claim/${code}`); }}>
        <input className="input grow" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="A1B2-C3D4-E5F6" aria-label="Reward code" maxLength={20} autoComplete="off" />
        <button className="btn" disabled={!code}>Check</button>
      </form>
      {scanning && <QrScanner onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); navigate(`/claim/${c}`); }} />}
    </section>
  );
}
