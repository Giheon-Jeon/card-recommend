# 카탈로그 검색 및 렌더링 성능 최적화 보고서 (#23)

## 1. 최적화 배경 및 목표
- **문제 인식**: 
  - 카드 갤러리(`CatalogGallery.tsx`)가 약 1,400장의 카드를 담은 768KB 크기의 전체 카탈로그 JSON(`cards-catalog.json`)을 메인 번들에 직접 포함하여, 초기 JS 파일 크기가 **953.05 kB**에 달하고 Vite의 `500 kB chunk warning`이 발생했습니다.
  - 검색어 입력마다 디바운스 없이 전체 1,400여 개 카드 배열을 매 키 입력마다 필터링하여 저사양 기기에서 입력 지연 및 프레임 드롭이 우려되었습니다.
  - 많은 수의 카드 타일이 DOM에 누적될 경우 브라우저 렌더링(Layout/Paint) 성능이 저하될 수 있었습니다.
- **최적화 목표**:
  1. 검색 입력 디바운스 적용으로 실시간 타이핑 성능 및 필터링 부하 개선
  2. Vite Rollup 청크 분할(`manualChunks`) 및 `React.lazy` 지연 로딩을 통한 초기 번들 크기 최소화
  3. 목록 렌더링 가상화(Virtualization) 방안 검토 및 모던 브라우저 네이티브 최적화 적용
  4. 최적화 전/후 번들 크기 및 성능 정량 비교

---

## 2. 세부 작업 내용

### 1) 검색 입력 디바운스 적용 (`useDebounce`)
- **위치**: [`src/hooks/useDebounce.ts`](../src/hooks/useDebounce.ts), [`src/features/gallery/CatalogGallery.tsx`](../src/features/gallery/CatalogGallery.tsx)
- **개선 내용**:
  - `useDebounce(query, 250)` 커스텀 훅을 구현하여 검색어 입력 시 250ms 동안 추가 입력이 없을 때만 카드 필터링(`filtered` 연산)이 수행되도록 변경했습니다.
  - `<input>`의 `value`는 즉각적인 로컬 상태(`query`)와 바인딩하여 타이핑 반응성(0ms 지연)을 온전히 유지했습니다.
  - 검색어 입력 시 원클릭으로 초기화할 수 있는 `✕` 초기화 버튼을 추가하여 UX를 개선했습니다.
  - `useDebounce` 및 디바운스 필터링 동작에 대한 단위 테스트 4종을 작성하여 검증했습니다.

### 2) 번들 청크 분할 및 지연 로드 (Code Splitting & Lazy Loading)
- **위치**: [`vite.config.ts`](../vite.config.ts), [`src/App.tsx`](../src/App.tsx)
- **개선 내용**:
  - `vite.config.ts`의 `build.rollupOptions.output.manualChunks` 설정을 통해 모놀리식 단일 번들을 4개의 최적화된 청크로 분리했습니다:
    - `cards-catalog`: 768KB의 대용량 카탈로그 JSON을 독립 청크로 격리하여 브라우저 장기 캐싱 활용
    - `gemini-ai`: `@google/generative-ai` SDK를 별도 청크로 분리
    - `vendor`: React, Lucide 등 공통 외부 라이브러리 격리
    - `index`: 순수 앱 진입 셸 코드만 유지
  - `App.tsx`에서 `MyCardsPage` 및 `SimulatorPage`를 `React.lazy()`와 `Suspense`로 감싸, 초기 진입 시 불필요한 시뮬레이터 로직과 AI 분석기 코드를 로드하지 않도록 지연 로딩을 구축했습니다.
  - 500 kB 초과 빌드 경고를 완전히 제거했습니다.

### 3) 목록 렌더링 가상화 검토 및 최적화
- **위치**: [`src/features/gallery/CatalogCardTile.tsx`](../src/features/gallery/CatalogCardTile.tsx), [`src/features/gallery/CatalogGallery.tsx`](../src/features/gallery/CatalogGallery.tsx)
- **가상화 방안 검토 (`react-window` vs 모던 네이티브 최적화)**:
  - **`react-window` 검토 결과**:
    - React 19 환경에서 피어 의존성 충돌 위험 및 안정성 검토 필요.
    - 고정된 픽셀 너비/높이 지정이 강제되어, 카드별 혜택 설명 길이에 따른 가변 높이 및 Tailwind 반응형 CSS Grid(모바일 1열 ~ 데스크톱 4열)를 유지하기 어려움.
    - 내부 스크롤 컨테이너(`overflow: auto`) 방식이 강제되어 모바일 기기에서 전체 페이지 스크롤 및 풀투리프레시 동작을 방해하는 "스크롤 트래핑(Scroll Trapping)" 문제 발생.
  - **최종 채택 솔루션**:
    1. **CSS `content-visibility: auto` + `contain-intrinsic-size`**:
       - 모던 브라우저 렌더링 엔진 수준에서 뷰포트 바깥의 카드 타일에 대해 레이아웃 및 페인팅 단계를 스킵하여 렌더링 비용을 0에 가깝게 절감.
    2. **`IntersectionObserver` 기반 무한 스크롤(Infinite Scroll)**:
       - 사용자가 목록 하단(300px 여유)에 근접하면 다음 24개 카드를 자동으로 로드하여 끊김 없는 탐색 경험 제공.
       - 자동 스크롤을 원치 않거나 JS 미지원 환경을 위한 "더 보기" 버튼 및 브라우징 편의를 위한 "맨 위로 이동" 플로팅 버튼 완비.

---

## 3. 변경 전/후 정량 비교

> 아래 수치는 이 보고서를 작성한 #23 당시 기준입니다. 현재 빌드 수치는 [5. 현재 빌드 수치](#5-현재-빌드-수치-2026-12)를 참고하세요.

| 지표 | 최적화 전 (Before) | 최적화 후 (After) | 개선 결과 |
|---|---|---|---|
| **메인 진입 JS (`index.js`)** | 953.05 kB (gzip: 179.58 kB) | **18.15 kB** (gzip: 5.87 kB) | **98.1% 크기 절감** ⚡️ |
| **카탈로그 데이터 청크** | 메인 번들에 강결합 (768 kB) | **675.75 kB** (gzip: 93.18 kB) | 별도 청크 분리 및 브라우저 영구 캐싱 |
| **공통 벤더 청크 (`vendor.js`)** | 메인 번들에 결합 | **194.15 kB** (gzip: 61.57 kB) | 앱 로직 변경 시에도 재다운로드 불필요 |
| **Gemini AI 청크 (`gemini-ai.js`)** | 메인 번들에 결합 | **17.99 kB** (gzip: 5.45 kB) | 시뮬레이터 탭 사용 시에만 지연 다운로드 |
| **Vite 빌드 경고** | 500 kB 초과 경고 (Warning) | **0건 (Clean)** | 경고 완전 해소 |
| **검색 필터링 실행 빈도** | 매 키 입력마다 1,400개 즉시 순회 | 250ms 디바운스 적용 | 불필요한 연속 렌더링 제거 |
| **목록 렌더링 방식** | 모든 렌더링 카드 상시 페인팅 | `content-visibility: auto` 네이티브 가상화 | 화면 밖 카드 렌더링 연산 스킵 |

---

## 4. 인메모리 역인덱스 및 혜택 계산 캐싱 최적화 (#89)

### 1) 카탈로그 인메모리 역인덱스 (`catalogIndex.ts`)
- **개선 내용**:
  - 카탈로그 초기 로드 시 카드명, 카드사, 카테고리, 혜택 요약 텍스트를 기반으로 단어 및 2-gram 단위의 토큰 맵(`tokenMap`)과 카드사/카테고리 ID 맵을 1회 사전 생성.
  - `CatalogGallery`에서 검색/필터 적용 시 전체 카드 목록 순회 대신 사전 인덱스를 통해 후보군을 고속 압축(`searchCatalogIndexed`)하여 검증.
  - 검색 및 필터링 테스트 속도 대폭 개선 (`tests/features/gallery/CatalogGallery.test.tsx` 기준 7.8초 -> 1.2초로 약 6.4배 단축).

### 2) 혜택 계산 및 랭킹 메모이제이션 캐시 (`benefitCalculator.ts`)
- **개선 내용**:
  - 지출 프로필 직렬화 키와 카드 ID/정보를 결합한 캐시 키를 기반으로 최대 2,000건의 결과를 저장하는 LRU 캐시 계층 구현.
  - 시뮬레이터 조작 및 카드 랭킹(`rankCards`), 카테고리별 추천(`bestCardPerCategory`) 시 동일 지출 조건에 대한 중복 평가 연산을 캐시 히트로 바이패스.
  - 캐시 관리/모니터링을 위한 `clearBenefitCache()`, `getBenefitCacheStats()` 유틸리티 제공.

### 3) 컴포넌트 리렌더링 최적화 (`CatalogCardTile.tsx`)
- **개선 내용**:
  - `CatalogCardTile`을 `React.memo`로 감싸 검색어나 필터 조건 변경 시 이미 렌더링된 타일의 불필요한 가상 DOM 비교 및 리렌더링 방지.

---

## 5. 현재 빌드 수치 (2026-12)

| 청크 | 크기 | 비고 |
|---|---|---|
| 진입 (`index.js`) | 111.70 kB (gzip: 33.16 kB) | #23 이후 갤러리 고급 필터·비교·공유 기능이 추가됨 |
| 카탈로그 (`cards-catalog.js`) | 478.36 kB (gzip: 76.93 kB) | 빌드 시 압축(`compactCatalogPlugin`)으로 675.75 kB에서 29% 감소 |
| 공통 벤더 (`vendor.js`) | 202.64 kB (gzip: 64.38 kB) | |
| 혜택 시뮬레이터 (`SimulatorPage.js`) | 154.34 kB (gzip: 42.08 kB) | 명세서 파서·가맹점 규칙 창 분리로 175.69 kB에서 12% 감소 |
| 내 카드 (`MyCardsPage.js`) | 45.30 kB (gzip: 12.34 kB) | |
| 가맹점 규칙 창 / 엑셀 파서 / CSV 파서 | 12.19 kB / 6.54 kB / 4.14 kB | 사용할 때만 불러옴 |
| Gemini AI (`gemini-ai.js`) | 17.99 kB (gzip: 5.45 kB) | |

- 검색 디바운스는 300ms입니다(#23 당시 250ms에서 조정).
- 카드 타일(`React.memo`)에 고정된 핸들러를 넘겨, 검색어를 입력하는 동안 이미 그려진 타일이 다시 그려지지 않습니다(`tests/features/gallery/CatalogGalleryRenders.test.tsx`).
