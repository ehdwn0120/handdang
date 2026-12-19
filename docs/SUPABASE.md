# Supabase 연결하기 (2단계, 한 번만)

무료 요금제로 충분해요. 15분쯤 걸려요.

## 1. 프로젝트 만들기
1. https://supabase.com 에 가입하고 **New project**를 눌러요.
2. 이름: `kimgane-map`. Region: **Northeast Asia (Seoul)**. 데이터베이스 비밀번호는 아무거나 길게 정하고 따로 적어 둬요. 앱에는 넣지 않아요.
3. 만들어질 때까지 1~2분 기다려요.

## 2. 아무나 가입하지 못하게 막기
**Authentication → Sign In / Providers**
- **Allow new users to sign up**: 끄기
- Email provider는 켜 둔 채로 두기

## 3. 두 사람 계정 만들기
**Authentication → Users → Add user → Create new user**
- 남편 이메일과 아내 이메일로 하나씩 만들어요.
- 비밀번호는 아무거나 넣어도 돼요 (앱은 이메일 코드로만 로그인해요).
- **Auto Confirm User**에 체크해요.

## 4. 표와 권한 만들기
**SQL Editor → New query**에 저장소의 `supabase/schema.sql` 내용을 통째로 붙여 넣고 **Run**을 눌러요.
- 맨 아래 줄이 지금 있는 계정(3번에서 만든 둘)을 회원으로 등록해요. 그래서 3번을 먼저 해야 해요.
- 여러 번 실행해도 괜찮아요.

## 5. 로그인 메일을 '숫자 코드'로 바꾸기
아이폰 홈 화면 앱에서는 메일 속 링크를 누르면 Safari가 열려서 로그인이 앱으로 넘어오지 않아요. 그래서 숫자 코드를 써요.

**Authentication → Emails → Templates → Magic Link**
- Subject: `김가네 대동여지도 로그인 코드`
- Body (전부 바꿔 넣기):

```html
<h2>김가네 대동여지도</h2>
<p>아래 숫자를 앱에 넣어 주세요.</p>
<p style="font-size:30px;font-weight:700;letter-spacing:6px">{{ .Token }}</p>
<p style="color:#888">요청한 적이 없다면 이 메일은 무시하세요.</p>
```

## 6. 주소와 공개 키 알려 주기
**Project Settings → API Keys** (또는 **Data API**)
- **Project URL**: `https://xxxx.supabase.co`
- **Publishable key** (`sb_publishable_…`). 없으면 **anon public** 키.

이 두 값을 채팅에 붙여 주시면 배포 설정에 넣을게요. 둘 다 브라우저에 공개되는 용도의 값이고, 데이터는 4번의 RLS가 지켜요.

⚠️ **secret key / service_role 키는 절대 보내지 마세요.** 이 키는 모든 보호를 건너뛰어요.

## 참고
- 무료 요금제: DB 500MB, 사진 저장소 1GB(사진 한 장 약 0.3~0.6MB → 2천 장쯤), 1주일 동안 아무도 안 쓰면 프로젝트가 잠들어요(대시보드에서 다시 깨우면 돼요).
- 기본 메일 발송은 시간당 몇 통으로 제한돼요. 한 번 로그인하면 오래 유지되니 보통 문제없어요.
- 회원을 바꾸려면 SQL Editor에서 `members` 표를 고치면 돼요. `members`에 없는 계정은 로그인해도 아무것도 못 봐요.
