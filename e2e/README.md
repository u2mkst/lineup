# 브라우저 시나리오 (Playwright + 가짜 Supabase)

실제 서버 없이 앱 전체를 브라우저로 돌려 보는 점검이에요. 각 파일은 독립 스크립트이고, 끝에 `PASS/FAIL` 줄과 `ALL PASS(ED)`/`N FAILED`를 출력해요(종료 코드도 맞춰요).

## 구성

| 파일 | 역할 |
|---|---|
| `fake-supabase.mjs` | 인메모리 가짜 Supabase. REST(테이블·`on_conflict` upsert)·Auth·RPC(`public_overview` 등)·Storage(`player-media`)·Edge Function `claim-player`(진짜 `logic.ts`를 import)를 흉내 내고 RLS 규칙을 재현해요(`allowed()`/`readable()`). 시나리오끼리 데이터를 공유하려면 `installFake(ctx, HOST, 이전상태)`처럼 상태를 넘겨요 |
| `flow.mjs` | 가입·로그인·설정 마법사 건너뛰기 같은 화면 도우미 |
| `pw.mjs` | Playwright·Chromium 위치 설정(`PLAYWRIGHT_ENTRY`, `CHROMIUM_PATH`)과 스크린샷 폴더 |
| `run-all.sh` | 빌드 → 프리뷰 서버 → 전체 실행 → 요약 |

## 실행

필요한 것: Node 22.18+(가짜 서버가 `supabase/functions/claim-player/logic.ts`를 그대로 import해요), Playwright와 Chromium.
저장소에 Playwright가 없으면 `PLAYWRIGHT_ENTRY`(예: `/path/to/node_modules/playwright/index.mjs`)와 `CHROMIUM_PATH`를 지정하거나 `npm i -D playwright`를 하세요. 기본값은 클라우드 샌드박스의 미리 설치된 경로예요.

```bash
bash e2e/run-all.sh            # 전체
bash e2e/run-all.sh 08 13      # 번호로 골라서
```

수동으로 하려면: 가짜 환경변수로 빌드하고 `4173` 포트에서 프리뷰를 띄운 뒤 시나리오를 실행해요.

```bash
VITE_SUPABASE_URL=https://fake.supabase.test VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fake npm run build
./node_modules/.bin/vite preview --port 4173 --strictPort &
node e2e/13-site-tabs-and-squad.mjs        # 스크린샷은 e2e/out(또는 첫 인자 폴더)에 저장
```

`00-local-mode`만 Supabase 환경변수 **없이** 만든 빌드가 필요해요(서버 없는 개인 전술 보드 모드).
**가짜 환경변수 없이 만든 빌드를 서빙하면 나머지 시나리오가 줄줄이 타임아웃돼요.**

## 시나리오

| # | 내용 |
|---|---|
| 00 | 서버 없는 로컬 모드: 전술 보드, 실행 취소/다시 실행 |
| 01 | 방문자는 공개 홈페이지만, 잘못된 합류코드 거부, 설정 코드로 첫 관리자 |
| 02 | 스태프의 전술 자동 저장(비공개)과 팀 공유 |
| 03 | 온보딩 마법사: 이메일·비밀번호 규칙, 설정 링크, 선수 한 명씩 추가 |
| 04 | 선수 추가(한 명씩/붙여넣기, 번호 추천·중복), 비공개 능력치 |
| 05 | 선수 앱 홈 대시보드: 시즌 요약, 득점 탭, 소셜 카드 |
| 06 | `/admin` 콘솔: 사이드바 8개 메뉴, 개요 할 일, 접근 제어 |
| 07 | 선수 개인 코드 가입·자동 로그인·재발급·재설정 |
| 08 | 공개 홈페이지의 데이터 범위(비공개 정보가 안 새는지), 스위치 on/off, 소개글 |
| 09 | 지난 경기 일괄 입력(미리보기·중복 건너뛰기·득점자 이름 해석) |
| 10 | 유튜브 최신 영상·인스타 예비 임베드·실패 시 대체 카드 |
| 11 | 서버 응답 전 스켈레톤과 응답 후 교체 |
| 12 | 인스타그램 사진 카드(`/api/instagram`), 실패 시 예비 임베드, 스켈레톤 |
| 13 | 홈페이지 탭·선수단 페이지·선수 개인 페이지·공개 스위치·뒤로 가기 |
| 14 | 선수 사진·싸인 업로드(4:5 크롭 크기)·교체 시 옛 파일 삭제·삭제·권한 |

## 한계와 주의

- 가짜 서버는 **실제 Postgres/RLS가 아니에요.** 새 테이블·정책·RPC를 만들면 `fake-supabase.mjs`에도 같은 규칙을 넣어야 해요. 실제 SQL 문법은 단위 테스트의 `migrations.test.ts`(WHERE 검사)와 운영 적용 뒤 직접 호출로 확인하세요.
- 유튜브·인스타그램·폰트(jsDelivr) 같은 외부 요청은 시나리오 안에서 가로채 가짜 응답을 줘요(폰트는 막혀도 시스템 글꼴로 대체돼 통과해요).
- 시나리오는 화면 문구(한국어)로 요소를 찾아요. 문구를 바꾸면 해당 시나리오의 기대 문구도 같이 바꿔야 해요.
