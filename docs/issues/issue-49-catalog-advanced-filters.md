# Issue #144: 카드 갤러리 고급 필터링 (혜택 카테고리·연회비 상한·전월실적 조건)

## 배경 및 목적
카드 갤러리는 검색어·카드사·카드 유형 필터와 정렬만 지원해 "카페·교통 혜택이 있으면서 연회비 2만원 이하" 같은 복합 조건으로 1,400여 개 카드를 좁히기 어려웠습니다. 사전 인덱싱 기반 고급 필터를 추가합니다.

## 적용 내용
- **`src/lib/catalogIndex.ts`**
  - 인덱스 생성 시 카드별 혜택 카테고리(`benefitCategoryMap`), 확인된 연회비(`annualFeeById`), 확인된 최소 전월실적(`minPerformanceById`)을 함께 구축합니다.
  - `deriveBenefitCategories`: `cardConverter`가 혜택 요약에서 실제로 파싱한 카테고리만 사용하고, 기본 0.7% 추정 혜택은 제외합니다.
  - `deriveMinPerformance`: 카드사 기준이 수집된 경우 첫 구간 금액, 혜택 요약에 "전월실적 조건 없이" 등이 명시된 경우 0을 반환하고, 그 외에는 `undefined`로 두어 임의 기본 구간(30만/70만/100만)을 필터에 쓰지 않습니다.
  - `CatalogFilterOptions`에 `benefitCategories`·`benefitCategoryMatch`(`any` 합집합 / `all` 교집합)·`maxAnnualFee`·`performance`를 추가하고 `matchesAdvancedFilters`로 기존 필터와 함께 적용합니다.
  - `getAdvancedFilterCounts`: 선택지별 카드 수를 계산해 UI에 표시하고 0건 선택지는 비활성화합니다.
- **`src/components/catalog/CatalogGallery.tsx`**
  - "고급 필터" 접이식 패널(`aria-expanded`/`aria-controls`)에 혜택 카테고리(다중 선택 + 결합 방식), 연회비 상한(무료/1만/2만/5만원 이하), 전월실적 조건(실적 조건 없음/30만/50만원 이하)을 `fieldset`·`legend`와 네이티브 체크박스·라디오로 구성했습니다.
  - 적용 중인 조건을 칩으로 보여 주고 개별 해제할 수 있으며, "필터 전체 초기화"가 고급 필터까지 초기화합니다. 결과 건수는 `aria-live="polite"`로 실시간 안내합니다.
- **`src/lib/categoryKeywords.ts`** (선행 성능 개선)
  - 카테고리 키워드 규칙을 Gemini SDK를 쓰는 `importerParser`에서 분리해, 갤러리 첫 화면에서 `@google/generative-ai` 청크가 미리 로드되던 문제를 없앴습니다.

## 데이터 한계
현재 카탈로그 1,450개 중 전월실적 기준이 수집된 카드는 없으며, 혜택 요약에 "실적 조건 없이"가 명시된 7개만 실적 조건 필터에 해당합니다. 30만/50만원 이하 선택지도 같은 카드가 결과로 나오며, 패널에 이 한계를 안내합니다. 카탈로그 수집 스크립트가 `performanceStandard`를 채우면 별도 수정 없이 필터에 반영됩니다.

## 테스트
- `tests/catalogIndex.test.ts`: 카테고리·실적 판별, 합집합/교집합, 연회비·실적 미확인 카드 제외, 기존 필터와의 결합, 선택지별 카드 수
- `tests/CatalogGallery.test.tsx`: 패널 열기/닫기, 조건 선택 시 결과 감소, 칩 개별 해제, 필터 전체 초기화
