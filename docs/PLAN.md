# 김가네 대동여지도 — 설계안 (확인용)

## 1. 기술 스택

| 영역 | 선택 | 이유 |
|---|---|---|
| 앱 | **Vite + React + TypeScript** | 가볍고 빌드가 빠르며, PWA 플러그인이 잘 갖춰져 있음 |
| 지도 | **MapLibre GL JS** + OpenFreeMap 벡터 타일(라벨·도로를 줄인 커스텀 스타일) | 무료이고 키가 필요 없음 |
| 상태 | Zustand | 단순함 |
| 로컬 DB | **Dexie (IndexedDB)** | 1단계 로컬 저장소. 2단계부터 오프라인 큐로 그대로 다시 씀 |
| 서버 | **Supabase** (Postgres + Auth + Storage + Edge Functions) | 무료 요금제 |
| PWA | vite-plugin-pwa (Workbox) | 경계 파일·타일·글꼴 캐시 |
| 호스팅 | **Vercel** | 무료이고, 미리보기 주소를 휴대폰에서 바로 열 수 있음 |
| 공간 연산 | @turf/boolean-point-in-polygon, flatbush | 좌표 → 지역 코드 판별 |
| 사진 | heic2any(동적 로드) + browser-image-compression + exifr | HEIC 변환, 압축, EXIF 읽기 |
| 경계 가공 | mapshaper (빌드 스크립트, 커밋 전 1회 실행) | 단순화·분할 |

## 2. 폴더 구조

```
kimgane-map/
├─ public/
│  ├─ icons/ (192, 512, maskable, apple-touch-icon 180)
│  ├─ fonts/ (PretendardVariable.woff2, GowunBatang 서브셋)
│  └─ geo/                       ← 빌드 스크립트 결과물(정적 파일, PWA 캐시)
│     ├─ world/admin0.json       (세계 국가, TopoJSON)
│     ├─ world/admin1/JP.json    (나라별 1차 행정구역, 해당 나라를 열 때만 로드)
│     └─ kr/
│        ├─ sido.json            (17개 시도)
│        ├─ sgg/11.json          (서울의 시군구, 시도별 파일)
│        └─ emd/11590.json       (동작구의 행정동, 시군구별 파일)
├─ scripts/
│  ├─ build-geo-kr.ts            admdongkor → EPSG:4326 → 단계별 분할·단순화
│  └─ build-geo-world.ts         Natural Earth → admin0 / 나라별 admin1
├─ src/
│  ├─ app/        (라우터, 레이아웃, 테마)
│  ├─ map/        (MapView, 레이어, 드릴다운, 여러 곳 선택, 도장 애니메이션)
│  ├─ geo/        (지역 코드 체계, 경계 로더, point-in-polygon)
│  ├─ features/
│  │  ├─ trips/   (상세, 폼, 타임라인)
│  │  ├─ region-sheet/
│  │  ├─ import/  (지난 여행 가져오기, 정리함)
│  │  ├─ media/   (youtube, naver-blog, photos)
│  │  └─ settings/
│  ├─ data/
│  │  ├─ repo.ts        ← 공통 인터페이스
│  │  ├─ local/         (Dexie 구현, 1단계)
│  │  └─ supabase/      (2단계 구현 + 동기화 큐)
│  ├─ lib/        (visitCounts.ts 집계, youtube url 파서 등)
│  └─ ui/         (Sheet, Polaroid, Stamp, Breadcrumb 등 디자인 컴포넌트)
├─ supabase/
│  ├─ migrations/0001_init.sql
│  └─ functions/ (og-fetch, youtube-meta)
├─ .env.example
└─ README.md (설치, 배포, 무료 요금제 한도)
```

## 3. 지역 코드 체계

모든 지역 코드에 접두어를 붙여 단계와 관계없이 고유하게 만들어요.

| 단계 | 예시 코드 | 출처 |
|---|---|---|
| 국가 | `KR`, `JP` | ISO 3166-1 alpha-2 (Natural Earth `ISO_A2_EH`) |
| 해외 1차 | `JP-13` (도쿄도) | Natural Earth admin-1 `iso_3166_2`. 비어 있으면 `NE:adm1_code`를 씀 |
| 한국 시도 | `KR-11` | admdongkor `sido` |
| 시군구 | `KR-11590` | `sgg` (동작구) |
| 행정동 | `KR-1159051000` | `adm_cd2` (대방동, 10자리) |

- Place는 **가장 깊은 코드** `region_code`와 **상위 코드 배열** `region_path`를 함께 저장해요.
  예: `['KR','KR-11','KR-11590','KR-1159051000']`
- URL: `/r/KR-11590` → 브레드크럼은 경로로 복원돼요. 뒤로가기를 하면 `history.back()`으로 한 단계 위로 가요.

## 4. DB 스키마 (Supabase / Postgres)

```sql
-- 허용 사용자 (두 명)
create table members (
  user_id uuid primary key references auth.users,
  display_name text not null,         -- '나', '아내'
  color text                          -- 작성자 표시 점 색
);

create table trips (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  start_date date, end_date date,
  memo text, tags text[] default '{}',
  cover_media_id uuid,
  album_url text,                     -- 구글 포토 등 원본 앨범
  status text not null default 'confirmed' check (status in ('draft','confirmed')),
  source text,                        -- 'manual' | 'import'
  created_by uuid references auth.users default auth.uid(),
  created_at timestamptz default now(), updated_at timestamptz default now(),
  deleted_at timestamptz              -- 소프트 삭제(동기화 충돌 대비)
);

create table places (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips on delete cascade,
  region_code text not null,          -- 가장 깊은 코드
  region_path text[] not null,        -- 상위 코드 전체
  name text, lat double precision, lng double precision,
  visited_on date, memo text,
  created_by uuid default auth.uid(), created_at timestamptz default now(),
  updated_at timestamptz default now(), deleted_at timestamptz
);
create index on places using gin (region_path);

create table media (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid references trips on delete cascade,
  place_id uuid references places on delete cascade,
  kind text not null check (kind in ('youtube','blog','photo')),
  url text,                           -- 원본 링크
  youtube_id text, start_seconds int, -- 유튜브
  title text, description text, thumbnail_url text, published_at timestamptz,
  storage_path text, width int, height int, bytes int, taken_at timestamptz, -- 사진
  sort int default 0,
  created_by uuid default auth.uid(), created_at timestamptz default now(),
  updated_at timestamptz default now(), deleted_at timestamptz
);
create unique index media_youtube_unique on media (youtube_id) where deleted_at is null; -- 중복 알림
create unique index media_blog_unique on media (url) where kind='blog' and deleted_at is null;

-- 지역별 방문 횟수 = 그 지역을 경로에 포함한 '확정' 여행의 개수
create view region_visits as
select code, count(distinct p.trip_id) as visits, max(coalesce(p.visited_on, t.start_date)) as last_visit
from places p join trips t on t.id = p.trip_id
cross join unnest(p.region_path) as code
where t.status = 'confirmed' and p.deleted_at is null and t.deleted_at is null
group by code;
```

**RLS**: 모든 테이블에 `using (exists (select 1 from members where user_id = auth.uid()))`를 걸어요. 둘이 함께 쓰는 앨범이라 읽기와 쓰기 모두 두 사람에게 똑같이 열어요.
`members`에는 가입 트리거로 등록하는데, 트리거가 환경변수 `ALLOWED_EMAILS`(Edge Function / DB 설정값)에 있는 이메일만 넣어요. 그 밖의 계정은 로그인은 되더라도 데이터는 0건으로 보여요.
Storage 버킷 `photos`는 비공개로 두고 같은 RLS를 걸어요.

로컬 1단계(Dexie)도 같은 필드 구조를 써서, 2단계에서 그대로 업로드할 수 있게 해요.

## 5. 데이터 소스

| 용도 | 소스 | 키 | 비고 |
|---|---|---|---|
| 배경 타일 | OpenFreeMap (positron 계열을 커스텀) | 불필요 | 한지 톤에 맞게 물·땅 색을 낮추고 라벨을 최소화 |
| 세계 국가 / 1차 | Natural Earth 1:50m admin-0, 1:10m admin-1 | 불필요 | 퍼블릭 도메인 |
| 한국 시도·시군구·행정동 | vuski/admdongkor 최신 시점(ver2025xxxx) | 불필요 | 행정동을 dissolve해서 시군구·시도를 만듦 |
| 유튜브 제목·썸네일 | oEmbed (`youtube.com/oembed`) | 불필요 | 브라우저에서 CORS가 막히면 Edge Function을 거침 |
| 업로드일·설명·재생목록 | YouTube Data API v3 | `YOUTUBE_API_KEY` (Edge Function 비밀값) | 키가 없으면 날짜를 직접 입력 |
| 네이버 블로그 OG | Edge Function `og-fetch` | 불필요 | `blog.naver.com/{id}/{no}` → `m.blog.naver.com/...`으로 다시 요청 |
| 국내 장소 검색 | 카카오 로컬 API | `VITE_KAKAO_REST_KEY` → Edge Function에 보관 | REST 키는 브라우저에 노출하지 않음 |
| 해외 장소 검색 | Photon (komoot) | 불필요 | 지명 자동완성. Nominatim은 1초에 1회 제한이 있어 보조로만 씀 |

## 6. 환경변수 (`.env.example`)

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
# Edge Function secrets (supabase secrets set)
ALLOWED_EMAILS=a@example.com,b@example.com
YOUTUBE_API_KEY=
KAKAO_REST_KEY=
```

## 7. 로그인

- 기본 로그인은 **이메일 6자리 코드(OTP)** 로 해요. 아이폰 홈 화면 앱에서도 앱 안에서 끝나요. 구글 로그인은 선택 사항으로 둬요.
- 매직링크는 쓰지 않아요. iOS 홈 화면 앱과 사파리는 세션이 따로 놀기 때문이에요.

## 8. 진행 단계 (프롬프트 9장 그대로)

1. **MVP (로컬)**: 경계 데이터 빌드 → 세계 › 한국 시도 › 시군구 › 행정동 드릴다운 → 음영과 범례 → 여행 폼(유튜브, 여러 곳 선택) → Vercel 미리보기 주소
2. Supabase, OTP 로그인, 동기화, 사진, PWA 설치(iOS 안내 화면 포함)
3. 지난 영상 일괄 등록과 정리함, 네이버 블로그 카드, 장소 검색
4. 해외 1차 행정구역과 핀, 오프라인 쓰기 큐, 도장 애니메이션, 카운트업 마감

단계마다 360×780, 393×852 두 크기로 캡처해서 스스로 점검한 뒤 넘겨 드려요.
