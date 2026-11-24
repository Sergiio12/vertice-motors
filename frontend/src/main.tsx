import React from "react";
import ReactDOM from "react-dom/client";

// Tipografías del tema por defecto (Sora / Manrope / IBM Plex Mono), solo el subconjunto
// latino: es el único que necesita el castellano y ahorra el resto de alfabetos.
// Las familias alternativas del centro de configuración se cargan bajo demanda
// (ver `utils/optionalFonts.ts`) y no pesan en el arranque.
import "@fontsource/sora/latin-400.css";
import "@fontsource/sora/latin-600.css";
import "@fontsource/sora/latin-700.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-600.css";

import "./styles/tokens.css";
import "./styles/global.css";
import App from "./App";
import { warmCryptoChannel } from "./api/client";
import { prefetchLikelyRoutes } from "./utils/routePrefetch";

// Negociación del canal cifrado en paralelo al primer render (ahorra la espera encadenada
// entre el arranque de la aplicación y la primera consulta de datos).
warmCryptoChannel();
// Con el navegador libre, adelanta las dos pantallas más probables desde la portada.
prefetchLikelyRoutes();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
