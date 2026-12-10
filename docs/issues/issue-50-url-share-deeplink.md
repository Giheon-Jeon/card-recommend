# Issue #146: URL 기반 시뮬레이션 상태 및 비교 카드 딥링크 공유

## 배경 및 목적
추천 결과 공유는 텍스트 요약 복사와 인쇄만 지원해, 다른 기기나 지인에게 같은 분석 화면을 그대로 보여 줄 수 없었습니다. 활성 탭·지출 프로필·비교 카드를 URL로 직렬화하고 복원하는 딥링크를 추가합니다.

## 적용 내용
- **`src/lib/urlState.ts`**
  - `#tab=simulator&spend=cafe.50000_transport.120000&compare=1_2&ratio=1` 형식으로 직렬화/복원합니다.
  - 쿼리 대신 해시를 사용해 지출 정보가 서버·CDN 접속 로그에 남지 않도록 했습니다.
  - 허용 목록 기반 복원: 탭은 `gallery`/`myCards`/`simulator`만, 지출은 등록된 카테고리 ID와 0~1억원 정수만, 비교 카드는 카탈로그에 존재하는 ID를 최대 3장만 받습니다. 음수·NaN·소수·스크립트 문자열·`__proto__` 등은 해당 항목만 버리고, 1,000자를 넘는 해시는 파싱하지 않습니다.
  - `toRatioSpending`: 개인정보 보호 옵션용으로 지출을 월 100만원 기준 비율(천원 단위)로 환산합니다.
- **`src/lib/shareLink.ts`, `src/main.tsx`**
  - 첫 렌더 전에 공유 해시를 한 번만 읽어 지출을 저장소에 반영하고, 새로고침 시 다시 덮어쓰지 않도록 주소창의 해시를 제거합니다.
  - 공유 지출로 바꾸기 전 내 지출이 있으면 `card-recommend:spending-before-share`에 백업합니다.
- **`src/App.tsx`, `src/components/SimulatorPage.tsx`, `src/components/catalog/CatalogGallery.tsx`, `src/hooks/useCardComparison.ts`**
  - 공유 링크로 접속하면 해당 탭으로 이동하고 안내 토스트를 표시합니다.
  - 시뮬레이터 상단에 공유 지출 안내(비율 기준 여부)와 "내 지출로 되돌리기"를 제공합니다.
  - 비교 카드가 2장 이상이면 비교함에 담은 상태로 비교 모달을 바로 엽니다.
- **`src/lib/recommendationShare.ts`, `src/components/RecommendationShareButton.tsx`, `src/components/catalog/CardComparisonModal.tsx`**
  - 결과 공유 드롭다운에 "시뮬레이션 링크 복사"를 추가했습니다. "카테고리별 세부 지출액 포함"을 끄면(기본값) 실제 금액 대신 비율만 담습니다.
  - 카드 비교 모달에 "링크 복사" 버튼을 추가했습니다.

## 테스트
- `tests/urlState.test.ts`: 직렬화·복원 왕복, 잘못된 값·프로토타입 오염·스크립트 문자열·길이 초과 방어, 비교 카드 검증, 비율 환산, 앱 시작 시 적용·백업·해시 제거
- `tests/recommendationShare.test.ts`: 비율/실제 금액 링크, 비교 링크 생성
- `tests/shareLinkUi.test.tsx`: 링크 복사 액션, 공유 비교 카드로 모달 자동 열기, 내 지출로 되돌리기
