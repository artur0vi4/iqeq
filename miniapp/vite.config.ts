import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// Mini App работает на Preact через compat-алиасы: один компактный бандл (~30 КБ).
// VITE_BASE — базовый путь (для GitHub Pages: /iqeq/app/).
// VITE_API_BASE — адрес API (для Supabase Edge Function; пусто = тот же домен, локальный FastAPI).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "VITE_");
  return {
    base: env.VITE_BASE || "/",
    plugins: [react()],
    resolve: {
      alias: [
        { find: /^react\/jsx-runtime$/, replacement: "preact/jsx-runtime" },
        { find: /^react\/jsx-dev-runtime$/, replacement: "preact/jsx-dev-runtime" },
        { find: /^react-dom\/client$/, replacement: "preact/compat/client" },
        { find: /^react-dom$/, replacement: "preact/compat" },
        { find: /^react$/, replacement: "preact/compat" },
      ],
    },
    server: {
      port: 5173,
      proxy: {
        "/api": "http://127.0.0.1:8000",
      },
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      target: "es2020",
    },
  };
});
