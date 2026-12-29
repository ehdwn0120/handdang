// 처음 한 번: 이용약관 동의. 동의한 날은 계정에 남아서 다른 폰에서는 다시 묻지 않음
import { today } from "../lib/store";
import { leave } from "../sync/sync";
import { supabase } from "../sync/supabase";

export default function Terms({ onAgree }: { onAgree: () => void }) {
  // 인터넷이 끊겨 못 남겼으면 막지 않고 다음에 열 때 다시 물음
  const agree = () => { onAgree(); void supabase!.auth.updateUser({ data: { terms: today() } }); };
  return (
    <main className="terms">
      <div>
        <img src="./art/pose/pair.webp" alt="" width={150} height={150} />
        <h1>시작하기 전에<br />약속 세 가지만 해요</h1>
        <ul>
          <li>괴롭히는 글이나 사진 올리지 않기</li>
          <li>남의 사진이나 정보는 허락받고 올리기</li>
          <li>초대 링크는 함께할 사람에게만 보내기</li>
        </ul>
      </div>
      <footer>
        <p className="muted"><a href="./terms.html">이용약관 전체 보기</a> · <a href="./privacy.html">개인정보 안내</a></p>
        <button className="btn btn-primary" onClick={agree}>약관에 동의하고 시작하기</button>
        <button className="link-btn" onClick={() => void leave()}>로그아웃</button>
      </footer>
    </main>
  );
}
