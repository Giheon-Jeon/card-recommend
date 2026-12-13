import fs from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { LoadingSkeleton } from "@/components/motion/LoadingSkeleton";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { CatalogCardTile } from "@/features/gallery/CatalogCardTile";
import { CardComparisonDrawer } from "@/features/gallery/CardComparisonDrawer";
import { catalogCards } from "@/lib/catalog/loadCatalog";
import { formatWon } from "@/lib/format";

const entry = catalogCards[0];

describe("AnimatedNumber", () => {
  it("최종 금액을 표시하고, 값이 바뀌면 새 금액으로 바뀐다", () => {
    const { rerender } = render(<AnimatedNumber value={12000} format={formatWon} />);
    expect(screen.getByText(formatWon(12000))).toBeInTheDocument();

    rerender(<AnimatedNumber value={34500} format={formatWon} />);
    expect(screen.getByText(formatWon(34500))).toBeInTheDocument();
  });
});

describe("LoadingSkeleton", () => {
  it("화면 읽기 프로그램에 불러오는 중임을 알린다", () => {
    render(<LoadingSkeleton />);
    expect(screen.getByRole("status")).toHaveTextContent("화면을 불러오는 중입니다");
  });
});

describe("첫 로딩 화면 (index.html)", () => {
  const html = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf-8");

  it("앱이 그려지기 전 #root 안에 로고 로딩 화면이 있다", () => {
    const root = /<div id="root">([\s\S]*?)<\/div>\s*<script type="module"/.exec(html)?.[1] ?? "";
    expect(root).toContain('class="app-splash"');
    expect(root).toContain('role="status"');
  });

  it("동작 줄이기 설정에서는 로딩 애니메이션을 끈다", () => {
    expect(html).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.app-splash/);
  });
});

describe("CatalogCardTile", () => {
  it("카드를 누르면 상세 창이 커질 위치(카드의 화면 좌표)를 함께 넘긴다", () => {
    const onSelect = vi.fn();
    render(
      <MotionProvider>
        <CatalogCardTile entry={entry} onSelect={onSelect} inMyCards={false} onToggleMyCards={() => {}} />
      </MotionProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: `${entry.name} 상세 정보 보기` }));
    expect(onSelect).toHaveBeenCalledWith(
      entry,
      expect.objectContaining({ x: expect.any(Number), y: expect.any(Number), width: expect.any(Number) }),
    );
  });

  it("담기 상태에 따라 버튼 글자와 눌림 상태가 바뀐다", () => {
    const { rerender } = render(
      <MotionProvider>
        <CatalogCardTile entry={entry} onSelect={() => {}} inMyCards={false} onToggleMyCards={() => {}} />
      </MotionProvider>,
    );
    expect(screen.getByRole("button", { name: `${entry.name} 내 카드에 추가` })).toHaveTextContent("담기");

    rerender(
      <MotionProvider>
        <CatalogCardTile entry={entry} onSelect={() => {}} inMyCards onToggleMyCards={() => {}} />
      </MotionProvider>,
    );
    const button = screen.getByRole("button", { name: `${entry.name} 내 카드에서 제거` });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveTextContent("담음");
  });
});

describe("CardComparisonDrawer", () => {
  it("카드를 담으면 나타나고, 모두 비우면 사라진다", async () => {
    const props = { onRemoveCard: () => {}, onClear: () => {}, onOpenModal: () => {} };
    const { rerender } = render(
      <MotionProvider>
        <CardComparisonDrawer selectedCards={[entry]} {...props} />
      </MotionProvider>,
    );
    expect(screen.getByRole("complementary", { name: "카드 비교 서랍" })).toBeInTheDocument();

    rerender(
      <MotionProvider>
        <CardComparisonDrawer selectedCards={[]} {...props} />
      </MotionProvider>,
    );
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "카드 비교 서랍" })).toBeNull());
  });
});
