// 팀 사진: 앱에 있는 그림을 고르거나, 내 사진을 밀고 키워서 맞춤. 팀 모두에게 같은 사진
import { useEffect, useRef, useState } from "react";
import { famNow } from "../data/scope";
import { catSrc, PICS } from "../lib/cats";
import { toast } from "../lib/Dialog";
import { openPhoto } from "../lib/photo";
import { setTeamPic, useTeams } from "../sync/sync";
import { Pane } from "../ui/Pane";

const mine = (pic?: string) => !!pic?.startsWith("data:image/");

/** 안 골랐거나 모르는 그림이면 fallback */
export function TeamFace({ pic, fallback = "pose/pair", size }: { pic?: string; fallback?: string; size: number }) {
  return <img className={mine(pic) ? "own" : undefined} src={mine(pic) ? pic : catSrc(pic && PICS.includes(pic) ? pic : fallback)} alt="" width={size} height={size} />;
}

export function TeamPicPane() {
  const pic = useTeams((s) => s.teams.find((t) => t.id === famNow())?.pic);
  const [bmp, setBmp] = useState<ImageBitmap | null>(null), [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const save = async (p: string) => {
    setBusy(true);
    try { await setTeamPic(p); setBmp(null); bmp?.close(); toast("팀 사진을 바꿨어요"); } catch (x) { toast((x as Error).message); }
    setBusy(false);
  };
  const open = async (f: File) => {
    setBusy(true);
    try { setBmp(await openPhoto(f)); } catch { toast("이 사진은 열 수 없어요. 다른 사진을 골라 주세요"); }
    setBusy(false);
  };
  if (bmp) return <Pane title="사진 맞추기"><Fit bmp={bmp} busy={busy} onSave={save} /></Pane>;
  return (
    <Pane title="팀 사진">
      <div className="pic-now"><TeamFace pic={pic} size={96} /></div>
      <button className="btn btn-primary pic-btn" disabled={busy} onClick={() => file.current?.click()}>{busy ? "잠시만요…" : mine(pic) ? "다른 사진으로 바꾸기" : "내 사진에서 고르기"}</button>
      <input ref={file} type="file" accept="image/*,.heic,.heif" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void open(f); }} />
      <div className="cat-pick" role="group" aria-label="그림">
        {PICS.map((id, i) => <button key={id} disabled={busy} aria-pressed={!mine(pic) && id === (pic || PICS[0])} aria-label={`그림 ${i + 1}`} onClick={() => void save(id)}><img src={catSrc(id)} alt="" /></button>)}
      </div>
      <p className="muted set-note">고르면 우리 팀 모두에게 바뀌어요</p>
    </Pane>
  );
}

const VIEW = 480, OUT = 240; // 보이는 크기, 저장하는 크기(px)
function Fit({ bmp, busy, onSave }: { bmp: ImageBitmap; busy: boolean; onSave: (pic: string) => void }) {
  const cv = useRef<HTMLCanvasElement>(null), last = useRef({ x: 0, y: 0 });
  const [v, setV] = useState({ x: bmp.width / 2, y: bmp.height / 2, zoom: 1 }); // 네모의 가운데(사진 기준)와 키운 정도
  const side = Math.min(bmp.width, bmp.height) / v.zoom;
  const put = (x: number, y: number, zoom: number) => {
    const h = Math.min(bmp.width, bmp.height) / zoom / 2; // 사진 밖으로 나가지 않게
    setV({ x: Math.min(bmp.width - h, Math.max(h, x)), y: Math.min(bmp.height - h, Math.max(h, y)), zoom });
  };
  useEffect(() => {
    const c = cv.current!.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    c.fillStyle = "#fff"; c.fillRect(0, 0, VIEW, VIEW); // 투명한 그림 뒤는 흰색
    c.drawImage(bmp, v.x - side / 2, v.y - side / 2, side, side, 0, 0, VIEW, VIEW);
  }, [bmp, v, side]);
  const save = () => {
    const out = document.createElement("canvas");
    out.width = out.height = OUT;
    const c = out.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    c.drawImage(cv.current!, 0, 0, OUT, OUT);
    const webp = out.toDataURL("image/webp", 0.82); // WebP를 못 만드는 브라우저는 PNG로 돌려줌 → 그때는 JPEG
    onSave(webp.startsWith("data:image/webp") ? webp : out.toDataURL("image/jpeg", 0.82));
  };
  return (
    <>
      <canvas ref={cv} className="pic-fit" width={VIEW} height={VIEW} role="img" aria-label="고른 사진"
        onPointerDown={(e) => { if (!e.isPrimary) return; e.currentTarget.setPointerCapture(e.pointerId); last.current = { x: e.clientX, y: e.clientY }; }}
        onPointerMove={(e) => {
          if (!e.isPrimary || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const k = side / e.currentTarget.clientWidth;
          put(v.x - (e.clientX - last.current.x) * k, v.y - (e.clientY - last.current.y) * k, v.zoom);
          last.current = { x: e.clientX, y: e.clientY };
        }} />
      <label className="pic-zoom">작게<input type="range" min={1} max={4} step={0.02} value={v.zoom} aria-label="사진 크기" onChange={(e) => put(v.x, v.y, +e.target.value)} />크게</label>
      <button className="btn btn-primary pic-btn" disabled={busy} onClick={save}>{busy ? "바꾸는 중…" : "이 모습으로 하기"}</button>
      <p className="muted set-note">사진을 손가락으로 밀어서 맞춰요</p>
    </>
  );
}
