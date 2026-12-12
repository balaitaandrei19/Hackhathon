import { createRoot } from "react-dom/client";
import "leaflet/dist/leaflet.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/console.css";
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(<App />);
