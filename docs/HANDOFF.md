# YEONMU FC 작업 인수인계 문서

작성일: 2026-12-05 · 기준 커밋: `main` (PR #5 병합 후) + 이 문서를 만든 변경
대상: 이 저장소를 이어서 작업하는 사람 또는 코딩 에이전트(Codex 등).
함께 볼 문서: [`README.md`](../README.md)(기능 설명), [`AGENTS.md`](../AGENTS.md)(작업 규칙), [`e2e/README.md`](../e2e/README.md)(브라우저 테스트).

> 이 문서에는 비밀키·비밀번호·학생 개인정보를 적지 않았어요. 값이 필요하면 각 서비스 대시보드에서 확인하세요.

---

## 1. 한눈에 보기

- **무엇**: 수원연무중학교 U13 축구부 "YEONMU FC"의 **공식 홈페이지**(누구나) + **선수 전용 구단 운영 앱**(로그인) + **관리자 페이지**(`/admin`).
- **누가 쓰나**: 주 사용자는 **선수들**이에요. 감독(관리자)이 데이터를 넣고, 선수는 개인 코드로 가입해 일정 투표·기록 조회·전술 확인을 해요. 방문자는 홈페이지만 봐요.
- **방향(사용자가 직접 정한 것)**: "팀 홈페이지인데 선수들만 쓸 수 있는 기능이 있는 느낌". 그래서 `/`는 로그아웃 상태에서 홈페이지가 먼저 보이고, "선수 전용 입장" 버튼으로 로그인해요.
- **상태**: 운영 중(https://ymfc.vercel.app). 실제 구단 데이터(선수 26명, 지난 경기 10개, 득점 기록)가 DB에 들어 있고, 홈페이지·득점 순위·선수단 페이지가 모두 켜져 있어요. 마지막으로 `main` = 운영 배포(`2be3573`)였어요.
- **원래 출발점**: 2026-08에 만든 정적 라인업 도구(Jekyll). 그 뒤 "축구방"이라는 이름의 팀 운영 앱으로 다시 만들었고(PR #1), 이름을 YEONMU FC로 통일했어요(PR #4). 옛 이름이 남은 곳은 §12 참고.

## 2. 운영 환경

| 서비스 | 식별 정보 | 메모 |
|---|---|---|
| GitHub | `u2mkst/lineup`, 기본 브랜치 `main` | 작업 브랜치는 `claude/sweet-ramanujan-emlki2`(병합될 때마다 `main`에서 다시 시작). PR #1~#5 모두 squash 병합 |
| Supabase | 프로젝트 이름 `chukgubang`(옛 이름, 바꿀 수 없음), ref `qommbqaanutaigklxcrp`, 리전 `ap-northeast-2` | DB·Auth·Storage·Edge Function. URL은 `https://<ref>.supabase.co` |
| Vercel | 팀 슬러그 `yhwings21-4601s-projects`, 팀 ID `team_Gys9lVxppa02IoJofGcov9fr`, 프로젝트 `lineup`(`prj_UaFsye1GOxoA1UhFklDlhumu3mq6`), 프레임워크 Vite | 도메인: **`ymfc.vercel.app`(대표)**, **`lineup-jade-xi.vercel.app`(선수 로그인 이메일 도메인이라 반드시 유지)** |
| Edge Function | `claim-player` v1(`verify_jwt=false`) | 소스: `supabase/functions/claim-player`. 배포된 코드가 저장소와 같은지 확인한 적은 없어요(§11) |
| 환경변수 | Vercel 프로젝트에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | publishable key는 브라우저에 들어가도 되는 키예요. service role 키는 Edge Function 런타임에만 있어요 |

**운영 배포 방법(지금까지)**: Vercel MCP의 `create_deployment`로 GitHub 커밋 SHA를 지정해 `target: production`으로 만들었어요(`gitSource: { type: 'github', org: 'u2mkst', repo: 'lineup', ref, sha }`). 푸시할 때 자동 배포가 켜져 있는지는 확인하지 않았어요(Vercel 대시보드 Settings → Git에서 확인). 배포 뒤에는 `get_deployment`로 `READY`와 별칭(`ymfc.vercel.app`, `lineup-jade-xi.vercel.app`)을 확인했어요.

**운영 DB 상태(2026-12-02 확인)**: 선수 26명, 경기 10개(모두 종료), 득점 기록 34행, 팀원 1명(관리자), 전술 2개, 게시글 0. 공개 스위치 `public_page / public_scorers / public_roster` 모두 `true`. 인스타그램 계정 `yeonmufc`, 유튜브 계정 `yeonmufc`. 사용자가 지정한 두 경기의 장소는 경기대학교로 넣었어요. 운영 DB의 `match_stats`에는 아직 옛 열 `played`·`assists`가 남아 있어요(기본값이 있어 앱은 정상).

## 3. 아키텍처

```
브라우저 (React 19 SPA, PWA)
 ├─ 홈페이지  /, /info/*     진짜 경로 → src/lib/sitePath.ts, 컴포넌트 src/components/PublicInfo.tsx + site/*
 ├─ 선수 앱   /#/…           해시 라우터 → src/lib/route.ts, src/App.tsx(TeamGate → TeamApp)
 └─ 관리자    /admin#/…      src/components/admin/*
        │ supabase-js (publishable key, 로그인 JWT)
        ▼
Supabase: Postgres(RLS) · Auth · Storage(player-media) · Edge Function(claim-player)
        ▲
Vercel 함수 api/youtube.ts · api/instagram.ts  (CDN 15분 캐시, 외부 사이트 읽기 전용)
```

- **한 앱, 세 얼굴**: `src/App.tsx`가 경로로 갈라요. `/admin*` → `AdminApp`, `/info*` → `PublicInfo`, 그 밖 → 서버가 있으면 `TeamGate`(로그아웃이면 홈페이지, 로그인 화면은 `/#/login`·초대·코드 링크일 때만), 서버가 없으면 `LocalApp`(이 기기 전용 전술 보드).
- **서버 접근은 `src/lib/cloud.ts`(+`media.ts`)에 모아 둠**. 오류는 `explain()`이 한국어 안내문으로 바꿔요. 상태는 zustand(`store.ts` 로컬 전술·명단, `auth.ts` 로그인, `teamData.ts` 경기·기록, `ratingsStore.ts` 비공개 능력치).
- **공개 데이터 경로**: 로그인 안 한 사람은 테이블을 못 읽고, `public_overview()`(SECURITY DEFINER, anon 실행 가능)가 골라 준 JSON만 받아요. 클라이언트 변환은 `cloud.ts`의 `fetchPublicOverview()`.
- **PWA**: `public/sw.js`(페이지는 네트워크 우선, `/assets/*`는 캐시 우선), `public/manifest.webmanifest`.
- **홈페이지 로딩**: `PublicInfo`가 `fetchPublicOverview()`를 한 번 불러 모든 탭이 공유해요. 응답 전에는 스켈레톤을 보여줘요(`loading = cloudEnabled && !data && !failed`).

## 4. 코드 지도

```
api/                      Vercel 서버리스 함수 (tsc 대상 아님, 단위 테스트가 import)
  youtube.ts              채널 RSS → 최신 영상 JSON
  instagram.ts            계정 공개 프로필 임베드 → 최신 게시물 6개 JSON
supabase/
  migrations/*.sql        스키마·RLS·공개 함수·스토리지 (파일명 순서대로 적용)
  functions/claim-player  선수 코드 가입 Edge Function (logic.ts는 테스트 가능한 순수 로직)
e2e/                      Playwright 브라우저 시나리오 + 가짜 Supabase 서버 (e2e/README.md)
docs/HANDOFF.md           이 문서
src/
  App.tsx, main.tsx       경로 분기, 진입점(fonts.css → styles.css)
  fonts.css, styles.css   폰트 선언 / 전체 스타일(한 파일, §7 디자인 규칙)
  types.ts                공용 타입(PublicOverview, PublicPlayer 포함)
  lib/
    cloud.ts              모든 서버 호출(명단·경기·투표·게시판·전술·코드·공개 설정·일괄 입력)
    media.ts, mediaPaths.ts, image.ts   사진·싸인 업로드(브라우저 리사이즈) / 경로 도우미 / 이미지 계산
    auth.ts, pending.ts, playerId.ts    로그인 상태 / 초대·설정 링크 기억 / 선수 아이디↔이메일
    route.ts, sitePath.ts   선수 앱 해시 라우터 / 홈페이지 경로 라우터
    social.ts, instagramPosts.ts        공식 채널 기본값·링크 / 예비 인스타 게시물 코드 파서
    dashboard.ts, stats.ts, matches.ts  시즌 요약·득점 순위 / 통계 / 경기 도우미
    bulkMatches.ts, bulkPlayers.ts, adminTodos.ts   일괄 입력 파서 / 관리자 할 일
    store.ts, sync.ts, teamData.ts, ratingsStore.ts, useAsync.ts   상태·동기화
    scene.ts, anim.ts, curve.ts, layout.ts, assign.ts, autofill.ts, ratings.ts, holder.ts   전술 보드·빠른 선발 계산
    render.ts, exporters.ts, kakao.ts, share.ts, matchLink.ts, validate.ts, pwa.ts, toast.ts, id.ts, roster.ts   내보내기·공유·검증 등
    __tests__/            단위 테스트(vitest)
  components/
    PublicInfo.tsx        홈페이지 셸(헤더·탭·홈 히어로·푸터)
    site/Chrome.tsx, Pages.tsx, Squad.tsx   홈페이지 부품 / 홈·일정·미디어 / 선수단·선수 페이지
    home/Media.tsx        유튜브·인스타그램 섹션
    admin/AdminApp.tsx, Sections.tsx, BulkMatches.tsx   관리자 페이지
    team/*                선수 전용 앱 화면(대시보드·일정·기록·전술·게시판·온보딩·인증·마법사)
    Editor.tsx, Pitch.tsx, Viewer.tsx 등   전술 보드 (서버 없이도 동작)
    ui.tsx                공용 UI(Loading=스켈레톤, DashboardSkeleton, Empty, Segmented, Stepper)
  data/                   기본 명단·포메이션·세트피스
```

## 5. 데이터 모델과 접근 제어

### 테이블 (모두 RLS 켜짐)

| 테이블 | 용도 | 읽기 / 쓰기 |
|---|---|---|
| `team` (싱글턴 1행) | 구단 이름, `public_page`, `intro`, `public_scorers`, `public_roster`, `instagram_handle`, `youtube_handle`, `instagram_posts[]` | 팀원 읽기 / 관리자 수정 |
| `team_secret` | 합류코드, 1회용 관리자 설정코드 | 관리자만 |
| `members` | 로그인 사용자 ↔ 역할(`admin`/`player`) ↔ 선수 연결 | 팀원 읽기 / 관리자 관리(본인은 탈퇴) |
| `players` | 번호(3자 이내, 유일)·이름(1~8자)·포지션·겸임·부상·출생연도 | 팀원 읽기 / 관리자 쓰기 |
| `player_codes` | 선수별 8자리 가입 코드 | 관리자만 |
| `player_ratings` | 감독 비공개 능력치 | 관리자만 |
| `player_media` | 선수 사진·싸인의 Storage 경로 | 팀원 읽기 / 관리자 쓰기 |
| `matches` | 일정·결과(`kind`: match/social/practice/other, 점수, 쿼터, POTM, 투표 마감) | 팀원 읽기 / 관리자 쓰기 |
| `match_stats` | 경기별 선수 득점(`goals`) | 팀원 읽기 / 관리자 쓰기 |
| `attendance` | 참석 투표 | 팀원 읽기 / 본인이 마감 전에만 쓰기, 관리자 삭제 |
| `posts`, `post_comments` | 게시판 | 팀원 |
| `tactics`, `tactic_comments` | 전술 서버 저장·공유·확인 | 본인/공개 전술 규칙 |
| `admins` | 관리자 보조 테이블 | 본인 행만 읽기 |

DB 체크 제약: 이름 ≤8자, 번호 ≤3자, 점수 0~99, 득점 ≤20 등(클라이언트 검증과 같아야 해요). 정책 이름 중 "… are public"은 옛 이름이고 실제 대상은 로그인한 팀원이에요(`pg_policies`로 확인함: anon에게 열린 테이블 정책은 없어요).

### 함수

- `public_overview()` — SECURITY DEFINER, anon·authenticated 실행 가능. 반환: `enabled`, `name`, `intro`, `record`(올해 전적), `results`(최대 60), `upcoming`(최대 12), `social`, 그리고 스위치가 켜진 경우만 `scorers`(최대 30)와 `squad`(선수별 이름·번호·포지션·올해 득점·득점 경기 기록·사진/싸인 경로). **새 필드를 추가할 때는 공개해도 되는 값인지부터 판단하세요.** 능력치·메모·투표·전술은 절대 넣지 않아요.
- `claim_admin`, `join_team`, `link_my_player`, `reissue_player_code`, `regenerate_join_code`, `set_nickname`, `is_admin`, `is_member`, `my_player_id` — 모두 SECURITY DEFINER. 새 함수는 `revoke … from public`, 필요한 역할에만 `grant`.
- 첫 관리자·설정코드 함수는 `where singleton`을 반드시 써요(§12 safeupdate).

### Storage

- 버킷 `player-media`: 공개 읽기, 2MB 제한, `image/jpeg·png·webp`만. **올리기·바꾸기·지우기·목록 조회는 관리자만**(`storage.objects` 정책 4개). 파일 이름에 무작위 값이 있어 주소를 모르면 못 찾아요.
- 경로 규칙: `<player_id>/photo-<무작위>.jpg`(큰 것 800px), `…-s.jpg`(작은 것 400px, 선수단 카드용), `<player_id>/signature-<무작위>.png`. 작은 사진 경로는 `mediaThumbPath()`로 계산해요(`x.jpg`→`x-s.jpg`).

### 마이그레이션과 운영 적용 상태

저장소 `supabase/migrations/`의 순서: `init_chukgubang` → `matches_attendance_comments` → `team_mode` → `player_ratings` → `player_codes` → `fix_safeupdate_where_clauses` → `public_page` → `goals_only` → `public_home_intro_scorers` → `social_channels` → `public_scorers_all` → `public_squad` → `player_media`.

- 운영 DB에는 `goals_only`**만 빼고** 모두 적용돼 있어요(`public_squad`와 `player_media`는 SQL을 두 번에 나눠 `public_squad`+`public_squad_overview`, `player_media_storage`+`public_overview_with_player_media`로 적용). 운영에는 저장소에 파일이 없는 `tune_matches_comments_policies`(20261018115953)도 있어요(§11).
- `goals_only`는 `match_stats.played/assists` 열을 지워요. 앱 코드는 이미 득점만 읽고 써서 적용 전후 모두 동작해요. 적용은 사용자 확인 후에.
- 마이그레이션을 추가하면 ① 저장소에 파일, ② 운영 DB에 같은 내용 적용, ③ `migrations.test.ts`(모든 UPDATE/DELETE에 WHERE) 통과.

## 6. 인증과 가입 흐름

- **역할**: 관리자 / 선수 두 가지. 스태프(감독 등)는 선수 프로필이 없는 관리자일 수 있고, 그래서 "나는 누구인가요?" 선택 화면은 없어요(내 프로필에서 나중에 연결).
- **첫 관리자**: 마이그레이션이 만든 1회용 `team_secret.admin_code` → 링크 `/#/setup/<코드>` → 이메일 가입 → 코드 입력 없이 관리자 → 설정 마법사. 관리자가 생기면 코드는 지워져요.
- **팀원(스태프) 합류**: 합류코드 `/#/join/<코드>`(재발급 가능).
- **선수 개인 코드**: 선수 추가 시 코드 자동 생성(트리거 `players_new_code`). 선수는 `/#/code/<코드>` 또는 "선수 코드로 시작하기" → 아이디·비밀번호 → **Edge Function `claim-player`**가 service role로 계정을 만들고(이메일 `<아이디>@lineup-jade-xi.vercel.app`, 메일은 보내지 않음) 자동 로그인. 코드는 1회용, 비밀번호 분실 시 관리자가 재설정 코드를 재발급.
- **`ID_DOMAIN`**은 `supabase/functions/claim-player/logic.ts`와 `src/lib/playerId.ts`에 같게 있고 테스트가 일치를 검사해요. **바꾸지 마세요.**
- 초대·설정·코드 링크의 코드는 `localStorage('chukgubang:pending')`에 기억돼 이메일 인증 후 돌아와도 이어져요.

## 7. 홈페이지 상세

- **라우팅**: 진짜 경로 `/info`, `/info/schedule`, `/info/squad`, `/info/squad/<등번호>`, `/info/media`. `parseSitePath()`/`navigateSite()`/`useSitePage()`(`sitePath.ts`). 탭 이동은 `history.pushState`(새로고침 없음, `SiteLink`가 일반 클릭만 가로채고 새 탭·복사는 그대로). `vercel.json`에 `/info`, `/info/(.*)` rewrite.
- **선수단 탭**은 `data.squad`가 있을 때만 보이고(스위치 `public_roster`), 로딩 중에는 자리를 잡아 레이아웃이 튀지 않게 해요. 선수 페이지의 URL 키는 **등번호**예요(번호를 바꾸면 주소도 바뀜).
- **사진·싸인**: 없으면 `Portrait`가 등번호 자리표시, 싸인은 점선 "SIGN" 박스. 있으면 `<img>`(카드는 작은 것, 선수 페이지는 큰 것, `loading=lazy`).
- **유튜브**(`api/youtube.ts`): 핸들 → 채널 페이지에서 채널 ID 추출 → RSS → JSON. 재생 전에는 iframe을 만들지 않아요(youtube-nocookie).
- **인스타그램**(`api/instagram.ts`): `https://www.instagram.com/<계정>/embed/` 페이지 안의 `contextJSON`(JSON 안의 JSON)에서 최신 게시물 6개를 파싱해 `{code, thumbnail, caption, takenAt, video}`로 돌려줘요. **비공식 방식이라 인스타그램이 막으면 깨져요.** 실패 시 클라이언트가 예비 목록(`team.instagram_posts`)을 공식 임베드 iframe으로, 그것도 없으면 링크 카드로 대체해요. 카드 제목은 캡션의 첫 줄(해시태그 제외). 이미지는 `referrerPolicy="no-referrer"`.
- **폰트**(`src/fonts.css`, jsDelivr): 본문 **Pretendard**(가변 1파일, 약 2MB), 제목·버튼·점수·숫자 **Paperozi**(Paperlogy), 이모지 **Mona12**. Mona12는 한글·영문 글자도 들어 있어서 그대로 쓰면 모든 글자가 픽셀체가 돼요 → `unicode-range`로 이모지 코드 영역에만 적용(✓ ✕ 같은 기호는 일반 글자). 쓰임새는 `styles.css` 맨 아래 `--font-body`/`--font-display`.
- **디자인 규칙**: 그라데이션 금지, 단색(네이비 `#0a1630`, 초록 `#0f8a3c`, 테두리 `#e4e8f0`), 홈페이지는 `.site` 아래 스타일. 스켈레톤은 `.sk`(깜빡이는 단색 블록), 모션 줄이기 설정 존중.
- **개인정보 정책**: 학생 이름·사진이 공개되는 기능(득점 순위, 선수단·개인 페이지)은 기본 꺼짐이고 관리자 설정 카드의 스위치로만 켜요. 운영은 사용자 요청으로 켜 둔 상태예요.

## 8. 관리자 페이지 (`/admin`)

메뉴 8개: 개요 / 팀원·권한 / 선수 관리 / **선수 사진·싸인** / 선수 코드 / 능력치(비공개) / 일정·기록 / 구단 설정(공개 홈페이지 카드·공식 채널 카드 포함). 접근 제어는 서버(RLS)가 하고 화면은 안내만 해요. `일정·기록`의 **지난 경기 일괄 입력**(`src/lib/bulkMatches.ts` 파서 + `cloud.importPastMatches`)은 "한 줄에 경기 하나(날짜 상대 점수 [장소] 득점 이름N …)"를 한 번에(전부 되거나 하나도 안 되게) 저장하고, 같은 날 같은 상대는 건너뛰어요. 기록 모델은 득점·POTM만이라 도움·출전은 무시해요.

## 9. 테스트

- **단위(vitest, 113개)**: `src/lib/__tests__/` — 라이브러리 로직, 통계, 일괄 입력 파서, 가입 Edge Function 로직(`claim.test.ts`), 유튜브·인스타 파서(`api/*.ts` import), 이미지 계획, 사이트 경로, **마이그레이션 정적 검사**(UPDATE/DELETE에 WHERE).
- **브라우저 e2e(Playwright, 15개 시나리오, 확인 항목 284개)**: `e2e/` — 인메모리 **가짜 Supabase 서버**(`e2e/fake-supabase.mjs`: REST·Auth·RPC·Storage·Edge Function을 흉내 내고 주요 RLS 규칙을 재현)에 가짜 `VITE_SUPABASE_*`로 만든 빌드를 붙여서 돌려요. 실행은 `bash e2e/run-all.sh`. 시나리오 표와 한계는 `e2e/README.md`.
- **e2e가 못 잡는 것**: 진짜 Supabase(실제 RLS·Storage 정책), 진짜 Vercel 함수, 진짜 인스타그램/유튜브 응답, jsDelivr 폰트(별도 확인함). 새 DB 정책·함수는 가짜 서버에도 같은 규칙을 넣어야 테스트가 의미가 있어요.
- 마지막 전체 실행: 단위 113 통과, e2e 15개 모두 통과, `tsc` 통과.

## 10. 작업 이력 (시간 순)

1. **출발**: 정적 라인업 도구(2026-08). 사용자가 Vercel 배포·누구나 접속(보호 끄기)·품질 향상을 요청해 React/Vite 앱으로 다시 만들고 Supabase를 붙였어요.
2. **PR #1 — 팀 운영 앱**: 일정·참석 투표·기록·시즌 통계·게시판·전술 공유·빠른 선발·PWA. 사용자가 "기능이 너무 불편하다, 토스처럼 쉽게"라고 해서 한 화면 한 질문 **온보딩 마법사**, **이메일 인증**, **선수 추가(한 명씩/붙여넣기)**, **감독 비공개 능력치 기반 빠른 선발**을 만들었어요. (이 사이 `main`에서는 기록 모델을 "득점 전용"으로 단순화하는 커밋들이 따로 들어갔어요.)
3. **PR #2 — 관리자 콘솔·개인 코드·공개 페이지**: `/admin` 분리 화면, **선수별 가입 코드 + 자동 로그인**(Edge Function), `/info` 공개 페이지(`public_overview()`), **지난 경기 일괄 입력**, 팀 엠블럼, 도메인(`ymfc.vercel.app` 1순위), 스태프는 선수 선택 화면 생략. 사용자가 준 구단 자료 파일로 **실제 선수·경기·득점 데이터를 운영 DB에 직접 입력**했어요. 첫 관리자 설정 시 `UPDATE requires a WHERE clause` 오류를 고쳤어요(§12).
4. **PR #3 — 홈페이지가 첫 화면**: 로그아웃 방문자에게 `/`가 홈페이지, 유튜브 최신 영상(`api/youtube.ts`), 인스타그램은 관리자가 고른 게시물 공식 임베드. 사용자가 bluewings.kr을 참고하라고 했지만 이 환경에서 그 사이트가 열리지 않아, 일반적인 구단 사이트 구성(상단 메뉴·스코어보드·매치 센터)으로 만들었어요.
5. **PR #4 — 이름·득점·디자인**: 이름 **YEONMU FC**로 통일, 홈페이지 **TOP SCORERS**(득점 순위, 운영에서 켬), **그라데이션 제거**(단색), **스켈레톤 로딩**, 인스타 계정을 `@yeonmufc`로.
6. **PR #5 — 탭·선수 페이지·사진·인스타 카드·폰트**: 홈페이지를 **홈/일정·결과/선수단/미디어 탭**으로, 선수 개인 페이지, **사진·싸인 올리기**(Storage `player-media`, 운영 적용), 인스타그램을 **사진·제목·날짜 카드**(`api/instagram.ts`, 운영 서버에서 동작 확인), 폰트(Pretendard·Paperozi·Mona12).
7. **이 문서 작업**: `docs/HANDOFF.md`, `AGENTS.md`, `e2e/`(임시 폴더에 있던 테스트를 저장소로), README 전면 정리, 주석·죽은 코드 정리(`VITE_YOUTUBE_CHANNEL_ID`/`uploadsEmbed` 제거), `package.json` 이름 `yeonmu-fc`.

## 11. 알려진 이슈 · 위험 · 다음 할 일

우선순위 높은 순:

1. **사진 업로드는 운영에서 한 번도 실행해 보지 못했어요.** 가짜 서버 테스트와 DB 정책 확인만 했어요. 관리자로 로그인해 사진 한 장을 올려 보고(업로드 → 선수단 카드·개인 페이지 표시 → 삭제), 실패하면 Storage 정책(`storage.objects`의 관리자 select/insert/update/delete)과 버킷 MIME·용량 제한부터 보세요.
2. **학생 이름·사진 공개**: 동의 절차는 사용자 몫이에요. 인스타그램 카드에는 선수 이름·학교·학년·반이 적힌 게시물(계약 연장 카드)이 보일 수 있어요. 빼고 싶으면 `api/instagram.ts`에서 특정 게시물/캡션을 거르는 규칙이나 관리자 "숨길 게시물" 설정이 필요해요(사용자에게 먼저 물어보세요).
3. **인스타그램 자동 불러오기는 비공식**이에요(프로필 임베드 페이지 파싱). 막히면 예비 목록 → 링크 카드로 내려가요. 이미지 주소는 서명돼 며칠 뒤 만료돼요(`s-maxage=900, stale-while-revalidate=86400`이라 최악의 경우 최대 하루 묵은 응답이 나가요). 이미지를 자체 함수로 중계하거나 캐싱하는 개선을 고려할 수 있어요.
4. **저장소에 없는 운영 마이그레이션** `tune_matches_comments_policies`: 운영 DB에는 있는데 저장소 파일이 없어요. 내용이 `matches_attendance_comments`나 `team_mode`에 이미 반영됐는지 비교하고 없으면 파일로 복원하세요(새 프로젝트에 `migrations/*.sql`만 적용했을 때 정책이 다를 수 있어요).
5. **`claim-player` 배포본 확인**: 운영에는 v1(2026-11-24 생성)이 있어요. 저장소 `supabase/functions/claim-player`와 같은지 `get_edge_function`으로 비교하세요.
6. **Supabase 보안 점검(advisors) 경고**: ① `public_overview()` anon 실행 가능(의도됨), ② 로그인 사용자 실행 가능한 SECURITY DEFINER 함수 10개(대부분 의도된 RPC), ③ **Auth의 "유출 비밀번호 보호"가 꺼져 있어요**(대시보드 Authentication에서 켜는 것을 권장). anon 역할에는 Supabase 기본 테이블 권한(TRUNCATE 포함)이 있지만 RLS가 행 접근을 막고 PostgREST는 TRUNCATE를 노출하지 않아요. 원하면 anon 권한을 줄이는 하드닝을 해도 돼요.
7. **폰트 용량**: Pretendard 가변 파일이 약 2MB라 첫 방문(특히 모바일 데이터)에서 무거울 수 있어요(`font-display: swap`이라 글자는 먼저 보여요). 자체 호스팅·서브셋·`<link rel="preload">`, 서비스 워커의 폰트 캐시를 검토할 수 있어요. 오프라인이면 시스템 폰트로 보여요.
8. **미적용 정리 마이그레이션** `goals_only`(§5). 적용하려면 사용자 확인 후 운영 DB에 실행하고 `fake` 서버·테스트에서 `played/assists` 흔적이 없는지 확인.
9. **옛 이름 흔적(의도적으로 남김)**: `localStorage` 키 `chukgubang:*`(`pending`, `v1`, `theme`, `install-seen`), 서비스 워커 캐시 이름 `chukgubang-v3`, 백업 JSON의 `app: 'chukgubang'`, Supabase 프로젝트 이름, 마이그레이션 파일명 `init_chukgubang`. 바꾸면 사용자 기기의 저장 데이터가 사라지거나 호환이 깨져요. 필요하면 "옛 키 읽고 새 키로 옮기는" 마이그레이션 코드를 같이 넣으세요.
10. **기능 아이디어(사용자가 관심 보인 방향)**: 사진을 선수 앱(명단·프로필)에도 표시, 선수 페이지에 싸인 확대, 일정·결과 월별 그룹, 경기별 상세 페이지(공개), 갤러리. 사용자는 "우리만의 기능"에 관심이 있지만 추천한 것들에 "다 별로"라고 했으니, 새 기능은 먼저 짧게 제안하고 방향을 확인하세요.

## 12. 겪은 함정 모음 (같은 실수 방지)

- **`UPDATE requires a WHERE clause`**: Supabase(safeupdate)는 WHERE 없는 UPDATE/DELETE를 거부해요. 인메모리 가짜 서버는 안 막아서 테스트를 통과해 버려요 → `migrations.test.ts`가 SQL 자체를 검사해요. 싱글턴 테이블은 `where singleton`.
- **CSS 클래스 충돌**: 선수 앱의 `.page-head`(고정 헤더), `.scorers li`, `.empty` 등이 홈페이지의 새 클래스와 겹쳐 화면이 깨졌어요(→ 홈페이지는 `.site-title`, `.scorer-card`로). 새 클래스는 `grep -n` 먼저.
- **마이그레이션 테스트가 Node 타입을 끌어와 빌드가 깨짐** → `import.meta.glob(..., { query: '?raw' })` 사용.
- **`main`과의 충돌**: 기록 모델을 득점 전용으로 바꾼 `main` 변경과 겹쳐 `Admin.tsx`·`cloud.ts`에서 충돌(닫는 중괄호 유실)이 났었어요. 병합 후 `tsc`와 전체 테스트로 확인하세요.
- **e2e 환경**: 프리뷰 서버가 죽었거나 **가짜 환경변수 없이 빌드한 `dist`**를 서빙하면 e2e가 줄줄이 타임아웃돼요(→ `run-all.sh`가 매번 다시 빌드·재시작). 전체 페이지 스크린샷은 sticky 헤더가 겹쳐 보여도 실제 버그가 아니에요. Playwright의 `getByLabel`은 `aria-label`과 연결된 `<label>`을 모두 찾아 중복될 수 있어요(→ `aria-label`은 `input`에).
- **테스트 기대값은 직접 계산**: 시간대(KST/UTC)로 날짜가 하루 어긋나고, 4:5 크롭 계산·"확대하지 않음" 규칙을 잘못 기대한 적이 있었어요.
- **sandbox 네트워크**: 개발 샌드박스는 외부 호스트가 기본 차단이에요. 인스타그램·jsDelivr 확인을 위해 환경 설정에 `www.instagram.com`, `cdn.jsdelivr.net`을 허용했어요(사용자 승인). GitHub는 REST `gh api`만 되고 **브랜치 삭제 같은 일부 쓰기는 프록시가 막아요**(사용자가 웹에서 직접 지움).
- **공식 임베드·외부 사이트 확인 불가**: 이 환경에서 운영 사이트의 실제 화면을 열어 보지 못했어요(로컬 브라우저 + 운영 API 응답까지만 검증). 시각 확인은 사용자 몫으로 남아 있어요.

## 13. 일하는 방식 (사용자와의 약속)

- **언어**: 사용자는 한국어로 짧게 지시해요. 답은 한국어로, 결과 중심으로, 확인 못 한 것은 솔직하게 말하기.
- **PR·병합**: 사용자가 "병합해"라고 할 때만 PR을 만들고 squash 병합해요(PR 본문은 한국어: 요약/변경/머지 전 확인/검증). 그 전에는 작업 브랜치에 푸시하고 필요하면 운영 배포까지 하되 "main에는 아직 합치지 않았다"고 알려요. 병합 뒤에는 작업 브랜치를 최신 `main`에서 다시 시작해요(이미 병합된 이력이면 `--force-with-lease`).
- **운영 DB 변경**: 저장소 마이그레이션 파일 + 운영 적용을 같이. 공개 필드는 신중히. 적용 뒤 `public_overview()`를 직접 호출해 응답 필드를 확인하세요.
- **배포 검증**: `READY`와 별칭 확인, 공개 API는 `web_fetch_vercel_url`로 호출해 응답 확인.
- **되돌리기 어려운 일**(운영 DB 삭제·스키마 파괴, 도메인 변경, 계정 도메인 변경)은 먼저 사용자에게 확인.
