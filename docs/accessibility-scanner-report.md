# CI 접근성(a11y) 스캐너 재도입 및 점검 보고서

- **관련 이슈**: #24 ([Feat] CI 접근성(a11y) 스캐너 재도입)
- **작업 브랜치**: `BE-전기헌-24`
- **작성일자**: 2026-09-03

---

## 1. 배경 및 목적
과거 커밋(`6fbe701`)에서 CI 워크플로우(`.github/workflows/ci.yml`)에 포함되어 있던 접근성(a11y) 스캐너 단계가 제거된 이후, 장기간 복원되지 않아 코드 변경 시 접근성 회귀(Accessibility Regression)를 감지할 수 있는 자동화 장치가 부재한 상태였습니다.

이에 따라 과거 제거 사유를 면밀히 분석하고, 현재 프로젝트 환경(React 19, Vite, Oxlint, Vitest)에 최적화된 대체 접근성 검사 도구를 도입하여 CI 파이프라인에 재구축하고 주요 화면의 접근성 결함을 1차 점검 및 개선하였습니다.

---

## 2. 과거 접근성 스캐너 제거 사유 분석 (`6fbe701`)

### 2.1 커밋 내역 및 워크플로우 실행 이력
- **제거 커밋**: `6fbe701` (`🔧 Chore: CI에서 접근성 스캐너 단계 제거 구현`)
- **당시 사용 액션**: `uses: github/accessibility-scanner@v3.1.0`
- **CI 실패 기록**: 액션 실행 시 지속적으로 `failure` 발생 (`job/96386931473`)

### 2.2 실패 원인 분석
1. **정적/배포 서버 미구동**: `github/accessibility-scanner`는 실행 시 브라우저 또는 타깃 웹 URL을 직접 방문하여 스캔하도록 설계되어 있습니다. 당시 CI 단계는 정적 테스트 환경이었으며 로컬 서버나 URL이 전달되지 않아 스캔 실패를 초래했습니다.
2. **권한 및 토큰 문제**: 해당 액션은 이슈 자동 생성 및 Copilot 제안 기능 등을 위해 기본 `GITHUB_TOKEN`이 아닌 추가 권한(`issues: write`, `pull_requests: write`, `contents: write`)을 지닌 Personal Access Token(PAT)을 요구합니다. 기본 CI 러너 환경에서는 권한 부족으로 비정상 종료되었습니다.
3. **결론**: CI 빌드 파이프라인 안정성을 위해 당시 임시 제거되었으나, 정적 분석 및 단위 테스트 단계에서 실행 가능한 대안이 마련되지 않았던 상태였습니다.

---

## 3. 대체 접근성 도구 비교 조사

| 비교 항목 | GitHub Accessibility Scanner | ESLint JSX-A11y (Oxlint 내장) | Axe-Core (Vitest 결합) |
| :--- | :--- | :--- | :--- |
| **검사 방식** | 런타임 URL/AI 기반 스캐닝 | 정적 JSX AST 파싱 및 규칙 검사 | 컴포넌트 렌더링 DOM 기반 WCAG 검사 |
| **실행 속도** | 느림 (네트워크, AI 의존) | **매우 빠름 (수십 ms 단위, Rust 기반)** | **빠름 (수백 ms 단위)** |
| **추가 비용/권한** | 외부 PAT, Copilot 권한 필요 | **불필요 (오프라인 로컬/CI 완벽 구동)** | **불필요 (개발 의존성 설치로 구동)** |
| **탐지 범위** | 렌더링된 라이브 사이트 이슈 | 정적 코드 레벨의 ARIA/시맨틱 위반 | 실제 DOM 노드 대상 표준 WCAG 위반 |
| **채택 여부** | 미채택 (CI 종속성 높음) | **채택 (1차 정적 린트)** | **채택 (2차 컴포넌트 단위 테스트)** |

### 최종 도구 선정 전략: **2단계 계층형 방어(Defense in Depth)**
1. **1차 방어 (정적 린터)**: 프로젝트에 기구축된 Rust 기반 초고속 Linter인 `oxlint`의 `jsx-a11y` 플러그인을 활성화(`lint:a11y`)하여, 빌드 전 JSX 수준의 접근성 규칙 위반을 20~30ms 만에 즉각 차단.
2. **2차 방어 (DOM 렌더링 단위 테스트)**: 표준 접근성 엔진인 `axe-core`를 설치하고 Vitest 테스트 스위트(`tests/app/a11y.test.tsx`)를 구축하여, 주요 컴포넌트 렌더링 시 WCAG 2.1 Level A/AA 표준을 자동으로 검증.

---

## 4. CI 워크플로우 재도입 및 구성 내역

### 4.1 워크플로우 구성 (`.github/workflows/ci.yml`)
Lint 단계 직후 `Check Accessibility (a11y)` 단계를 추가하여 회귀를 엄격히 차단하도록 구성하였습니다.

```yaml
    - name: Check Lint (Optional)
      if: steps.check_package.outputs.exists == 'true'
      run: npm run lint --if-present

    - name: Check Accessibility (a11y)
      if: steps.check_package.outputs.exists == 'true'
      run: npm run lint:a11y --if-present
      
    - name: Run Tests & Coverage (Optional)
      if: steps.check_package.outputs.exists == 'true'
      run: npm run test:coverage --if-present
```

### 4.2 스크립트 및 린터 설정
- `package.json`: `"lint:a11y": "oxlint -D jsx-a11y"` 추가 (위반 발생 시 즉시 빌드 실패 처리)
- `.oxlintrc.json`: `"plugins": ["react", "typescript", "oxc", "jsx-a11y"]` 구성

---

## 5. 기존 주요 화면 대상 접근성(a11y) 1차 점검 및 개선 결과

Oxlint JSX-A11y 및 Axe-core 점검을 통해 기존 주요 컴포넌트들의 접근성 결함을 도출하고 전면 수정하였습니다.

| 대상 컴포넌트 | 기존 결함 및 위반 사항 | 개선 내용 |
| :--- | :--- | :--- |
| **`ParsedItemsTable`** | input 및 select 태그에 레이블 부재 (`control-has-associated-label`) | `aria-label="가맹점명"`, `aria-label="카테고리"`, `aria-label="금액"` 부여 및 삭제 버튼에 `aria-label="항목 삭제"` 추가 |
| **`CardList`** | 빈 테이블 헤더 `<th>` 방치로 스크린리더 탐색 시 혼선 유발 | 각 헤더에 `scope="col"` 명시 및 마지막 열에 `<span className="sr-only">상세보기</span>` 레이블 제공 |
| **`CatalogCardTile`** | `span role="button"` 사용 및 버튼 내부 버튼 중첩 (`prefer-tag-over-role`) | 카드 타일을 컨테이너 `div`와 시맨틱 `<button>`들로 분리하여 유효한 HTML5 구조 확립 및 키보드 개별 포커스 지원 |
| **`CardDetailModal`** | `div role="dialog"` 및 비대화형 요소 클릭 이벤트 (`no-static-element-interactions`) | 시맨틱 `<dialog open>` 적용, 백드롭을 독립된 오버레이 버튼으로 분리, `aria-labelledby="card-modal-title"` 연동 |
| **`SpendingImporter`** | 이미지 드래그앤드롭 영역 `div role="button"` (`prefer-tag-over-role`) | 시맨틱 `<button type="button">`으로 변경, 키보드(Space/Enter) 조작 및 포커스 링 지원, 파일 입력 요소 분리 |

---

## 6. 테스트 및 검증 결과

1. **정적 접근성 린터 (`npm run lint:a11y` / `npx oxlint -D jsx-a11y`)**:
   - 검사 파일 83개 대상 151개 규칙 검사 완료
   - `jsx-a11y` 위반 오류 및 경고: **0건 (완전 무결)**
2. **컴포넌트 자동화 단위 테스트 (`npm test`)**:
   - `tests/app/a11y.test.tsx` 포함 31개 테스트 파일, 총 295개 테스트 **100% 통과 (Pass)**
   - axe-core WCAG 2.1 Level A/AA 위반 사항 **0건**

---

## 7. 71번 이슈: 전역 토스트 시스템 및 모달 접근성 고도화 결과

| 대상 컴포넌트 | 접근성 구현 및 강화 사항 | 세부 내용 |
| :--- | :--- | :--- |
| **`ToastContext` (전역 알림)** | WAI-ARIA 라이브 리전 및 시맨틱 롤 적용 | - 에러/경고: `role="alert"`, 성공/정보: `role="status"` 자동 분기<br>- `aria-live="polite"`로 스크린 리더 음성 중단 없이 자연스러운 청취 보장<br>- 닫기 버튼에 `aria-label="알림 닫기"` 명시 및 다크모드 대비 최적화 |
| **`CardDetailModal` & `CardComparisonModal`** | 키보드 내비게이션 & 포커스 트랩 | - `Escape` 키 입력 시 즉각 모달 닫힘<br>- `Tab` / `Shift+Tab` 입력 시 모달 내 포커서블 요소 간 무한 순환(Focus Trap)<br>- 모달 오픈 시 첫 포커서블 요소 자동 포커스 및 닫힘 시 직전 트리거 요소로 포커스 복원<br>- `document.body.style.overflow = "hidden"`으로 모달 활성화 시 배경 스크롤 차단 |
| **`MyCardsPage` (백업 불러오기 모달)** | 모달 키보드 닫기 및 스크롤 차단 | - 백업 JSON 불러오기 모달 오픈 시 `Escape` 키 입력으로 닫기 지원<br>- 모달 열림 시 배경 스크롤 잠금 및 닫힘/언마운트 시 자동 복원 |

---

## 8. 84번 이슈: 라이프스타일 지출 프리셋 선택기 및 확인 대화상자 접근성 고도화 결과

| 대상 컴포넌트 | 접근성 구현 및 강화 사항 | 세부 내용 |
| :--- | :--- | :--- |
| **`SpendingPresetSelector` (프리셋 선택기)** | WAI-ARIA 토글 버튼 및 명확한 스크린 리더 라벨링 | - 각 프리셋 버튼에 `aria-pressed` 상태를 적용하여 현재 적용된 프리셋 여부를 보조공학기기에 전달<br>- `aria-label`에 프리셋 명칭과 함께 예상 월 총액(`800,000원`)을 명시하여 직관적인 음성 안내 제공<br>- 고유 키보드 포커스 링(`focus:ring-2 focus:ring-indigo-500`) 및 다크모드 테마 색상 최적화 |
| **`PresetConfirmModal` (덮어쓰기 대화상자)** | HTML5 시맨틱 `<dialog>` 및 포커스 트랩 | - 시맨틱 `<dialog>` 태그, `aria-modal="true"`, `aria-labelledby`, `aria-describedby` 규격 준수<br>- `Escape` 키 입력 시 즉각 모달 닫기 지원 및 모달 활성화 시 배경 스크롤 차단<br>- `Tab` / `Shift+Tab` 키 입력 시 모달 내부 취소/적용 버튼 사이 포커스 트랩 순환<br>- 모달 닫힘 시 직전에 클릭했던 프리셋 버튼으로 포커스 복원(Focus Restoration) 보장<br>- `tests/app/a11y.test.tsx`에서 axe-core 기반 WCAG 2.1 위반 0건 검증 완료 |

---

## 9. 85번 이슈: 가맹점 자동 분류 규칙 사전 모달 접근성 고도화 결과

| 대상 컴포넌트 | 접근성 구현 및 강화 사항 | 세부 내용 |
| :--- | :--- | :--- |
| **`MerchantRulesModal` (분류 규칙 사전 모달)** | HTML5 시맨틱 `<dialog>` 및 포커스 트랩 | - 시맨틱 `<dialog>` 태그, `aria-modal="true"`, `aria-labelledby="merchant-rules-title"`, `aria-describedby="merchant-rules-desc"` 준수<br>- `Escape` 키 입력 시 즉각 닫힘 및 모달 오픈 시 배경 스크롤 잠금(`overflow = "hidden"`), 닫힘 시 직전 트리거 요소로 포커스 복원<br>- 모달 내부 포커서블 요소 간 `Tab` / `Shift+Tab` 무한 순환 포커스 트랩 완벽 구현 |
| **규칙 등록 및 인라인 수정 폼** | 명확한 폼 컨트롤 라벨링 (`aria-label`) | - 신규 등록 인풋, 카테고리 셀렉트, 검색창, 인라인 수정 인풋/셀렉트 및 파일 업로드 input에 `aria-label` 전면 부여<br>- 에러 메시지 발생 시 보조공학기기 인지가 가능하도록 명확한 에러 텍스트 피드백 제공<br>- `tests/app/a11y.test.tsx`에서 axe-core 기반 WCAG 2.1 Level A/AA 규격 위반 0건 무결점 통과 |

---

## 10. 86번 이슈: 카드 추천 결과 및 포트폴리오 요약 공유 기능 접근성 고도화 결과

| 대상 컴포넌트 | 접근성 구현 및 강화 사항 | 세부 내용 |
| :--- | :--- | :--- |
| **`RecommendationShareButton` (공유 버튼)** | WAI-ARIA 상태 전달 및 시맨틱 팝오버 | - 버튼에 상세 `aria-label`을 부여하여 세부 지출 포함/요약 상태를 스크린리더에 명확히 전달<br>- 복사 완료 시 시각적 `Check` 아이콘과 함께 `<output aria-live="polite">` 라이브 리전을 통해 보조공학기기에 완료 상태를 즉각 음성 안내<br>- 옵션 드롭다운 토글 버튼에 `aria-expanded` 및 `aria-haspopup="true"` 적용<br>- 옵션 팝오버에 HTML5 시맨틱 `<dialog open>` 및 `aria-label="공유 세부 옵션"`을 적용하여 axe-core 검사 완전 통과 |
| **`RecommendationResult` & `PortfolioRecommendation`** | 통합 결과 복사/공유 인터랙션 접근성 | - 단일 1위 카드 및 다중 포트폴리오 헤더에 적응형 공유 버튼을 배치하여 키보드 탐색(Tab) 접근성 극대화<br>- `tests/app/a11y.test.tsx`에서 axe-core 자동화 테스트를 통해 팝오버 열림/닫힘 전 상태에서 WCAG 2.1 Level A/AA 규격 위반 0건 확인 완료 |

---

## 11. 87번 이슈: 전월 실적 달성 현황 및 구간별 달성률 트래커 접근성 고도화 결과

| 대상 컴포넌트 | 접근성 구현 및 강화 사항 | 세부 내용 |
| :--- | :--- | :--- |
| **`PerformanceProgressTracker` (실적 진행바)** | HTML5 시맨틱 `<progress>` 및 WAI-ARIA 규격 준수 | - 시맨틱 `<progress>` 태그와 함께 `aria-valuenow`, `aria-valuemin="0"`, `aria-valuemax="100"` 적용<br>- `aria-valuetext`에 현재 상태 및 달성률(예: '달성, 달성률 50%', '실적 조건 없음')을 텍스트로 명확히 제공하여 스크린리더가 게이지 상태를 온전히 파악 가능<br>- 상태별 색상 뱃지 및 안내 문구에 명도 대비를 고려한 다크모드 팔레트 적용<br>- `tests/features/my-cards/PerformanceProgressTracker.test.tsx` 및 `tests/app/a11y.test.tsx`에서 axe-core WCAG 2.1 Level A/AA 규격 위반 0건 확인 완료 |
| **`MyCardsPage` (실적 컨트롤 및 개별 수정 인풋)** | 폼 컨트롤 명확한 라벨링 및 키보드 조작 | - 전역 월 지출액 입력 필드에 `<label htmlFor="global-monthly-spend">` 및 `aria-label` 명시<br>- 카드별 사용액 인라인 수정 모드 진입 시 `aria-label` 부여 및 `Enter`/`Escape` 키보드 인터랙션 지원<br>- 포커스 시 `focus:ring-2 focus:ring-indigo-500` 포커스 링 표시로 키보드 사용자 이동 경로 명확화 |

---

## 12. 88번 이슈: 연회비 회수 분기점(BEP) 및 연간 순혜택 지표 접근성 고도화 결과

| 대상 컴포넌트 | 접근성 구현 및 강화 사항 | 세부 내용 |
| :--- | :--- | :--- |
| **`CardDetailModal` (실질 가치 & 손익분기점 위젯)** | 시맨틱 `<section>` 및 직관적 스크린리더 안내 | - 단순 div 대신 시맨틱 `<section aria-label="연간 순혜택 및 연회비 회수 분기점 지표">`를 적용하여 랜드마크 구조화 및 oxlint A11y 완전 통과<br>- 연회비 0원 시 '연회비 없음 (즉시 혜택)', 1개월 미만 회수 시 '당월 회수' 등 시각적 뱃지와 텍스트 설명을 1:1로 일치시켜 보조공학기기 사용자 혼선 방지<br>- 명도 대비(Color Contrast) 기준을 충족하는 에메랄드/인디고 다크모드 뱃지 팔레트 적용 |
| **`CardComparisonModal` (비교표 순혜택/BEP 행)** | WAI-ARIA 테이블 셀 라벨링 및 우위 시각화 | - 비교표 내 연간 예상 순혜택 및 연회비 회수 시점 행의 `<th>` 및 `<td>` 요소에 구체적인 `aria-label`을 명시하여 스크린리더 표 탐색성 확보<br>- '최고 순혜택', '최단 회수' 등 상대적 우위 뱃지에 직관적인 텍스트 라벨을 포함하여 색상에만 의존하지 않는 비시각 정보 전달 구현<br>- `tests/features/gallery/CardComparison.test.tsx` 및 `tests/app/a11y.test.tsx` 자동화 테스트를 통해 WCAG 2.1 Level A/AA 위반 0건 검증 완료 |

---

## 13. 96번 이슈: 연말정산 소득공제 및 피킹률(Picking Rate) 분석 지표 접근성 고도화 결과

| 대상 컴포넌트 | 접근성 구현 및 강화 사항 | 세부 내용 |
| :--- | :--- | :--- |
| **`RecommendationResult` (소득공제 절세 토글 및 연봉 설정)** | WAI-ARIA 스위치 및 시맨틱 다이얼로그 준수 | - 절세 혜택 토글에 `role="switch"`와 `aria-checked`, `aria-label="연말정산 소득공제 절세 혜택 반영 토글"`을 부여하여 스크린리더에 스위치 상태 명확히 전달<br>- 기준 연봉 설정 팝오버에 HTML5 시맨틱 `<dialog open>` 및 `aria-label="총급여 설정"`을 적용하여 oxlint jsx-a11y `prefer-tag-over-role` 규칙 완벽 준수<br>- 연봉 변경 폼 인풋 및 버튼에 직관적인 `aria-label`을 부여하여 키보드(`Tab`, `Enter`) 접근성 완비 |
| **`top-card-banner` (피킹률 뱃지 및 절세액 셀)** | 직관적인 상태 라벨링 및 고대비 색상 체계 | - 피킹률 수치뿐만 아니라 등급 라벨('최고 혜택', '우수', '무난', '낮음')을 텍스트로 명시하여 색상에만 의존하지 않는 비시각 정보 전달 구현<br>- 체크카드 30% 우대 공제 뱃지 및 월 환산 절세액 지표 셀에 명도 대비 기준(4.5:1 이상)을 충족하는 인디고/에메랄드 다크모드 팔레트 적용<br>- `tests/app/a11y.test.tsx` 및 `tests/features/simulator/RecommendationResult.test.tsx`를 통해 axe-core WCAG 2.1 Level A/AA 무결점 통과 검증 |

---

## 14. 97번 이슈: 실적/혜택 제외 항목(세금, 아파트관리비, 상품권 등) 안내 및 주의 뱃지 접근성 고도화 결과

| 대상 컴포넌트 | 접근성 구현 및 강화 사항 | 세부 내용 |
| :--- | :--- | :--- |
| **`CardDetailModal` (실적/혜택 제외 항목 안내 섹션)** | 시맨틱 `<section>` 및 직관적 스크린리더 랜드마크 | - 시맨틱 `<section aria-label="실적 및 혜택 제외 항목 안내">`를 적용하여 스크린리더 탐색 랜드마크 제공<br>- 고위험군(세금, 관리비, 상품권) 뱃지에 텍스트 라벨과 함께 명시적 `title` 속성을 제공하여 마우스 호버 및 포커스 시 상세 제외 사유 안내<br>- W3C 명도 대비(Color Contrast) 4.5:1 이상을 준수하는 Amber/Rose 다크모드 팔레트를 구성하여 저시력 사용자 시인성 확보 |
| **`SpendingSimulator` & `RecommendationResult` (실적주의 뱃지 및 툴팁)** | 동적 상태 안내 및 접근성 안전장치 | - '그 외 일반가맹점(etc)' 카테고리에 `실적주의` 뱃지를 배치하고, 금액 입력 시 실시간 인포 배너(`⚠️ 국세, 지방세, 아파트관리비, 상품권 구매는...`)를 렌더링하여 인지적 착오 방지<br>- 추천 결과 최적 카드 배너에 `data-testid="card-exclusion-warning-badge"` 및 명확한 텍스트 라벨을 제공하여 색상에만 의존하지 않는 비시각 정보 전달 구현<br>- `tests/app/a11y.test.tsx` 자동화 스캐너를 통해 axe-core WCAG 2.1 Level A/AA 위반 0건 무결점 검증 완료 |








