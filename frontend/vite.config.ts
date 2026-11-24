import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { criticalPreloadsPlugin } from "./vite-plugins/criticalPreloads.ts";

export default defineConfig({
  // El plugin añade las precargas del héroe y de las dos tipografías críticas al HTML final.
  plugins: [react(), criticalPreloadsPlugin()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
        xfwd: true,
      },
      "/media/uploads": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
      "/robots.txt": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
      "/sitemap.xml": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
        xfwd: true,
      },
      "/media/uploads": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
      "/robots.txt": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
      "/sitemap.xml": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Solo React y el enrutador se agrupan en un paquete propio de proveedor: los usa
        // toda la aplicación desde el primer pintado, así que la caché del navegador los
        // reutiliza en cada visita mientras el código comercial cambia de versión.
        //
        // Los iconos (lucide-react) NO se fuerzan a un paquete común: al agruparlos, la
        // portada descargaba también los iconos de las pantallas privadas de administración
        // que aún no se han visitado. Dejándolos con su consumidor, el arranque baja de
        // 23,4 kB a ~1,2 kB de soporte de iconos y cada pantalla paga solo los suyos (medido:
        // 382.275 B → 372.579 B sin comprimir y 117.164 B → 113.948 B comprimidos).
        manualChunks(id) {
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) {
            return "vendor-react";
          }
          return undefined;
        },
      },
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    // Con 80 archivos en paralelo, 5 s por prueba es demasiado justo para páginas completas.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
