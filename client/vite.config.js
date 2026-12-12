import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `npm run dev` (în client/) pornește interfața pe http://localhost:5173 cu reîncărcare instantă.
// Cererile către server (/api, /uploads, /admin) sunt trimise mai departe la serverul Express de pe 3001,
// deci serverul trebuie să ruleze în paralel (`npm run dev` din rădăcină).
const SERVER = process.env.QUESTMAP_SERVER || "http://localhost:3001";

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // accesibil și de pe telefon, în aceeași rețea
    proxy: {
      "/api": SERVER,
      "/uploads": SERVER,
      "/admin": SERVER,
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
