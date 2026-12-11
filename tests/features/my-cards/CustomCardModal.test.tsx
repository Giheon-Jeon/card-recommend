import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import axe from "axe-core";
import { CustomCardModal } from "@/features/my-cards/CustomCardModal";
import { categories } from "@/lib/catalog/loadCatalog";
import { sanitizeCustomCards } from "@/lib/my-cards/customCards";

describe("CustomCardModal (#142)", () => {
  it("입력값을 숫자로 변환해 저장 요청하고, 성공하면 닫혀야 한다", () => {
    const onSubmit = vi.fn().mockReturnValue({ ok: true, card: {} });
    const onClose = vi.fn();
    render(<CustomCardModal isOpen categories={categories} onClose={onClose} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText("카드 이름"), { target: { value: "테스트 카드" } });
    fireEvent.change(screen.getByLabelText("연회비 (원)"), { target: { value: "12,000" } });
    fireEvent.click(screen.getByLabelText("체크카드"));
    fireEvent.change(screen.getByLabelText("1구간 혜택 1 카테고리"), { target: { value: "cafe" } });
    fireEvent.change(screen.getByLabelText("1구간 혜택 1 혜택률"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("1구간 혜택 1 월 한도"), { target: { value: "5,000" } });
    fireEvent.click(screen.getByRole("button", { name: "카드 등록" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "테스트 카드",
      issuer: "",
      cardType: "check",
      annualFee: 12000,
      tiers: [{ minSpend: 300000, benefits: [{ category: "cafe", type: "discount", rate: 0.1, capPerMonth: 5000 }] }],
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("검증 오류를 alert로 보여 주고 닫지 않아야 한다", () => {
    const onSubmit = vi.fn().mockReturnValue({ ok: false, errors: ["카드 이름을 입력해 주세요."] });
    const onClose = vi.fn();
    render(<CustomCardModal isOpen categories={categories} onClose={onClose} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("button", { name: "카드 등록" }));
    expect(screen.getByRole("alert")).toHaveTextContent("카드 이름을 입력해 주세요.");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("실적 구간과 혜택 행을 추가·삭제할 수 있어야 한다", () => {
    render(<CustomCardModal isOpen categories={categories} onClose={vi.fn()} onSubmit={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "혜택 추가" }));
    expect(screen.getByLabelText("1구간 혜택 2 카테고리")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "1구간 혜택 2 삭제" }));
    expect(screen.queryByLabelText("1구간 혜택 2 카테고리")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "실적 구간 추가" }));
    expect(screen.getByLabelText("2구간 혜택 1 카테고리")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2구간 삭제" }));
    expect(screen.queryByLabelText("2구간 혜택 1 카테고리")).not.toBeInTheDocument();
  });

  it("수정 모드에서는 기존 값이 채워져야 한다", () => {
    const [card] = sanitizeCustomCards(
      [
        {
          id: "custom-edit",
          name: "기존 카드",
          issuer: "A카드",
          cardType: "credit",
          annualFee: 15000,
          tiers: [{ minSpend: 0, benefits: [{ category: "gas", type: "point", rate: 0.05, capPerMonth: 3000 }] }],
        },
      ],
      categories.map((c) => c.id),
    );
    render(
      <CustomCardModal isOpen categories={categories} editingCard={card} onClose={vi.fn()} onSubmit={vi.fn()} />,
    );
    expect(screen.getByLabelText("카드 이름")).toHaveValue("기존 카드");
    expect(screen.getByLabelText("1구간 혜택 1 혜택률")).toHaveValue("5");
    expect(screen.getByRole("button", { name: "수정 내용 저장" })).toBeInTheDocument();
  });

  it("열린 상태에서 WCAG 접근성 위반이 없어야 한다", async () => {
    const { container } = render(
      <CustomCardModal isOpen categories={categories} onClose={vi.fn()} onSubmit={vi.fn()} />,
    );
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations).toEqual([]);
  });
});
