# Issue #142: 사용자 커스텀 카드 직접 등록 및 편집

## 배경 및 목적
갤러리·내 카드·시뮬레이터가 정적 수집 카탈로그에만 의존해, 카탈로그에 없는 신규·제휴·지역화폐 카드나 사용자가 정확히 아는 전월실적 구간별 혜택을 시뮬레이션할 수 없었습니다. 브라우저 LocalStorage 기반으로 카드를 직접 등록·편집하는 기능을 추가합니다.

## 적용 내용
- **`src/lib/customCards.ts`**
  - `Card` 인터페이스와 호환되는 `CustomCard`(`id: custom-*`, `isCustom`, `updatedAt`)와 `useCustomCards` 훅(등록·수정·삭제·백업 복원, 탭 간 동기화)을 구현했습니다.
  - `validateCustomCardInput`: 카드 이름(60자), 카드사(40자, 비우면 '직접 등록'), 카드 유형, 연회비(0~1천만원 정수), 실적 구간(1~5개, 금액 중복 금지), 구간별 혜택(1~20개, 허용 카테고리, 같은 구간 내 카테고리 중복 금지, 혜택률 0% 초과 100% 이하, 월 한도 정수)을 검증하고 구간을 오름차순으로 정렬합니다.
  - `sanitizeCustomCards`: 저장소·백업에서 읽은 데이터 중 형식이 잘못되었거나 id가 `custom-*` 형식이 아닌 항목을 버립니다. 저장 실패(QuotaExceededError 등)에도 화면 상태는 유지됩니다.
- **`src/lib/myCards.ts`**
  - 백업 JSON에 `customCards`를 선택적으로 포함합니다. 커스텀 카드만 있는 백업도 복원되며, 필드가 없는 기존 백업은 그대로 읽힙니다.
  - 복원 시 백업에 커스텀 카드가 포함된 경우에만 반영해, 구버전 백업으로 덮어써도 직접 등록한 카드가 지워지지 않습니다.
- **`src/components/catalog/CustomCardModal.tsx`**
  - 기본 정보와 전월실적 구간별 카테고리 혜택(방식·혜택률·월 한도)을 입력하는 모달입니다. 구간·혜택 행 추가/삭제, 다음 구간 추가 시 직전 구간 혜택 복사, 검증 오류 `role="alert"` 표시, `useModalBehavior`(포커스 트랩·Escape·포커스 복원)를 적용했습니다.
- **`src/components/catalog/MyCardsPage.tsx`, `src/components/SimulatorPage.tsx`, `src/components/ResultSummary.tsx`**
  - 내 카드 탭에 "직접 등록한 카드" 목록(수정·삭제)을 추가했습니다.
  - 직접 등록한 카드는 시뮬레이터의 내 카드·전체 카드 추천과 포트폴리오 계산 대상에 자동 포함됩니다.
- **`src/components/PortfolioRecommendation.tsx`** (버그 수정)
  - 카드 id에서 첫 숫자를 카탈로그 id로 쓰던 로직을 `catalog-<숫자>` 형식만 인정하도록 바꿔, 직접 등록한 카드의 id 숫자가 엉뚱한 카탈로그 카드로 "내 카드에 담기"되는 문제를 막았습니다.

## 테스트
- `tests/customCards.test.ts`: 입력 정규화·오류 메시지, 중복·상한 검증, 잘못된 저장 데이터 정리, 훅의 저장소 동기화·쓰기 실패 방어·백업 병합/덮어쓰기, 구간별 혜택 계산 및 추천 포함, 백업 포함·구버전 호환
- `tests/CustomCardModal.test.tsx`: 입력값 변환·저장, 오류 표시, 구간·혜택 행 추가/삭제, 수정 모드, axe 접근성 검사
- `tests/MyCardsPage.test.tsx`: 내 카드 탭에서 등록 → 목록 표시 → 수정 → 삭제 흐름
