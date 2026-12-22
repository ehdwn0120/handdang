# 사진 저장소 옮기기: Supabase Storage → Cloudflare R2

> 아직 하지 않음. **전체 가족 사진이 700MB를 넘으면** 시작한다(설정 화면 "전체 가족 ○○MB / 1GB").
> 확인한 날짜: 2026-12-22. 가격·한도는 시작하기 전에 다시 확인할 것.

## 왜 옮기나

| | Supabase 무료 (지금) | Cloudflare R2 무료 |
|---|---|---|
| 저장 용량 | 1GB (프로젝트 전체) | 10GB / 월 |
| 내려받기(egress) | 월 5GB + 캐시 5GB | 무료 |
| 쓰기·목록 (Class A) | — | 월 100만 번 |
| 읽기 (Class B) | — | 월 1,000만 번 |
| 넘으면 | 경고 메일 → 유예 기간 → **프로젝트 전체가 402 오류로 막힘** (DB 포함) | 넘은 만큼만 과금 (저장 $0.015/GB·월, 2027-01-01 이후 새 구독은 $0.0185) |

- 주의: Supabase는 1GB를 넘으면 사진만 막히는 게 아니라 **로그인·기록 동기화까지 막힐 수 있다.** 그래서 700MB에서 미리 움직인다.
- R2는 신용카드 등록이 필요하다. 무료 한도 안이면 청구 0원이다.
- DB(기록·가족·로그인)는 그대로 Supabase에 둔다. **사진 파일만** 옮긴다.

## 지금 구조 (바꿀 곳)

- 버킷 `photos`. 경로는 `가족ID/사진ID.webp`이고, 썸네일은 `_t`를 붙인다(`가족ID/사진ID_t.webp`). 옛 사진은 `사진ID.jpg`.
- 올리기: `src/sync/sync.ts` `uploadPhotos()` → `supabase.storage.from("photos").upload()`
- 보기: `signedUrl()` → `createSignedUrl(path, 3600)`
- 가족끼리만 보기: `supabase/family.sql`의 storage.objects 정책(`photo_in_my_family`)
- 사용량: `photo_usage()`, `photo_usage_all()`이 storage.objects의 크기를 더한다.
- 계정·가족 지우기: `supabase/functions/account`의 `wipeFamily()`가 storage도 지운다.

## 바뀐 구조

R2 버킷은 **비공개**로 둔다. 앱은 R2 키를 갖지 않는다. 새 Edge Function `photo`가 로그인과 가족을 확인한 뒤, 몇 분만 쓸 수 있는 주소(presigned URL)를 만들어 준다.

```
앱 ──(로그인 토큰, "이 경로들 주소 줘")──▶ Edge Function photo
     ◀─(PUT/GET 주소, 10분짜리)───────────  · 토큰 확인 → my_family()
앱 ──(그 주소로 바로 올리기/받기)──▶ R2      · 경로가 "내가족ID/"로 시작할 때만 서명
```

- 서명은 `npm:aws4fetch`(AWS SigV4)로 만든다. R2 S3 주소는 `https://<계정ID>.r2.cloudflarestorage.com/<버킷>/<경로>`.
- 한 번 부를 때 경로 여러 개를 받는다(타임라인 썸네일 20장 → 요청 1번).
- 함수 비밀값(Supabase → Edge Functions → Secrets): `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`
  - 이 값들은 코드에도, 채팅에도 넣지 않는다. 대시보드에 직접 넣는다.

## 순서

### 0단계 · 동주님이 할 일 (15분)
1. Cloudflare 가입 → R2 → **Create bucket** `kimgane-photos` (Location: 자동, Public access: **끔**).
2. 버킷 **Settings → CORS policy**:
   ```json
   [{ "AllowedOrigins": ["https://ehdwn0120.github.io"], "AllowedMethods": ["GET", "PUT"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 86400 }]
   ```
3. R2 → **Manage API tokens → Create API token**: 권한 *Object Read & Write*, 버킷 `kimgane-photos` 하나만.
   → Access Key ID / Secret Access Key / 계정 ID가 나온다.
4. Supabase → Edge Functions → **Secrets**에 위 4개 값을 넣는다.

### 1단계 · 새 사진만 R2로 (코드, 배포 1번)
- `supabase/functions/photo` 추가: `{ op: "put" | "get" | "delete", paths: [] }` → 주소 목록.
- `uploadPhotos()`: Supabase 대신 함수에서 PUT 주소를 받아 `fetch(url, { method: "PUT", body })`로 올린다.
- 어디에 있는지 구분: R2에 올린 사진은 `storagePath` 앞에 `r2:`를 붙인다(예: `r2:가족ID/사진ID.webp`). 동기화 열은 그대로 쓴다.
- `signedUrl()`: `r2:`이면 함수에서 GET 주소를, 아니면 지금처럼 Supabase에서 받는다.
- 사용량: storage.objects 대신 `media.bytes`를 더하는 방식으로 바꾼다(썸네일 480px가 원본의 10~15%라서 `bytes × 1.15`로 어림한다).
- `wipeFamily()`에 R2 지우기를 추가한다(`가족ID/` 아래 전부).
- 확인할 것: 사진 올리기, 다른 가족 폰에서 보기, 다른 가족 경로로 요청하면 거절되는지.

### 2단계 · 옛 사진 옮기기 (관리자만, 몇 번 나눠서)
- `photo` 함수에 관리자 전용 `op: "migrate"`를 둔다. 한 번 부를 때 50장씩: Supabase에서 받기 → R2에 올리기 → `media.storagePath`를 `r2:...`로 바꾸기.
- 설정 화면 관리자 칸에 [사진 옮기기] 버튼을 두고 "남은 N장"을 보여 준다.
- 모두 옮긴 뒤 **1주일 동안 Supabase 원본은 지우지 않는다**(되돌리기용).

### 3단계 · 정리
- 1주일 동안 문제가 없으면 Supabase `photos` 버킷을 비운다 → Supabase 사용량이 0에 가까워진다.
- 설정 화면 숫자를 "/ 10GB"로, 가족당 안내 몫도 다시 정한다(지금 300MB).
- 코드에서 Supabase Storage 경로(`r2:`가 아닌 것)를 처리하는 부분은 한동안 남겨 둔다.

## 되돌리기
- 1단계 뒤 문제가 생기면 앱만 이전 버전으로 되돌린다. 새로 올린 `r2:` 사진은 R2에 그대로 있어서 다시 배포하면 보인다.
- 2단계 중에는 Supabase 원본이 남아 있으니, `storagePath`에서 `r2:`만 떼면 원래대로 돌아간다.

## 예상 사용량 (가족 3집 기준)
- 사진 1장 = 원본(긴 변 1600px WebP) 약 200~400KB + 썸네일(480px) 약 30~50KB. 10GB면 약 2만 5천 장이다.
- 읽기: 타임라인을 열 때 썸네일은 기기에 저장해 두므로 한 장당 처음 한 번만 받는다. 월 1,000만 번 한도와는 거리가 멀다.

## 출처
- R2 가격: https://developers.cloudflare.com/r2/pricing/
- Supabase 사용량 초과: https://supabase.com/kb/faqs/platform/exceed-egress-quota
- Supabase egress: https://supabase.com/docs/guides/storage/serving/bandwidth

## 상태 (2026-12-22)
- 옮기기 완료 표시됨. 단, 첫 버전의 옮기기는 원본을 못 받아도 "옮김"으로 적을 수 있었음.
- **Supabase 원본을 지우기 전에** 설정 → 동기화 → [사진 빠짐없는지 확인]이 "모두 있어요"인지 볼 것 (photo 함수 op `verify`).
- 한도: 가족 1GB, 전체 9GB (photo 함수가 올리기 전에 확인, SQL `photo-limits.sql`). 지운 사진은 30일 뒤 삭제(op `purge`).
