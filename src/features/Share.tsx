// 자랑하기 이미지 창: 만들고, 카톡으로 보내거나 사진으로 저장. 결산 · 우리 땅 지도 · 완전 정복 증명서가 같이 씀
import { useModal } from "../ui/Pane";
import { useEffect, useState } from "react";
import { back, usePop } from "../lib/router";
import { toast } from "../lib/Dialog";
import { saveFile } from "../lib/native";
import { X } from "../ui/bits";
import "./extras.css";

export function useShare() {
  const [img, setImg] = useState<{ url: string; file: File; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const pop = usePop("share");
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url); }, [img]);
  const make = async (draw: () => Promise<Blob>, file: string, label: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await draw();
      setImg({ url: URL.createObjectURL(blob), file: new File([blob], `${file}.png`, { type: "image/png" }), label });
      pop.open();
    } catch (e) { console.warn("share", e); toast("이미지를 만들지 못했어요. 잠시 뒤 다시 해 주세요"); } finally { setBusy(false); }
  };
  return { make, busy, sheet: pop.on && img && <ShareSheet img={img} onClose={back} /> };
}

function ShareSheet({ img, onClose }: { img: { url: string; file: File; label: string }; onClose: () => void }) {
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [img.file] });
  const save = () => saveFile(img.file, img.file.name).then((ok) => { if (ok) toast("사진첩에 저장했어요"); }).catch(() => toast("저장하지 못했어요. 잠시 뒤 다시 해 주세요"));
  const box = useModal<HTMLDivElement>(onClose);
  return (
    <div ref={box} className="recap-share" role="dialog" aria-modal="true" aria-label={img.label}>
      <button className="icon-btn recap-close" onClick={onClose} aria-label="닫기"><X /></button>
      <img src={img.url} alt={img.label} />
      <div className="recap-share-btns">
        {canShare && <button className="btn btn-primary" onClick={() => navigator.share({ files: [img.file] }).catch(() => {})}>공유하기</button>}
        <button className="btn" onClick={save}>사진으로 저장</button>
      </div>
    </div>
  );
}

// ───────── 그리기 도구 (1080×1350, 인스타·카톡 세로 비율) ─────────
export const W = 1080, H = 1350, P = 72;
export const F = (w: number, px: number) => `${w} ${px}px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
export const J = (px: number) => `400 ${px}px Jua, Pretendard, sans-serif`;
export function rr(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number) {
  x.beginPath();
  x.roundRect(l, t, w, h, r);
}
export function paper(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  return [cv, cv.getContext("2d")!];
}
export const toPng = (cv: HTMLCanvasElement) => new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("이미지를 만들지 못했어요"))), "image/png"));
