import type { ParsedSpendingItem } from "@/lib/importer/importerParser";

/** API Key 없이 체험할 수 있도록 미리 준비한 분석 결과 */
export interface DemoScenario {
  id: "batch" | "csv" | "cafe" | "convenience" | "text";
  title: string;
  subtitle: string;
  items: ParsedSpendingItem[];
  /** 결과를 보여 줄 때 함께 띄울 안내 */
  notice?: string;
}

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "batch",
    title: "다중 영수증(3장)",
    subtitle: "배치 큐 & 중복 감지",
    items: [
      { merchant: "소담 커피", amount: 4500, category: "cafe", isDuplicate: true },
      { merchant: "소담 커피", amount: 4500, category: "cafe", isDuplicate: true },
      { merchant: "GS25 강남역점", amount: 3200, category: "convenience" },
      { merchant: "파리바게뜨 역삼역점", amount: 8900, category: "cafe" },
      { merchant: "GS25 강남역점", amount: 2500, category: "convenience" },
    ],
    notice: "다중 영수증 3장 일괄 분석 모의 데모가 로드되었습니다. (동일 가맹점 중복 의심 2건 포함)",
  },
  {
    id: "csv",
    title: "카드사 CSV 명세서",
    subtitle: "신한/현대/삼성 등 (모의 5건)",
    items: [
      { merchant: "스타벅스 강남점", amount: 4500, category: "cafe" },
      { merchant: "이마트 역삼점", amount: 45000, category: "mart" },
      { merchant: "배달의민족", amount: 24000, category: "dining" },
      { merchant: "카카오T택시", amount: 12800, category: "transport" },
      { merchant: "스타벅스 강남점(취소)", amount: -4500, category: "cafe" },
    ],
  },
  {
    id: "cafe",
    title: "커피 전문점 영수증",
    subtitle: "카페/디저트 (16,000원)",
    items: [
      { merchant: "소담 커피", amount: 4500, category: "cafe" },
      { merchant: "소담 커피(라떼)", amount: 5000, category: "cafe" },
      { merchant: "소담 커피(케이크)", amount: 6500, category: "cafe" },
    ],
  },
  {
    id: "convenience",
    title: "편의점 간식 영수증",
    subtitle: "편의점 (6,900원)",
    items: [
      { merchant: "GS25 강남역점(삼각김밥)", amount: 1200, category: "convenience" },
      { merchant: "GS25 강남역점(우유)", amount: 1700, category: "convenience" },
      { merchant: "GS25 강남역점(라면)", amount: 1500, category: "convenience" },
      { merchant: "GS25 강남역점(샌드위치)", amount: 2500, category: "convenience" },
    ],
  },
  {
    id: "text",
    title: "이용 문자 내역",
    subtitle: "쇼핑, 식비, 교통 등 (다중)",
    items: [
      { merchant: "스타벅스", amount: 12000, category: "cafe" },
      { merchant: "배달의민족(엽기떡볶이)", amount: 24000, category: "dining" },
      { merchant: "지하철 대중교통", amount: 55000, category: "transport" },
      { merchant: "쿠팡 결제", amount: 42900, category: "onlineShopping" },
    ],
  },
];
