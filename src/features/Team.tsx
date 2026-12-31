// 팀 초대: 옆에 있으면 QR, 멀리 있으면 카톡. 링크 하나를 7일 동안 10명까지 함께 씀
import { why } from "../lib/diag";
import { useEffect, useState } from "react";
import { ask, toast } from "../lib/Dialog";
import { loadSdk } from "../lib/route";
import { usePrefs } from "../lib/store";
import { closeInvites, familyNames, inviteInfo, pendingInvite, teamInvite, teamLabel, useMe, type InviteInfo } from "../sync/sync";
import { Pane } from "../ui/Pane";
import "./extras.css";

type Invite = Awaited<ReturnType<typeof teamInvite>>;
const KAKAO = !!import.meta.env.VITE_KAKAO_JS_KEY;

export function TeamInvite({ lands, onClose }: { lands: number; onClose: () => void }) {
  const me = useMe((s) => s.me), author = usePrefs((s) => s.author);
  const [inv, setInv] = useState<Invite | null>(null), [qr, setQr] = useState(""), [err, setErr] = useState("");
  useEffect(() => {
    if (KAKAO) void loadSdk().catch(() => {}); // 누르자마자 카톡이 열리게 미리 받아 둠 (늦게 열면 아이폰이 막음)
    teamInvite(lands).then(async (i) => {
      setInv(i);
      setQr((await import("uqr")).renderSVG(i.url, { border: 2, whiteColor: "#fff", blackColor: "#22483e" }));
    }).catch((x) => setErr(why(x)));
  }, []);
  const label = teamLabel(me?.team, author);
  const copy = async () => {
    try { await navigator.clipboard.writeText(inv!.url); toast("링크를 복사했어요. 카톡에 붙여 넣으세요."); }
    catch { toast("복사하지 못했어요. QR로 불러 주세요."); }
  };
  const kakao = async () => {
    const title = `${label}에서 불러요!`, link = { webUrl: inv!.url, mobileWebUrl: inv!.url };
    try {
      if (!KAKAO) throw 0;
      (await loadSdk()).Share.sendDefault({
        objectType: "feed",
        content: { title, description: "다녀온 곳을 같이 칠해요", imageUrl: "https://ehdwn0120.github.io/handdang/art/share.jpg?2", imageWidth: 1200, imageHeight: 630, link },
        buttons: [{ title: "팀에 들어가기", link }],
      });
    } catch {
      if (navigator.share) await navigator.share({ title, text: title, url: inv!.url }).catch(() => {});
      else await copy();
    }
  };
  const cut = async () => {
    if (!(await ask({ title: "초대 링크를 끊을까요?", message: "이미 보낸 링크와 QR로는 더 들어올 수 없어요. 들어온 사람은 그대로예요.", ok: "끊기", danger: true }))) return;
    try { await closeInvites(); toast("링크를 끊었어요"); onClose(); } catch (x) { toast(why(x)); }
  };
  return (
    <Pane label="이 팀에 초대" className="team-sheet" onClose={onClose}>
      <div className="team-head">
        <img src="./art/pose/pair.webp" alt="" width={88} height={88} />
        <div><h2>이 팀에 초대</h2><p className="muted">{label} 지도를 함께 칠해요</p></div>
      </div>
      {err ? <p className="team-err" role="alert">{err}</p> : (
        <>
          <div className="team-qr" role="img" aria-label="초대 QR 코드" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="team-tip"><b>옆에 있으면</b> 폰 카메라로 비추면 끝</p>
          <button className="btn btn-primary" disabled={!inv} onClick={() => void kakao()}>카톡으로 보내기</button>
          <button className="btn" disabled={!inv} onClick={() => void copy()}>링크 복사</button>
          <p className="team-foot muted">
            {inv ? `${until(inv.expires)}까지 ${inv.max}명이 쓸 수 있어요${inv.uses ? ` · ${inv.uses}명 들어옴` : ""}` : "링크를 만드는 중…"}<br />
            들어오면 이 팀 기록을 모두 봐요. 함께할 사람에게만 보내 주세요.
          </p>
          <button className="team-cut" disabled={!inv} onClick={() => void cut()}>링크 끊기</button>
        </>
      )}
    </Pane>
  );
}
const until = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };

/** 팀원 변화: 새로 들어온 사람, 혼자인지. 이미 본 팀원은 이 폰에 가족별로 적어 둠 */
export function useTeamNews() {
  const me = useMe((s) => s.me), key = `handdang-team:${me?.family_id}`;
  const [all, setAll] = useState<{ id: string; name: string }[]>([]);
  const [joined, setJoined] = useState<{ id: string; name: string }[]>([]), [boss, setBoss] = useState(false);
  const save = (n: { id: string }[]) => localStorage.setItem(key, JSON.stringify(n.map((x) => x.id)));
  useEffect(() => {
    if (!me?.family_id) return;
    void familyNames().then((n) => {
      if (!n.length) return;
      setAll(n);
      const seen = localStorage.getItem(key);
      if (seen) setJoined(n.filter((x) => !seen.includes(`"${x.id}"`))); else save(n);
    });
  }, [me]);
  const owner = me?.role === "owner", was = `handdang-role:${me?.family_id}`;
  // 이 폰에서 팀원이었다가 팀장이 됐으면 한 번 알려 줌 (넘겨받았거나, 팀장이 나갔거나)
  useEffect(() => {
    if (!me?.family_id || !me.role) return;
    if (owner && localStorage.getItem(was) === "member") setBoss(true); else { setBoss(false); localStorage.setItem(was, me.role); }
  }, [me]);
  return { boss, bossOk: () => { localStorage.setItem(was, "owner"); setBoss(false); }, joined, ok: () => { save(all); setJoined([]); }, alone: all.length === 1 && owner, many: all.length > 1, owner };
}

/** 로그인 전, 초대받은 사람이 보는 내용. 아직 모르거나 못 물어봤으면 null */
export function useInviteInfo() {
  const [info, setInfo] = useState<InviteInfo | null>(null);
  useEffect(() => { const c = pendingInvite(); if (c) inviteInfo(c).then(setInfo).catch(() => {}); }, []);
  return info;
}
export function Invited({ info }: { info: InviteInfo }) {
  return (
    <div className="invited">
      <img src={`./art/pose/${info.ok ? "pair" : "tumble"}.webp`} alt="" width={210} height={210} />
      {!info.ok ? <><h1>초대 링크가<br />끝났어요</h1><p>초대한 사람에게 새 링크를 보내 달라고 해 주세요.<br />이미 들어와 있으면 그대로 시작하면 돼요.</p></>
        : info.new ? <><h1>우리 팀 지도를<br /><em>만들 차례예요!</em></h1><p>다녀온 곳을 팀원과 함께 칠해요</p></>
        : <>
          <h1>{teamLabel(info.team, info.by)}에<br /><em>초대받았어요!</em></h1>
          <p>{info.by ? `${info.by} 님이 함께 땅을 칠하재요` : "함께 땅을 칠해요"}</p>
          {!!info.lands && <p className="invited-n">벌써 <b>{info.lands}곳</b> 정복한 팀이에요</p>}
        </>}
    </div>
  );
}
