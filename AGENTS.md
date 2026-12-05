# AGENTS.md

수원연무중 U13 축구부 **YEONMU FC**의 공식 홈페이지 + 선수 전용 구단 운영 앱 저장소예요. 자세한 배경과 지금까지의 작업은 [`docs/HANDOFF.md`](docs/HANDOFF.md), 기능 설명은 [`README.md`](README.md)를 보세요.

## 반드시 지킬 것

- **사용자와는 한국어로 대화**하고, 화면 문구도 한국어(존댓말 "~해요" 체)로 써요. 코드·식별자·주석은 영어, 사용자에게 보이는 글자는 한국어예요.
- **개인정보**: 학생(미성년) 이름·사진·학교·학년은 문서·커밋·외부 요청에 쓰지 마세요. 키·비밀번호·이메일도 커밋하지 않아요. 브라우저에 들어가는 키는 publishable key뿐이에요.
- **사용자가 요청하지 않으면 PR을 만들거나 `main`에 합치지 않아요.** 사용자가 "병합해"라고 하면 PR을 만들어 squash 병합해요. 그 전까지는 작업 브랜치에 푸시하고 "main에는 아직 합치지 않았다"고 알려요.
- **운영 DB(Supabase)·운영 배포(Vercel)를 바꾸는 일은 되돌리기 어려워요.** 마이그레이션 파일을 저장소에 먼저 두고, 같은 내용을 운영 DB에 적용하세요. `public_overview()` 같은 공개 함수에는 공개해도 되는 필드만 추가하세요.
- **로그인 이메일 도메인 `lineup-jade-xi.vercel.app`(`ID_DOMAIN`)은 바꾸지 마세요.** 기존 선수 계정이 모두 로그인되지 않게 돼요. Vercel 프로젝트에 이 주소도 계속 연결해 둬야 해요.
- `localStorage` 키 접두사 `chukgubang:`(옛 이름)은 일부러 그대로예요. 바꾸면 사용자 기기의 저장 데이터가 사라져요.
- 실제 쓰는 DB 열을 지우는 `20261201000000_goals_only.sql`은 아직 운영에 적용하지 않았어요. 사용자 확인 없이 적용하지 마세요.

## 명령어

```bash
npm install
npm run dev          # 개발 서버
npm test             # 단위 테스트(vitest, 약 113개)
npm run build        # tsc --noEmit(src만) + vite build
bash e2e/run-all.sh  # 브라우저 시나리오 15개(가짜 Supabase). Playwright와 Chromium 필요: e2e/README.md
```

변경 후에는 `npx tsc --noEmit`, `npm test`, 관련 e2e 시나리오를 돌려서 통과를 확인한 뒤 커밋하세요. `api/*.ts`는 `tsc`에 포함되지 않지만(`tsconfig.json`의 include는 `src`) 단위 테스트가 import해서 검사해요.

## 코드 규칙 요약

- 스택: React 19 + Vite + TypeScript(strict, 사용 안 하는 변수 금지) + zustand + supabase-js. 라우터는 직접 만든 가벼운 것: 선수 앱은 해시(`src/lib/route.ts`), 홈페이지는 진짜 경로(`src/lib/sitePath.ts`, `vercel.json` rewrite).
- **서버 접근은 `src/lib/cloud.ts`(그리고 `media.ts`)에만** 두고, 화면 컴포넌트는 거기서 불러 써요. 서버 오류 문구는 `explain()`을 거쳐 한국어로 바꿔요.
- 모든 접근 제어는 **RLS**가 맡아요. 화면에서 숨기는 것은 보안이 아니에요. 새 테이블은 RLS를 켜고 정책을 같은 마이그레이션에 넣으세요.
- Supabase는 `WHERE` 없는 `UPDATE`/`DELETE`를 막아요(`safeupdate`). `migrations.test.ts`가 새 SQL에서 이를 검사해요.
- 디자인: **그라데이션 금지**, 단색(네이비 `#0a1630`, 초록 `#0f8a3c`). 로딩은 스피너 대신 스켈레톤(`.sk*` 클래스, `Loading`·`DashboardSkeleton`). 폰트는 `src/fonts.css`.
- CSS 클래스 이름이 앱의 기존 클래스와 **충돌하기 쉬워요**(예: `.page-head`, `.scorers`는 선수 앱이 이미 써요). 새 클래스는 `grep`으로 먼저 확인하고, 홈페이지는 `.site …` 아래에 두세요.
- 테스트의 기대값은 코드를 읽고 직접 계산해서 쓰세요(날짜·시간대·반올림에서 틀리기 쉬워요).
