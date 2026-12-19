import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// base './' + 해시 라우팅 → GitHub Pages / Vercel / Netlify 어디에 올려도 경로 그대로 동작
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: ["favicon.svg", "icons/apple-touch-icon.png"],
      manifest: {
        name: "김가네 대동여지도",
        short_name: "대동여지도",
        description: "우리 둘이 다녀온 곳을 지도에 칠하는 여행 일지",
        lang: "ko",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "portrait",
        background_color: "#f4ede0",
        theme_color: "#f4ede0",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // 앱 화면 + 한국 전체 경계(약 2.8MB)는 미리 받아 둠 → 오프라인에서도 지도·기록이 열림
        // 글꼴은 글자 묶음별로 쪼개져 있어서 쓰는 것만 받아 두기(아래 runtimeCaching)
        globPatterns: ["**/*.{js,css,html,svg,png}", "geo/**/*.json"],
        globIgnores: ["**/heic2any*"], // HEIC 변환기는 필요할 때만
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith(".woff2"),
            handler: "CacheFirst",
            options: { cacheName: "fonts", expiration: { maxEntries: 250 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("heic2any"),
            handler: "CacheFirst",
            options: { cacheName: "heic", expiration: { maxEntries: 4 } },
          },
          {
            urlPattern: ({ url }) => url.hostname === "tiles.openfreemap.org",
            handler: "CacheFirst",
            options: { cacheName: "map-tiles", expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.hostname === "i.ytimg.com",
            handler: "CacheFirst",
            options: { cacheName: "yt-thumbs", expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  worker: { format: "es" },
  server: { host: true },
});
