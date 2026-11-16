import React from "react";
import ReactDOM from "react-dom/client";

import "@fontsource/sora/400.css";
import "@fontsource/sora/600.css";
import "@fontsource/sora/700.css";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/700.css";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";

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
