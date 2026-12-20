// 국기 준비: flag-icons(MIT) SVG → 작은 PNG(96×72) + 나라별 대표색(colors.json)
// 실행: npm run build:flags   (결과는 public/flags/ 에 커밋)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const SRC = path.resolve("node_modules/flag-icons/flags/4x3");
const OUT = path.resolve("public/flags");
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 96, height: 72 } });
  const colors = {};
  const files = fs.readdirSync(SRC).filter((f) => /^[a-z]{2}\.svg$/.test(f));
  for (const f of files) {
    const code = f.slice(0, 2).toUpperCase();
    const svg = fs.readFileSync(path.join(SRC, f), "utf8");
    await p.setContent(`<html><body style="margin:0"><img id="i" width="96" height="72" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"></body></html>`);
    await p.waitForFunction(() => document.getElementById("i").complete);
    const png = await p.screenshot({ type: "png", omitBackground: true });
    fs.writeFileSync(path.join(OUT, `${code}.png`), png);
    // 대표색: 채도 있는 색 중 가장 넓은 것 (흰색·검정은 뒤로)
    colors[code] = await p.evaluate(() => {
      const img = document.getElementById("i");
      const c = document.createElement("canvas"); c.width = 96; c.height = 72;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0, 96, 72);
      const d = x.getImageData(0, 0, 96, 72).data;
      const count = new Map();
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 200) continue;
        const r = d[i] >> 4, g = d[i + 1] >> 4, bl = d[i + 2] >> 4;
        const k = (r << 8) | (g << 4) | bl;
        count.set(k, (count.get(k) || 0) + 1);
      }
      let best = null, bestScore = -1;
      for (const [k, n] of count) {
        const r = ((k >> 8) & 15) * 17, g = ((k >> 4) & 15) * 17, bl = (k & 15) * 17;
        const max = Math.max(r, g, bl), min = Math.min(r, g, bl);
        const sat = max ? (max - min) / max : 0;
        const light = (max + min) / 2;
        const score = n * (sat > 0.35 && light > 40 && light < 225 ? 1 : 0.05);
        if (score > bestScore) { bestScore = score; best = [r, g, bl]; }
      }
      return "#" + best.map((v) => v.toString(16).padStart(2, "0")).join("");
    });
  }
  fs.writeFileSync(path.join(OUT, "colors.json"), JSON.stringify(colors));
  await b.close();
  console.log(`flags: ${files.length}`, "JP", colors.JP, "KR", colors.KR, "US", colors.US, "FR", colors.FR, "DE", colors.DE, "TH", colors.TH, "VN", colors.VN, "TW", colors.TW);
})();
