# <img src="public/favicon.svg" alt="" width="36" align="top"> 카드 혜택 트래커

국내 신용·체크카드 1,450여 장을 둘러보고, 내 지출 패턴에 맞는 카드를 추천받는 웹앱입니다.
회원가입이나 서버 없이 브라우저에서만 동작하며, 입력한 정보는 내 기기에만 저장됩니다.

**👉 [사이트 바로 가기](https://card-recommend-weld.vercel.app/)**

![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)

![카드 혜택 트래커 - 카드 갤러리와 추천 결과 화면](public/og-image.png)

---

## 무엇을 할 수 있나요?

### 1. 카드 둘러보기
카드 이름·카드사로 검색하고, 혜택 카테고리·연회비 상한·전월실적 조건으로 좁혀 볼 수 있습니다.
연회비 낮은순, 혜택 많은 순 등으로 정렬할 수 있고, 적용 중인 조건은 칩으로 하나씩 해제합니다.

![고급 필터](docs/images/gallery-filters.webp)

### 2. 카드 비교
최대 3장을 골라 연회비, 연간 예상 순혜택, 연회비를 되찾는 시점, 카테고리별 혜택률을 한 표로 비교합니다.
비교표는 링크로 공유하거나 인쇄·PDF로 저장할 수 있고, 비교함에 고른 카드는 새로고침해도 남아 있습니다.

![카드 비교 (다크 모드)](docs/images/compare.webp)

### 3. 내 카드 관리
가진 카드나 관심 카드를 담으면 연회비 합계, 연간 예상 혜택, 전월실적 달성 여부를 한눈에 보여 줍니다.
카드마다 유지·해지 판단과 연회비 청구일 알림을 확인할 수 있습니다.
- **이번 달 결제 가이드**: 시뮬레이터 지출(없으면 최근 지출 기록 평균)을 가진 카드들로 어떻게 나눠 결제하면 혜택이 가장 큰지, 카드별 실적까지 남은 금액과 한 카드로만 쓸 때보다 얼마나 더 받는지 알려 줍니다.
- **연회비 갱신 점검**: 연회비가 있는 카드를 청구일이 가까운 순으로 모아, 최근 지출 기록(없으면 시뮬레이터 지출)의 카테고리 비율로 혜택을 계산해 유지·교체·해지 중 무엇이 나은지와 같은 지출로 더 많이 받는 카드를 알려 줍니다.
- **카드 정보 변경 알림**: 카탈로그가 갱신되어 담아 둔 카드의 연회비·혜택·실적 기준이 바뀌거나 단종되면 내 카드 화면과 탭에 알려 줍니다. 처음 담았을 때 정보는 이 브라우저에만 저장됩니다.
- **캘린더 내보내기**: 연회비 청구일(매년, 30일·7일 전 알림)과 실적 마감일(매월 말일)을 캘린더 파일(.ics)로 내려받아 구글·애플 캘린더 등에 넣을 수 있습니다.
- 카탈로그에 없는 카드나 실적 구간별 혜택을 정확히 아는 카드는 **직접 등록**할 수 있습니다.
- 내 카드 목록은 JSON 파일로 백업하고 다시 불러올 수 있습니다.

![내 카드](docs/images/my-cards.webp)

### 4. 혜택 시뮬레이터
카테고리별 월 지출을 입력하거나 "직장인 통근러" 같은 프리셋을 고르면, 순혜택(혜택 − 월 환산 연회비)이 큰 카드 순으로 바로 추천합니다.
- 내 카드 중에서, 또는 전체 카드 중에서 추천받을 수 있습니다.
- 카테고리별 최적 카드 조합, 지금 쓰는 카드를 바꿨을 때의 손익, 월별 지출 기록과 추이를 볼 수 있습니다.
- 월별 지출 기록은 엑셀에서 바로 열리는 CSV 파일로 내려받을 수 있습니다.
- 지출 설정은 링크로 공유할 수 있습니다(기본은 금액 대신 비율).

![혜택 시뮬레이터](docs/images/simulator.webp)

### 5. 지출 내역 가져오기
카드사 엑셀·CSV 명세서, 결제 문자, 영수증 사진에서 지출을 읽어 카테고리별로 자동 분류합니다.
결과 표에서 고치거나 지운 뒤 시뮬레이터에 반영할 수 있고, 환불·취소 건은 자동으로 빼서 계산합니다.
- Gemini API Key를 등록하면 AI로 더 정확하게 분석합니다. 키는 브라우저에만 저장되고 Gemini 호출에만 쓰입니다.
- 키가 없어도 기본 규칙으로 분석하며, 체험용 데모로 바로 써 볼 수 있습니다.

<p align="center"><img src="docs/images/importer.webp" alt="지출 내역 가져오기" width="600"></p>

### 모바일·다크 모드
모바일에서는 하단 탭바로 이동하고, 라이트·다크·시스템 테마를 고를 수 있습니다.
설치형 앱(PWA)으로 쓸 수 있고 오프라인에서도 열립니다.

<p align="center"><img src="docs/images/mobile.webp" alt="모바일 화면 (라이트 / 다크)" width="600"></p>

---

## 시작하기
```bash
npm install
npm run dev             # 개발 서버
```

| 명령 | 설명 |
|---|---|
| `npm run build` | 타입 검사 + 프로덕션 빌드 |
| `npm test` | 테스트 실행 (`npm run test:coverage`로 커버리지) |
| `npm run test:e2e` | 실제 브라우저로 주요 흐름 검사 (빌드 후 실행, 처음엔 `npx playwright install chromium`) |
| `npm run check:budget` | 빌드 결과가 번들 크기 예산(`bundle-budget.json`)을 넘는지 검사 |
| `npm run lint` / `npm run lint:a11y` | 정적 분석 / 웹 접근성 검사 |
| `npm run fetch:catalog` | 카드 카탈로그 수집·갱신 |

---

## 더 알아보기

<details>
<summary><b>폴더 구조</b></summary>

```text
card-recommend/
├── data/
│   ├── categories.json        # 지출 카테고리 정의
│   └── catalog/               # 수집한 전체 카드 데이터 (cards-catalog.json)
├── src/
│   ├── App.tsx                # 탭 전환 (카드 갤러리 / 내 카드 / 혜택 시뮬레이터)
│   ├── features/              # 화면별 기능
│   │   ├── gallery/           # 카드 갤러리: 검색·필터, 카드 비교
│   │   ├── my-cards/          # 내 카드: 실적·연회비 관리, 백업, 직접 등록
│   │   └── simulator/         # 혜택 시뮬레이터 (+ importer/: 지출 내역 가져오기)
│   ├── components/            # 여러 화면이 함께 쓰는 UI
│   ├── contexts/              # 전역 상태 (테마, 알림, Gemini API Key)
│   ├── hooks/                 # 범용 훅
│   ├── lib/                   # 화면과 분리된 계산·데이터 로직
│   │   ├── catalog/           # 카탈로그 로드·검색, 혜택 요약 해석
│   │   ├── benefits/          # 혜택 계산, 추천, 교체 손익
│   │   ├── my-cards/          # 내 카드 저장·백업, 실적·연회비
│   │   ├── spending/          # 지출 프로필·프리셋·월별 기록
│   │   ├── importer/          # 지출 파서 (텍스트/CSV/엑셀/영수증)
│   │   └── share/             # 링크 공유
│   └── types/
├── tests/                     # src와 같은 폴더 구조
└── scripts/fetchCardCatalog.ts
```
</details>

<details>
<summary><b>추천은 어떻게 계산하나요?</b></summary>

- 모든 화면은 `data/catalog/cards-catalog.json`(카드고릴라에서 수집한 카탈로그)을 기준으로 동작합니다.
- 카탈로그의 혜택 요약 문장을 키워드로 해석해 카테고리별 할인·적립률로 바꾼 뒤(`src/lib/catalog/cardConverter.ts`), 입력한 지출에 적용해 순혜택을 계산합니다.
- 카드마다 수집한 **전월실적 기준**에 못 미치면 혜택을 0원으로 보고, 실적 구간별 **월 통합 한도**와 혜택별 **월 한도**를 적용합니다. 한도를 찾지 못한 혜택은 카테고리마다 월 1만원으로 가정합니다.
- **브랜드 한정 혜택**("스타벅스 50%", "CGV 3,000원" 등)은 그 브랜드에서 쓴 돈에만 적용합니다. 시뮬레이터의 "브랜드별 지출"에 입력하거나 결제 내역을 가져오면 그 금액을 쓰고, 비워 두면 카테고리 지출의 30%로 추정합니다. 같은 카드에 "커피 10%"처럼 카테고리 전체 혜택도 있으면 브랜드 지출과 나머지에 나눠 적용합니다.
- **단종 카드**는 "전체 카드 중 추천"과 질문형 추천에서 빼고, 갤러리에서는 기본으로 숨깁니다(이미 가진 카드는 내 카드에서 계속 비교할 수 있습니다).
- **가입 대상이 한정된 카드**(나라사랑·국민행복·학생증·개인사업자·경차전용)는 "전체 카드 추천", 카드 조합, 교체 제안에서 빼고 갤러리에 "대상 한정"으로 표시합니다.
- 2~3장 카드 조합도 단일 카드와 같은 계산(실적 구간, 카테고리 한도, 월 통합 한도)을 쓰고, 한 카드에 혜택이 몰려 한도를 넘으면 카테고리를 다른 카드로 옮겨 배분을 다듬습니다.
- 해외에서만 쓰는 혜택은 국내 지출 기준 계산에서 뺍니다. 환율 우대·수수료 면제·소득공제처럼 지출에 붙지 않는 혜택, 해마다 또는 한 번만 받는 혜택(연간 캐시백, 웰컴 캐시백), 특정 간편결제로 결제할 때만 주는 혜택도 월 혜택 계산에 넣지 않습니다.
- "1만 5천원 할인"처럼 정액으로 적은 혜택은 카테고리별 기준 금액에 대한 비율로 바꿔 계산합니다.
- 교육·관리비·놀이공원처럼 시뮬레이터에 없는 업종 혜택만 있는 카드나, 구간마다 할인율이 달라지는 경우는 혜택 요약 문장만으로 계산하기 어렵습니다. 정확히 반영하려면 **내 카드 → 카드 직접 등록**을 사용하세요.
</details>

<details>
<summary><b>카드 카탈로그 수집</b></summary>

`scripts/fetchCardCatalog.ts`는 카드고릴라에서 카드마다 두 곳을 읽어 `data/catalog/cards-catalog.json`에 저장합니다.
- 상세 페이지의 구조화 데이터(`application/ld+json`): 카드명·카드사·연회비·이미지·혜택 요약
- 상세 페이지가 쓰는 카드 API: 전월실적 기준·단종 여부·구간별 통합 한도·혜택별 월 한도 (해석 규칙: `src/lib/catalog/cardLimitParser.ts`)

```bash
npm run fetch:catalog                                    # 전체 수집
npm run fetch:catalog -- --limit=50                      # 개수 제한 (테스트용)
npm run fetch:catalog -- --api-cache=.cache/card-api     # API 응답을 저장해 두고 재사용
npm run fetch:catalog -- --limits-only --api-cache=.cache/card-api  # 해석 규칙만 고쳤을 때: 요청 없이 실적·한도만 다시 만들기
```
- 요청 사이에 0.3초 간격을 둡니다. 카드고릴라 이용약관과 robots.txt를 주기적으로 확인하고 과도한 요청은 피해 주세요.
</details>

<details>
<summary><b>디자인 시스템</b></summary>

- "지갑과 계산기" 콘셉트: 화면은 차분한 중성 톤으로 두고, 색은 카드 이미지와 금액의 의미(이득·비용)에만 씁니다.
- 색은 `src/index.css`의 의미 토큰(`bg-surface`, `text-ink`, `text-gain`, `text-cost` 등)으로 지정하며, 라이트/다크는 CSS 변수 값만 바뀝니다.
- 글꼴은 Pretendard Variable(자체 호스팅), 금액에는 고정폭 숫자(`.num`)를 씁니다.
- 본문 대비 17:1, 보조 텍스트 5:1 이상이며 `prefers-reduced-motion`과 키보드 포커스 표시를 지원합니다. → [접근성 점검 보고서](docs/accessibility-scanner-report.md)
</details>

<details>
<summary><b>성능 최적화</b></summary>

- 카탈로그·외부 라이브러리를 별도 파일로 나누고, 화면과 무거운 기능(명세서 파서 등)은 필요할 때만 불러옵니다.
- 빌드할 때 카탈로그에서 쓰지 않는 값을 빼 카탈로그 파일을 29% 줄였습니다(gzip 93kB → 77kB).
- 검색 입력 디바운스(300ms), 화면 밖 카드 렌더링 생략(`content-visibility`), 무한 스크롤, 카드 타일 리렌더 방지를 적용했습니다.

→ [성능 최적화 보고서](docs/performance-optimization.md)
</details>

<details>
<summary><b>보안</b></summary>

- 서버가 없고 모든 데이터는 브라우저 저장소에만 보관됩니다.
- CSP 등 보안 헤더를 적용했고, Gemini API Key는 기본적으로 탭을 닫으면 지워지는 sessionStorage에 저장합니다. → [Gemini API Key 보안 검토](docs/gemini-api-key-security-review.md)
- npm(11+)은 의존성의 install 스크립트를 기본 차단하고, `npm approve-scripts`로 승인한 패키지만 `package.json`의 `allowScripts`에 올려 실행을 허용합니다. 현재 `esbuild`만 승인되어 있으며, 그 postinstall은 플랫폼에 맞는 `@esbuild/*` 바이너리 패키지를 고르는 용도일 뿐 임의 코드를 내려받지 않습니다.
</details>

<details>
<summary><b>협업 규칙</b></summary>

- `main`에 직접 커밋하지 않고 `BE-전기헌-(작업명)` 브랜치에서 작업한 뒤 머지합니다.
- 커밋 메시지는 `feat:`, `fix:`, `refactor:`, `docs:` 등 Conventional Commits 형식을 따릅니다.
</details>
