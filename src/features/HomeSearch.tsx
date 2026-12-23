import { back } from "../lib/router";
import { useEffect, useState } from "react";
import { usePrefs } from "../lib/store";
import { getHere } from "../lib/here";
import { addressAt, preloadKakao, searchAddress, type Addr } from "../lib/poi";
import { toast } from "../lib/Dialog";
import { Back, Pin } from "../ui/bits";

/** 집 위치 정하기: 주소·건물 이름 검색 또는 지금 위치 */
export default function HomeSearch() {
  const { home, setHome } = usePrefs();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Addr[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(preloadKakao, []);
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return;
    let off = false; // 늦게 온 이전 검색 결과는 버림
    const t = setTimeout(() => {
      searchAddress(s).then((r) => { if (!off) setHits(r); }, () => { if (!off) setMsg("지금은 검색할 수 없어요. 인터넷 연결을 확인해 주세요."); });
    }, 300);
    return () => { off = true; clearTimeout(t); };
  }, [q]);

  const save = (a: Addr) => { setHome({ lat: a.lat, lng: a.lng, addr: a.name || a.address }); toast("집으로 저장했어요"); back(); };
  async function useHere() {
    setBusy(true); setMsg(null);
    const p = await getHere(true);
    if (!p) { setBusy(false); return setMsg("위치를 알 수 없어요. 위치 권한을 켜거나 주소로 찾아 주세요."); }
    const address = await addressAt(p).catch(() => "");
    setBusy(false);
    setQ("");
    // 위치가 조금 어긋날 수 있어서 바로 저장하지 않고 주소를 보여 준 뒤 고르게 함
    setHits([{ name: "", address: address || "지금 위치", lat: p.lat, lng: p.lng }]);
  }

  return (
    <main className="page paper home-page">
      <div className="page-inner">
        <div className="page-bar">
          <button className="icon-btn" aria-label="뒤로" onClick={back}><Back /></button>
        </div>
        <h1 className="page-title">집이 어디예요?</h1>
        <p className="muted home-sub">길 안내의 출발지로 써요. 이 폰에만 저장돼요.</p>
        <input className="input" type="search" enterKeyHint="search" autoFocus autoComplete="off" value={q} onChange={(e) => { setQ(e.target.value); setHits(null); setMsg(null); }} placeholder="도로명, 지번, 아파트 이름" aria-label="집 주소 검색" />
        <button className="home-here" onClick={() => void useHere()} disabled={busy}><Pin size={18} />{busy ? "위치를 찾는 중…" : "지금 위치로 찾기"}</button>
        {msg && <p className="hint" role="alert">{msg}</p>}
        {hits?.length === 0 && <p className="muted home-none">찾는 곳이 없어요. '세종대로 110'처럼 길 이름과 번호로 찾아 보세요.</p>}
        <ul className="home-hits">
          {hits?.map((a, i) => (
            <li key={i}><button onClick={() => save(a)}><b>{a.name || a.address}</b>{a.name && <span>{a.address}</span>}</button></li>
          ))}
        </ul>
        {home && !q && !hits && (
          <div className="home-now">
            <div><span>지금 저장된 집</span><b>{home.addr ?? "지도 위치로 저장됨"}</b></div>
            <button className="link-btn" onClick={() => { setHome(null); toast("집을 지웠어요"); }}>지우기</button>
          </div>
        )}
      </div>
    </main>
  );
}
