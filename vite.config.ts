import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { execSync } from "node:child_process";

// 문의·설정 화면에 보이는 버전: 날짜-커밋
const version = (() => { try { return execSync("git log -1 --format=%cd-%h --date=format:%Y.%m.%d").toString().trim(); } catch { return "개발"; } })();

// base './' + 해시 라우팅 → GitHub Pages / Vercel / Netlify 어디에 올려도 경로 그대로 동작
export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: ["favicon.png", "icons/apple-touch-icon.png"],
      manifest: {
        name: "한땅한땅",
        short_name: "한땅한땅",
        description: "안 가 본 곳을 골라 코스까지 짜 주는 가족 여행 지도",
        lang: "ko",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "portrait",
        background_color: "#cfe8f8",
        theme_color: "#fbfdfd",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // 앱 화면 + 한국 전체 경계(약 2.8MB)는 미리 받아 둠 → 오프라인에서도 지도·기록이 열림
        // 글꼴은 글자 묶음별로 쪼개져 있어서 쓰는 것만 받아 두기(아래 runtimeCaching)
        globPatterns: ["**/*.{js,css,html,svg,png,webp}", "geo/**/*.json"],
        // HEIC 변환기, 시·도 안쪽 입체 그림(룰렛용), 해외 광역 경계·도시 목록은 쓸 때 받아서 보관 (아래 runtimeCaching)
        // 옛 이름의 고양이 그림은 새 그림의 사본. 아직 새로 고치지 않은 옛 화면이 부를 때만 받음 (지우면 그 화면에 엑스박스가 나옴)
        // 설치 화면은 인터넷이 있어야 쓰는 것이라 저장하지 않고 늘 새로 받음
        globIgnores: ["geo/jp/**", "install.html", "delete.html", "art/pair.webp", "art/pose/{swim,spa,snow,eat,crown,book,mug,jump,lost,flat,flip,run,bags}.webp", "**/heic2any*", "geo/world/a1/**", "geo/world/cities.json", "geo/clay/[0-9][0-9]{.json,.webp,-id.png}", "flags/**", "guide/**"],
        importScripts: ["push-sw.js"], // 팀원 알림
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/\.(pdf|apk)$/, /(install|delete)\.html$/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith(".woff2"),
            handler: "CacheFirst",
            options: { cacheName: "hd-fonts", expiration: { maxEntries: 250 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("/geo/world/"),
            handler: "StaleWhileRevalidate",
            options: { cacheName: "hd-geo-world", expiration: { maxEntries: 300 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("/geo/jp/"), // 현마다 몇 MB라 한 번만 받음. 자료를 새로 만들면 폴더 번호를 올림
            handler: "CacheFirst",
            options: { cacheName: "hd-jp", expiration: { maxEntries: 60 }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("/geo/clay/"),
            handler: "StaleWhileRevalidate",
            options: { cacheName: "hd-clay", expiration: { maxEntries: 60 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("/flags/"),
            handler: "StaleWhileRevalidate",
            options: { cacheName: "hd-flags", expiration: { maxEntries: 300 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("heic2any"),
            handler: "CacheFirst",
            options: { cacheName: "hd-heic", expiration: { maxEntries: 4 } },
          },
          {
            urlPattern: ({ url }) => url.hostname === "tiles.openfreemap.org",
            handler: "CacheFirst",
            options: { cacheName: "hd-map-tiles", expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.hostname === "i.ytimg.com",
            handler: "CacheFirst",
            options: { cacheName: "hd-yt-thumbs", expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  worker: { format: "es" },
  server: { host: true },
});
