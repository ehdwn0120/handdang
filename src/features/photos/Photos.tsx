import { useModal } from "../../ui/Pane";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, uid } from "../../data/db";
import type { DraftPhoto } from "../../data/repo";
import { preparePhoto } from "../../lib/photo";
import { fetchThumb, fullUrl } from "../../sync/sync";
import { hasSupabase } from "../../sync/supabase";
import { Plus, X } from "../../ui/bits";
import "./photos.css";

/** 사진 고르기 → 줄이고 이 기기에 저장 → DraftPhoto 목록을 넘김 */
export function PhotoPick({ onAdd, label = "사진 넣기", input }: { onAdd: (p: DraftPhoto[]) => void; label?: string; input?: RefObject<HTMLInputElement | null> }) {
  const own = useRef<HTMLInputElement>(null), ref = input ?? own; // input: 다른 버튼으로도 사진첩을 열 때
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function handle(files: File[]) {
    setErr(null);
    const out: DraftPhoto[] = [];
    setBusy({ done: 0, total: files.length });
    for (const [i, f] of files.entries()) {
      try {
        const p = await preparePhoto(f);
        const id = uid();
        await db.blobs.put({ id, thumb: p.thumb, full: p.full, uploaded: 0 });
        out.push({ id, width: p.width, height: p.height, bytes: p.bytes, takenAt: p.takenAt, lat: p.lat, lng: p.lng });
      } catch (e) {
        console.warn(e);
        setErr(`'${f.name}'은(는) 열지 못했어요.`);
      }
      setBusy({ done: i + 1, total: files.length });
    }
    setBusy(null);
    if (out.length) onAdd(out);
  }

  return (
    <>
      <button type="button" className="ph-add" onClick={() => ref.current?.click()} disabled={!!busy}>
        {busy ? <span>{busy.done}/{busy.total}</span> : <><Plus size={22} /><span>{label}</span></>}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        hidden
        onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) void handle(fs); }}
      />
      {err && <p className="hint ph-err">{err}</p>}
    </>
  );
}

/** 썸네일: 이 기기에 있으면 바로, 없으면 서버에서 받아 저장 */
export function PhotoThumb({ id, alt = "", big }: { id: string; alt?: string; big?: boolean }) {
  const blob = useLiveQuery(() => db.blobs.get(id).then((b) => (big && b?.full) || (b?.thumb ?? null)), [id, big]);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (blob === undefined) return;
    if (blob === null) {
      if (hasSupabase && !failed) fetchThumb(id).then((b) => !b && setFailed(true));
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob, id, failed]);
  // 크게 보일 때 원본이 이 기기에 없으면, 작은 그림을 먼저 보이고 서버 원본으로 바꿈
  const [sharp, setSharp] = useState<string | null>(null);
  useEffect(() => {
    if (!big || !hasSupabase) return;
    let off = false;
    void db.blobs.get(id).then((b) => (b?.full ? null : fullUrl(id))).then((u) => { if (u) { const i = new Image(); i.onload = () => { if (!off) setSharp(u); }; i.src = u; } }).catch(() => {});
    return () => { off = true; };
  }, [big, id]);
  if (sharp) return <img className="ph-img" src={sharp} alt={alt} decoding="async" />;
  if (!url) return <span className={"ph-img ph-empty" + (failed ? " ph-missing" : "")} aria-label={failed ? "아직 안 올라온 사진" : "불러오는 중"} />;
  return <img className="ph-img" src={url} alt={alt} loading="lazy" decoding="async" />;
}

/** 크게 보기: 원본이 이 기기에 있으면 그걸, 없으면 서버 주소 */
export function Lightbox({ ids, index, onClose }: { ids: string[]; index: number; onClose: () => void }) {
  const [i, setI] = useState(index);
  const id = ids[i];
  const local = useLiveQuery(() => db.blobs.get(id), [id]);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (local === undefined) return;
    const b = local?.full ?? null;
    if (b) { const u = URL.createObjectURL(b); setSrc(u); return () => URL.revokeObjectURL(u); }
    let off = false;
    fullUrl(id).then((u) => {
      if (off) return;
      if (u) setSrc(u);
      else if (local?.thumb) setSrc(URL.createObjectURL(local.thumb));
    });
    return () => { off = true; };
  }, [local, id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((x) => Math.min(ids.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [ids.length, onClose]);
  // 두 손가락이나 두 번 톡으로 확대, 확대한 채로 끌어서 옮김. 확대 안 했을 때만 옆으로 넘김
  const img = useRef<HTMLImageElement>(null), view = useRef({ s: 1, x: 0, y: 0 });
  const touch = useRef({ at: new Map<number, { x: number; y: number }>(), sx: 0, sy: 0, moved: false, many: false, tap: 0, tx: 0, ty: 0 });
  const zoom = (s: number, x: number, y: number) => {
    const el = img.current;
    if (!el) return;
    s = Math.min(4, Math.max(1, s));
    const mx = Math.max(0, (el.offsetWidth * s - innerWidth) / 2), my = Math.max(0, (el.offsetHeight * s - innerHeight) / 2);
    view.current = { s, x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
    el.style.transform = s === 1 ? "" : `translate(${view.current.x}px, ${view.current.y}px) scale(${s})`;
  };
  /** 손가락 아래 점은 그 자리에 둔 채 크기만 바꿈 */
  const zoomAt = (s: number, px: number, py: number, dx = 0, dy = 0) => {
    const v = view.current, k = Math.min(4, Math.max(1, s)) / v.s, cx = px - innerWidth / 2, cy = py - innerHeight / 2;
    zoom(s, cx - (cx - v.x) * k + dx, cy - (cy - v.y) * k + dy);
  };
  useEffect(() => { zoom(1, 0, 0); }, [id]);
  const box = useModal<HTMLDivElement>(onClose);
  return (
    <div
      ref={box}
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="사진 크게 보기"
      onClick={() => { if (!touch.current.moved) onClose(); }}
      onPointerDown={(e) => {
        const t = touch.current;
        if (!t.at.size) Object.assign(t, { sx: e.clientX, sy: e.clientY, moved: false, many: false });
        t.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (t.at.size > 1) t.many = t.moved = true;
      }}
      onPointerMove={(e) => {
        const t = touch.current, was = t.at.get(e.pointerId);
        if (!was) return;
        const now = { x: e.clientX, y: e.clientY }, other = [...t.at].find(([k]) => k !== e.pointerId)?.[1];
        t.at.set(e.pointerId, now);
        if (Math.hypot(now.x - t.sx, now.y - t.sy) > 8) t.moved = true;
        const dx = now.x - was.x, dy = now.y - was.y, v = view.current;
        if (other) zoomAt(v.s * Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)), (was.x + other.x) / 2, (was.y + other.y) / 2, dx / 2, dy / 2);
        else if (v.s > 1) zoom(v.s, v.x + dx, v.y + dy);
      }}
      onPointerUp={(e) => {
        const t = touch.current;
        if (!t.at.delete(e.pointerId) || t.at.size || t.many) return;
        const dx = e.clientX - t.sx;
        if (!t.moved) {
          if (e.target !== img.current) return;
          const twice = e.timeStamp - t.tap < 300 && Math.hypot(e.clientX - t.tx, e.clientY - t.ty) < 30;
          Object.assign(t, { tap: twice ? 0 : e.timeStamp, tx: e.clientX, ty: e.clientY });
          if (twice) zoomAt(view.current.s > 1 ? 1 : 2.5, e.clientX, e.clientY);
        } else if (view.current.s === 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - t.sy)) setI((x) => Math.max(0, Math.min(ids.length - 1, x + (dx < 0 ? 1 : -1))));
      }}
      onPointerCancel={(e) => touch.current.at.delete(e.pointerId)}
    >
      {src ? <img ref={img} src={src} alt="" draggable={false} onClick={(e) => e.stopPropagation()} /> : <span className="muted">불러오는 중…</span>}
      <button className="icon-btn lb-close" aria-label="닫기" onClick={onClose}><X /></button>
      {ids.length > 1 && <span className="lb-count">{i + 1} / {ids.length}</span>}
    </div>
  );
}

/** 사진 줄 (폼에서 빼기 버튼 포함) */
export function PhotoStrip({ ids, onRemove, onOpen, hero }: { ids: string[]; hero?: boolean; onRemove?: (id: string) => void; onOpen?: (i: number) => void }) {
  return (
    <>
      {ids.map((id, i) => (
        <div key={id} className={`ph-cell${hero && !i ? " hero" : ""}`}>
          <button type="button" className="ph-open" onClick={() => onOpen?.(i)} aria-label={`사진 ${i + 1} 크게 보기`}>
            <PhotoThumb id={id} big={hero && !i} />
          </button>
          {onRemove && <button type="button" className="ph-x" aria-label="사진 빼기" onClick={() => onRemove(id)}><X size={14} /></button>}
        </div>
      ))}
    </>
  );
}
