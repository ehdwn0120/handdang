import { useEffect } from "react";
import { getRegion } from "../geo/regions";
import { useStamps } from "../lib/store";

/** 처음 칠해진 지역: 인장이 쾅 찍힘 */
export default function StampOverlay({ id, codes }: { id: number; codes: string[] }) {
  const done = useStamps((s) => s.done);
  useEffect(() => {
    const t = setTimeout(() => done(id), 2300);
    return () => clearTimeout(t);
  }, [id, done]);
  const names = codes.map((c) => getRegion(c)?.name).filter(Boolean);
  const label = names.length > 2 ? `${names[0]} 외 ${names.length - 1}곳` : names.join(" · ");
  return (
    <div className="stamp-overlay" aria-live="polite" onClick={() => done(id)}>
      <div className="stamp-big">
        <span className="stamp-name">{label}</span>
        <span className="stamp-sub">첫 방문</span>
      </div>
    </div>
  );
}
