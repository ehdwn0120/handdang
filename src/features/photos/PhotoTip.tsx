// 처음 쓰는 사람에게 한 번: 사진만 넣으면 어디·언제가 저절로 적힌다는 것을 그림으로 보여 줌
import { back } from "../../lib/router";
import { Calendar, Pin } from "../../ui/bits";
import { Pane } from "../../ui/Pane";

export default function PhotoTip({ onPick }: { onPick: () => void }) {
  return (
    <Pane label="사진으로 기록하기" className="ph-tip">
      <div className="ph-tip-pic" role="img" aria-label="사진에 전주시 풍남동, 11월 14일이 저절로 붙은 모습">
        <svg viewBox="0 0 300 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path fill="#bfe3f5" d="M0 0h300v180H0z" /><circle cx="246" cy="46" r="20" fill="#ffd978" />
          <path fill="#8fcdb0" d="m0 122 74-68 62 52 48-36 116 66v44H0z" /><path fill="#57ab87" d="M0 142q75-26 150-8t150-4v50H0z" />
          <path fill="#7a5746" d="M84 92h84l16 18H68z" /><path fill="#f4e6cf" d="M84 110h84v34H84z" /><path fill="#7a5746" d="M116 118h20v26h-20z" />
        </svg>
        <span className="ph-tip-tag"><Pin size={18} />전주시 풍남동</span>
        <span className="ph-tip-tag"><Calendar size={18} />11.14 (토)</span>
      </div>
      <h2>사진만 넣어 보세요<br />어디, 언제는 알아서 적어요</h2>
      <button className="btn btn-primary" onClick={() => { onPick(); back(); }}>사진 고르기</button>
    </Pane>
  );
}
