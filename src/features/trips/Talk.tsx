// 기록 하나에 가족이 남기는 발도장과 한 줄 댓글
import { useState } from "react";
import { go } from "../../lib/router";
import { hasDesk } from "../../lib/diag";
import type { TripFull } from "../../data/repo";
import { ask } from "../../lib/Dialog";
import { isMine, pawsOf, say, togglePaw, unmark } from "../../lib/marks";
import { Paw, X } from "../../ui/bits";

export default function Talk({ trip }: { trip: TripFull }) {
  const [text, setText] = useState("");
  const paws = pawsOf(trip.marks), on = paws.some(isMine);
  const says = trip.marks.filter((m) => m.kind === "say").sort((a, b) => a.createdAt - b.createdAt);
  return (
    <section className="talk" aria-label="발도장과 댓글">
      <div className="talk-paw">
        <button className="paw-btn" aria-pressed={on} onClick={() => { navigator.vibrate?.(8); void togglePaw(trip.id); }}><Paw size={22} />{on ? "찍었어요" : "발도장 찍기"}</button>
        <span>{paws.length ? paws.map((m) => m.author || "팀원").join(", ") : "아직 아무도 안 찍었어요"}</span>
      </div>
      {says.length > 0 && (
        <ul>
          {says.map((m) => (
            <li key={m.id}>
              <p><b>{m.author || "팀원"}</b>{m.body}</p>
              {isMine(m) ? <button className="icon-btn" aria-label={`'${m.body}' 지우기`} onClick={async () => { if (await ask({ title: "이 댓글을 지울까요?", ok: "지우기", danger: true })) void unmark(m.id); }}><X size={16} /></button>
                : hasDesk && <button className="talk-report" aria-label={`'${m.body}' 신고하기`} onClick={() => go({ pop: `report:${m.id}` })}>신고</button>}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { void say(trip.id, text); setText(""); } }}>
        <input className="input" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} placeholder="한 줄 남기기" aria-label="한 줄 댓글" enterKeyHint="send" />
        <button className="btn" disabled={!text.trim()}>남기기</button>
      </form>
    </section>
  );
}
