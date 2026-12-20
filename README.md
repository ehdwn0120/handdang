# 김가네 대동여지도

우리 둘이 다녀온 곳을 지도에 테라코타색으로 칠해 가는 여행 일지(PWA).
유튜브 영상·네이버 블로그·사진을 지도 위 지역에 묶어 둡니다.

설계와 디자인 방향: [`docs/PLAN.md`](docs/PLAN.md), [`docs/design-direction.html`](docs/design-direction.html)

## 실행

```bash
npm install
npm run dev        # http://localhost:5173 (같은 Wi‑Fi의 휴대폰에서도 열림)
npm run build      # dist/ 생성
```

경계 데이터는 `public/geo/`에 미리 만들어 커밋해 둡니다. 새 시점 경계로 바꿀 때만:

```bash
npm run build:geo  # admdongkor 최신 시점 + Natural Earth → public/geo/
```

## 진행 상황

| 단계 | 내용 | 상태 |
|---|---|---|
| 1 | 세계 › 한국 시도 › 시군구 › 읍면동 드릴다운, 음영 4단계, 여행 기록(유튜브, 지도에서 여러 곳 선택), 타임라인, JSON 내보내기/가져오기 — **이 기기 안에만 저장** | 완료 |
| 2 | Supabase 동기화(두 휴대폰, 오프라인 쓰기 후 자동 업로드), 로그인(이메일 숫자 코드), 사진(HEIC 변환·압축·EXIF 날짜/위치 제안), PWA 설치(안드로이드 버튼, 아이폰·카카오톡 안내) | 코드 완료 · Supabase 연결 대기 ([설정 방법](docs/SUPABASE.md)) |
| 3 | 지난 영상 일괄 등록 + 정리함, 네이버 블로그 카드, 장소 검색(카카오/Photon) | |
| 4 | 해외 1차 행정구역 + 핀(완료), 오프라인 쓰기(2단계에 포함), 마감 | 일부 완료 |

## 구조

- `src/geo/regions.ts` 지역 코드 체계 (`KR` → `KR-11` → `KR-11590` → `KR-1159051000`, 해외는 ISO 코드)
- `src/data/` 로컬 DB(Dexie)와 방문 횟수 계산. 방문은 **여행 단위**로 세고, 하위 방문은 상위로 올라감
- `src/map/MapView.tsx` MapLibre 지도, 단계별 경계 레이어, 라벨
- `src/features/` 지역 시트, 여행 상세/폼, 타임라인, 설정, 로그인, 설치 안내, 사진
- `src/sync/` Supabase 연결, 로그인, 동기화 (이 기기 DB가 먼저 → 바뀐 행 올리기 → 서버 변경 받기, 나중에 고친 쪽이 이김)
- `supabase/schema.sql` 표·RLS·사진 저장소. 허용 계정은 코드가 아니라 Supabase의 `members` 표로 관리

## 데이터 출처

- 해외 1차 행정구역(일본 현·미국 주 등)과 도시 한국어 이름: [Natural Earth](https://www.naturalearthdata.com/) admin-1, populated places
- 한국 행정동 경계: [vuski/admdongkor](https://github.com/vuski/admdongkor) (최신 시점, EPSG:4326)
- 세계 국가 경계: [Natural Earth](https://www.naturalearthdata.com/) (퍼블릭 도메인)
- 동 단계 배경 길: [OpenFreeMap](https://openfreemap.org/) (© OpenMapTiles © OpenStreetMap 기여자). 연결이 안 되면 경계만으로 동작
- 글꼴: Pretendard, 고운바탕 (둘 다 OFL, 앱에 포함)

## 무료 요금제 한도 (메모)

| 서비스 | 쓰는 곳 | 알아 둘 한도 |
|---|---|---|
| GitHub Pages | 호스팅 | 사이트 1GB, 월 100GB 전송(권장치) |
| Supabase Free (2단계) | DB·로그인·사진 | DB 500MB, 파일 1GB, 일주일 동안 접속이 없으면 프로젝트가 일시정지(대시보드에서 다시 켜면 됨) |
| YouTube Data API (3단계) | 업로드일·재생목록 | 하루 10,000 유닛 (영상 30개 정보 가져오기는 수십 유닛) |
| 카카오 로컬 API (3단계) | 국내 장소 검색 | 카카오 개발자 콘솔의 앱별 일 한도 |
| Nominatim / Photon (3단계) | 해외 장소 검색 | Nominatim은 초당 1회. 검색창은 Photon 사용 |

정확한 수치는 각 서비스 요금 페이지가 기준입니다. 2단계에서 Supabase를 붙일 때 다시 확인해 반영합니다.
