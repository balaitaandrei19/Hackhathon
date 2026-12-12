import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `npm run dev` (în client/) pornește interfața pe http://localhost:5173 cu reîncărcare instantă.
// Cererile către server (/api, /uploads) sunt trimise mai departe la serverul Express de pe 3001,
// deci serverul trebuie să ruleze în paralel (`npm run dev` din rădăcină).
const SERVER = process.env.QUESTMAP_SERVER || "http://localhost:3001";

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // accesibil și de pe telefon, în aceeași rețea
    // changeOrigin: false păstrează adresa :5173 în antetul Host, ca protecția CSRF
    // a serverului (Origin trebuie să fie același site) să accepte cererile.
    proxy: {
      "/api": { target: SERVER, changeOrigin: false },
      "^/s/\\d+": { target: SERVER, changeOrigin: false },
      "/uploads": { target: SERVER, changeOrigin: false },
    },
  },
  worker: { format: "es" }, // worker-ul hărții 3D (MapLibre) e un modul
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
