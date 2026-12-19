import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base './' + 해시 라우팅 → GitHub Pages / Vercel / Netlify 어디에 올려도 경로 그대로 동작
export default defineConfig({
  base: "./",
  plugins: [react()],
  worker: { format: "es" },
  server: { host: true },
});
