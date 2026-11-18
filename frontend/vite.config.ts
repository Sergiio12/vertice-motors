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
        manualChunks(id) {
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) {
            return "vendor-react";
          }
          if (id.includes("node_modules/lucide-react")) {
            return "vendor-icons";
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
