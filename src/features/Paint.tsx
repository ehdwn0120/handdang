// 땅을 손가락으로 문질러 칠하기. 어느 정도 칠하면 나머지는 저절로 채워짐
import { useMemo, useRef, useState } from "react";

const R = 34; // 붓 반지름 (300×300 그림 기준, game.css .brush 굵기의 절반)
const ENOUGH = 0.7;

export default function Paint({ shape, onDone }: { shape: string; onDone: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const line = useRef<SVGPathElement>(null);
  const d = useRef("");
  const last = useRef<[number, number] | null>(null);
  const [touched, setTouched] = useState(false);
  // 땅 안에 고르게 찍은 점. 붓이 지나간 비율로 다 칠했는지 봄
  const dots = useMemo(() => {
    const x = document.createElement("canvas").getContext("2d")!, p = new Path2D(shape), out: [number, number][] = [];
    for (let i = 6; i < 300; i += 12) for (let j = 6; j < 300; j += 12) if (x.isPointInPath(p, i, j)) out.push([i, j]);
    return out;
  }, [shape]);
  const left = useRef(new Set(dots));

  const at = (e: React.PointerEvent): [number, number] => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [p.x, p.y];
  };
  const dab = (to: [number, number]) => {
    const from = last.current;
    d.current += from ? `L${to[0].toFixed(1)} ${to[1].toFixed(1)}` : `M${to[0].toFixed(1)} ${to[1].toFixed(1)}l.1 0`;
    line.current!.setAttribute("d", d.current);
    const [ax, ay] = from ?? to, vx = to[0] - ax, vy = to[1] - ay, len = vx * vx + vy * vy || 1;
    for (const p of left.current) {
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * vx + (p[1] - ay) * vy) / len));
      if (Math.hypot(p[0] - ax - t * vx, p[1] - ay - t * vy) < R) left.current.delete(p);
    }
    last.current = to;
    if (left.current.size <= dots.length * (1 - ENOUGH)) { last.current = null; navigator.vibrate?.(30); onDone(); }
  };
  return (
    <svg ref={svg} className="cq-paint" viewBox="-14 -14 328 336" aria-hidden="true"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setTouched(true); last.current = null; dab(at(e)); }}
      onPointerMove={(e) => { if (last.current) dab(at(e)); }}
      onPointerUp={() => { last.current = null; }} onPointerCancel={() => { last.current = null; }}>
      <clipPath id="cq-land"><path d={shape} /></clipPath>
      <path className="s" d={shape} transform="translate(0 12)" />
      <path className="u" d={shape} />
      <g clipPath="url(#cq-land)"><path ref={line} className="brush" /></g>
      {!touched && <circle className="cq-hint" cx="150" cy="150" r="24" />}
    </svg>
  );
}
