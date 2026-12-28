import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { CardList } from "@/features/simulator/CardList";
import type { CardEvaluation } from "@/types/recommendation";
import type { Category } from "@/types/card";

vi.mock("@/contexts/useGeminiApiKey", () => ({
  useGeminiApiKey: () => ({
    apiKey: "test-api-key",
    storageType: "session",
    saveApiKey: vi.fn(),
    removeApiKey: vi.fn(),
  }),
}));

vi.mock("@/lib/benefits/cardAdvice", () => ({
  getCardAdvice: vi.fn(),
}));

import { getCardAdvice } from "@/lib/benefits/cardAdvice";

describe("CardList - AI 조언 요청 언마운트 가드", () => {
  const mockCategories: Category[] = [{ id: "transport", label: "대중교통" }];

  const mockEvaluations: CardEvaluation[] = [
    {
      card: {
        id: "card-1",
        name: "테스트 카드 1",
        issuer: "신한카드",
        cardType: "credit",
        annualFee: 10000,
        tiers: [],
      },
      qualifyingSpend: 300000,
      meetsMinimum: true,
      tierIndex: 0,
      breakdown: [{ category: "transport", spend: 100000, benefitAmount: 10000, capped: false }],
      totalMonthlyBenefit: 10000,
      netMonthlyBenefit: 9167,
    },
  ];

  it("언마운트 후 AI 조언 응답이 도착해도 setAdvice가 state를 갱신하지 않는다", async () => {
    let resolveAdvice!: (value: Record<string, string>) => void;
    vi.mocked(getCardAdvice).mockReturnValue(
      new Promise((resolve) => {
        resolveAdvice = resolve;
      }),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { unmount } = render(
      <CardList
        evaluations={mockEvaluations}
        cardTypes={["credit", "check"]}
        categories={mockCategories}
        onToggleCardType={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /AI 조언 받기/i }));
    unmount();

    resolveAdvice({ "card-1": "테스트 조언" });
    await waitFor(() => expect(getCardAdvice).toHaveBeenCalled());

    // React는 언마운트된 컴포넌트에서 state 업데이트가 일어나면 경고를 콘솔에 남깁니다.
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("언마운트 후 AI 조언 요청이 실패해도 setAdviceError가 state를 갱신하지 않는다", async () => {
    let rejectAdvice!: (reason: Error) => void;
    vi.mocked(getCardAdvice).mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectAdvice = reject;
      }),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { unmount } = render(
      <CardList
        evaluations={mockEvaluations}
        cardTypes={["credit", "check"]}
        categories={mockCategories}
        onToggleCardType={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /AI 조언 받기/i }));
    unmount();

    rejectAdvice(new Error("테스트 에러"));
    await waitFor(() => expect(getCardAdvice).toHaveBeenCalled());

    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
