// 처음 가는 지역의 추천 코스: 서너 곳을 순서대로 보여 주고 한 번에 담기
import type { Course, Tagged } from "../lib/course";
import { distM, fmtDist } from "../lib/here";
import { nick, type PoiHit } from "../lib/poi";
import { Check } from "../ui/bits";
import { Thumb } from "./CartSheet";

export default function CourseRow({ name, title = `${name}, 처음이라면`, courses, inCart, onOpen, onAll }: {
  name: string; title?: string; courses: Course[] | null; inCart: (h: PoiHit) => boolean; onOpen: (x: Tagged) => void; onAll: (c: Course, on: boolean) => void;
}) {
  if (courses && !courses.length) return null;
  if (!courses) return <section className="rec-sec"><div className="rec-head"><h3 aria-level={2}>{title}</h3></div><p className="course-why">어울리는 코스를 찾고 있어요</p><div className="course wait" /></section>;
  return (
    <section className="rec-sec">
      <div className="rec-head"><h3 aria-level={2}>{title}</h3></div>
      <p className="course-why">{courses[0].recs[0].rec.season ? "고른 날짜에 좋은 곳부터 골랐어요" : courses[0].real ? "티맵으로 많이 이어서 간 곳들이에요" : "인기 있는 곳을 가까운 곳끼리 묶었어요"}</p>
      <div className="rec-row" key={name}>
        {courses.map((c) => {
          const on = c.recs.every((x) => inCart(x.rec.hit));
          return (
            <article className={`course${on ? " on" : ""}`} key={c.recs[0].rec.hit.poi.id}>
              <ol>
                {c.recs.map((x, i) => (
                  <li key={x.rec.hit.poi.id}>
                    <button onClick={() => onOpen(x)}>
                      <Thumb hit={x.rec.hit} img={x.rec.img} kind={x.kind} />
                      <span className="cart-name"><b>{nick(x.rec.hit.name)}</b><small>{{ spot: "명소", food: "식당", cafe: "카페" }[x.kind]}{x.rec.season && ` · ${x.rec.season}`}{i > 0 && ` · 앞 장소에서 ${fmtDist(distM(c.recs[i - 1].rec.hit, x.rec.hit))}`}</small></span>
                    </button>
                  </li>
                ))}
              </ol>
              <button className="course-add" aria-pressed={on} onClick={() => onAll(c, !on)}>{on ? <><Check size={16} /> 추가했어요</> : "이 코스 추가"}</button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
