// 팀 사진: 앱에 있는 그림을 고르거나, 내 사진을 밀고 키워서 맞춤. 팀 모두에게 같은 사진
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { famNow } from "../data/scope";
import { catSrc, OLD_PICS, PICS } from "../lib/cats";
import { toast } from "../lib/Dialog";
import { openPhoto } from "../lib/photo";
import { setTeamPic, useTeams } from "../sync/sync";
import { Camera, Person } from "../ui/bits";
import { Pane } from "../ui/Pane";

const mine = (pic?: string) => !!pic?.startsWith("data:image/");

/** 얼굴 그림은 아래에 붙이고, 지도는 칸을 꽉 채움 */
const kind = (id: string) => (id === "map" ? "own" : id.endsWith("f") ? "bust" : undefined);

/** 안 골랐거나 모르는 그림이면 fallback */
export function TeamFace({ pic, fallback = "pose/pair", size }: { pic?: string; fallback?: string; size: number }) {
  const id = pic && [...PICS, ...OLD_PICS].includes(pic) ? pic : fallback;
  return <img className={mine(pic) ? "own" : kind(id)} src={mine(pic) ? pic : catSrc(id)} alt="" width={size} height={size} />;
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
      <p className="muted pic-note">우리 팀 모두에게 바뀌어요</p>
      <input ref={file} type="file" accept="image/*,.heic,.heif" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void open(f); }} />
      <div className="cat-pick pic-pick" role="group" aria-label="그림">
        <button className="my" disabled={busy} aria-pressed={mine(pic)} onClick={() => file.current?.click()}>
          {mine(pic) && <img className="own" src={pic} alt="" />}
          <span>{busy ? "잠시만요" : mine(pic) ? "바꾸기" : <><Camera size={26} />내 사진</>}</span>
        </button>
        {PICS.map((id, i) => <button key={id} disabled={busy} aria-pressed={!mine(pic) && id === (pic || "pose/pair")} aria-label={`그림 ${i + 1}`} onClick={() => void save(id)}><img className={kind(id)} src={catSrc(id)} alt="" /></button>)}
      </div>
    </Pane>
  );
}

const VIEW = 600, OUT = 240, MAX = 4; // 보이는 크기, 저장하는 크기(px), 가장 크게
function Fit({ bmp, busy, onSave }: { bmp: ImageBitmap; busy: boolean; onSave: (pic: string) => void }) {
  const cv = useRef<HTMLCanvasElement>(null), fingers = useRef(new Map<number, { x: number; y: number }>());
  const [v, setV] = useState({ x: bmp.width / 2, y: bmp.height / 2, zoom: 1 }); // 네모의 가운데(사진 기준)와 키운 정도
  const short = Math.min(bmp.width, bmp.height), side = short / v.zoom;
  /** 화면에서 dx, dy(px)만큼 밀고 grow배로 키움. 사진 밖으로는 안 나감 */
  const move = (dx: number, dy: number, grow: number) => setV((p) => {
    const zoom = Math.min(MAX, Math.max(1, p.zoom * grow)), k = short / p.zoom / cv.current!.clientWidth, h = short / zoom / 2;
    return { x: Math.min(bmp.width - h, Math.max(h, p.x - dx * k)), y: Math.min(bmp.height - h, Math.max(h, p.y - dy * k)), zoom };
  });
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
      <p className="muted pic-note">밀고 키워서 얼굴을 맞춰요</p>
      <canvas ref={cv} className="pic-fit" width={VIEW} height={VIEW} role="img" aria-label="고른 사진"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
        onPointerMove={(e) => {
          const f = fingers.current, was = f.get(e.pointerId);
          if (!was) return;
          const now = { x: e.clientX, y: e.clientY }, other = [...f].find(([id]) => id !== e.pointerId)?.[1];
          const far = (p: typeof now) => Math.hypot(p.x - other!.x, p.y - other!.y);
          const n = other ? 2 : 1; // 두 손가락이면 가운데가 움직인 만큼만
          f.set(e.pointerId, now);
          move((now.x - was.x) / n, (now.y - was.y) / n, other ? far(now) / Math.max(1, far(was)) : 1);
        }}
        onPointerUp={(e) => fingers.current.delete(e.pointerId)} onPointerCancel={(e) => fingers.current.delete(e.pointerId)} />
      <label className="pic-zoom"><Person size={16} /><input type="range" min={1} max={MAX} step={0.02} value={v.zoom} style={{ "--at": `${((v.zoom - 1) / (MAX - 1)) * 100}%` } as CSSProperties} aria-label="사진 크기" onChange={(e) => move(0, 0, +e.target.value / v.zoom)} /><Person size={26} /></label>
      <button className="btn btn-primary pic-btn" disabled={busy} onClick={save}>{busy ? "바꾸는 중…" : "이 사진으로 하기"}</button>
    </>
  );
}
