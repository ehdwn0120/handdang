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
  const sx = useRef<number | null>(null);
  const box = useModal<HTMLDivElement>(onClose);
  return (
    <div
      ref={box}
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="사진 크게 보기"
      onClick={onClose}
      onPointerDown={(e) => (sx.current = e.clientX)}
      onPointerUp={(e) => {
        if (sx.current == null) return;
        const dx = e.clientX - sx.current;
        sx.current = null;
        if (Math.abs(dx) > 50) { e.stopPropagation(); setI((x) => Math.max(0, Math.min(ids.length - 1, x + (dx < 0 ? 1 : -1)))); }
      }}
    >
      {src ? <img src={src} alt="" onClick={(e) => e.stopPropagation()} /> : <span className="muted">불러오는 중…</span>}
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
