import type { TripFull } from "../data/repo";
import TripCard from "./trips/TripCard";
import { go } from "../lib/router";
import { CatSay } from "./Hud";
import { PassCover } from "./Passport";

export default function Timeline({ trips }: { trips: TripFull[] }) {
  const plans = trips.filter((t) => t.status === "draft").sort((a, b) => (a.startDate ?? "9").localeCompare(b.startDate ?? "9"));
  const years = new Map<string, TripFull[]>();
  for (const t of trips.filter((t) => t.status === "confirmed")) {
    const y = t.startDate?.slice(0, 4) ?? "날짜 없음";
    (years.get(y) ?? years.set(y, []).get(y)!).push(t);
  }
  const done = trips.filter((t) => t.status === "confirmed").length;
  // 결산은 12월과 1월에만 크게. 그 해 제목에는 또 달지 않음
  const month = new Date().getMonth();
  const recapYear = month === 11 || month === 0 ? String(new Date().getFullYear() - (month === 0 ? 1 : 0)) : null;
  return (
    <main className="page under-tabs">
      <div className="page-inner">
        <div className="page-bar"><h1 className="page-title" style={{ paddingLeft: 8 }}>기록</h1></div>
        <CatSay who="nyang" say={done > 1 ? `벌써 ${done}번이나 갔어! 다음은 어디야?!` : done ? "첫 여행 성공! 다음은 어디야?!" : "첫 깃발은 내가 꽂을래!"} />
        {recapYear && years.has(recapYear) && (
          <button className="recap-banner" onClick={() => go({ recap: recapYear })}>{recapYear}년 결산 보기 <span>›</span></button>
        )}
        <PassCover trips={trips} />
        {plans.length > 0 && (
          <section className="year">
            <h2 className="serif year-title">다가오는 여행<small>{plans.length}번</small></h2>
            <div className="card" style={{ padding: "2px 14px" }}>
              {plans.map((t, i) => <TripCard key={t.id} trip={t} i={i} />)}
            </div>
          </section>
        )}
        {years.size === 0 && (
          <div className="card empty">
            <p>아직 여행이 없어요.</p>
            <button className="btn btn-primary" onClick={() => go({ edit: "new" })}>첫 여행 기록하기</button>
          </div>
        )}
        {[...years].map(([y, ts]) => (
          <section key={y} className="year">
            <h2 className="serif year-title">
              {/^\d{4}$/.test(y) && y !== recapYear ? <button className="year-title-btn" onClick={() => go({ recap: y })}>{y}<small>{ts.length}번 · 결산 ›</small></button> : <>{y}<small>{ts.length}번</small></>}
            </h2>
            <div className="card" style={{ padding: "2px 14px" }}>
              {ts.map((t, i) => <TripCard key={t.id} trip={t} i={i} />)}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
