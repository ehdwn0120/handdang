// 사진 준비: HEIC → JPEG, 긴 변 1600px로 줄여 WebP(안 되는 폰은 JPEG)로, 썸네일 480px, EXIF(촬영 시각·위치) 읽기
import heicUrl from "heic2any/dist/heic2any.min.js?url";
import exifr from "exifr";

export type Prepared = {
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
  bytes: number;
  takenAt: number | null;
  lat: number | null;
  lng: number | null;
};

const FULL = 1600;
const THUMB = 480;

const isHeic = (f: File) => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name);

type Heic = typeof import("heic2any").default;
/** import()로 부르면 배포할 때마다 파일 이름이 바뀌어, 새 버전이 올라온 뒤 옛 화면에서 못 부름 → 이름이 그대로인 별도 파일로 */
const loadHeic = () => new Promise<Heic>((res, rej) => {
  const w = window as unknown as { heic2any?: Heic };
  if (w.heic2any) return res(w.heic2any);
  const s = document.createElement("script");
  s.src = heicUrl;
  s.onload = () => (w.heic2any ? res(w.heic2any) : rej(new Error("heic2any")));
  s.onerror = () => rej(new Error("heic2any"));
  document.head.appendChild(s);
});

export async function openPhoto(file: File): Promise<ImageBitmap> {
  const bmp = isHeic(file) ? null : await createImageBitmap(file).catch(() => null);
  if (bmp) return bmp;
  // 안드로이드 크롬 등은 HEIC를 못 읽음 → 변환 라이브러리를 그때만 불러옴
  const out = await (await loadHeic())({ blob: file, toType: "image/jpeg", quality: 0.92 });
  return createImageBitmap(Array.isArray(out) ? out[0] : out);
}

export async function preparePhoto(file: File): Promise<Prepared> {
  const meta = await exifr
    .parse(file, { pick: ["DateTimeOriginal", "CreateDate", "latitude", "longitude", "GPSLatitude", "GPSLongitude"], gps: true })
    .catch(() => null);
  const bmp = await openPhoto(file);
  const full = await resize(bmp, FULL, 0.82);
  const thumb = await resize(bmp, THUMB, 0.72);
  const width = Math.round(bmp.width * Math.min(1, FULL / Math.max(bmp.width, bmp.height)));
  const height = Math.round(bmp.height * Math.min(1, FULL / Math.max(bmp.width, bmp.height)));
  bmp.close();
  const d: Date | undefined = meta?.DateTimeOriginal ?? meta?.CreateDate;
  const lat = typeof meta?.latitude === "number" ? meta.latitude : null;
  const lng = typeof meta?.longitude === "number" ? meta.longitude : null;
  return {
    full, thumb, width, height, bytes: full.size,
    takenAt: d instanceof Date && !isNaN(+d) ? +d : null,
    lat: lat && lng ? lat : null,
    lng: lat && lng ? lng : null,
  };
}

async function resize(bmp: ImageBitmap, max: number, quality: number): Promise<Blob> {
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, w, h);
  const enc = (type: string) => new Promise<Blob | null>((res) => c.toBlob(res, type, quality));
  // WebP를 못 만드는 브라우저는 PNG로 돌려줌 → 그때는 JPEG
  const b = (await enc("image/webp").then((x) => (x?.type === "image/webp" ? x : null))) ?? (await enc("image/jpeg"));
  if (!b) throw new Error("사진을 줄이지 못했어요");
  return b;
}

/** 촬영 시각 → YYYY-MM-DD (기기 시간대) */
export function dayOf(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
