import fs from "node:fs";
import path from "node:path";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { LoadingSkeleton } from "@/components/motion/LoadingSkeleton";
import { CatalogCardTile } from "@/features/gallery/CatalogCardTile";
import { CardComparisonDrawer } from "@/features/gallery/CardComparisonDrawer";
import { catalogCards } from "@/lib/catalog/loadCatalog";
import { formatWon } from "@/lib/format";
import * as reducedMotion from "@/lib/reducedMotion";
import { useTiltDelegation } from "@/features/gallery/useTiltDelegation";
import { revealOnScroll } from "@/features/gallery/revealOnScroll";

const entry = catalogCards[0];

describe("AnimatedNumber", () => {
  it("최종 금액을 표시하고, 값이 바뀌면 새 금액으로 바뀐다", () => {
    const { rerender } = render(<AnimatedNumber value={12000} format={formatWon} />);
    expect(screen.getByText(formatWon(12000))).toBeInTheDocument();

    rerender(<AnimatedNumber value={34500} format={formatWon} />);
    expect(screen.getByText(formatWon(34500))).toBeInTheDocument();
  });

  it("동작 줄이기 설정에서는 애니메이션 프레임 없이 즉시 최종 값을 표시한다", () => {
    const spy = vi.spyOn(reducedMotion, "prefersReducedMotion").mockReturnValue(true);
    const rafSpy = vi.spyOn(window, "requestAnimationFrame");
    try {
      const { rerender } = render(<AnimatedNumber value={1000} format={formatWon} />);
      rerender(<AnimatedNumber value={5000} format={formatWon} />);
      expect(screen.getByText(formatWon(5000))).toBeInTheDocument();
      expect(rafSpy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      rafSpy.mockRestore();
    }
  });

  it("countFromZero가 false면 0부터 세지 않고 최종 값으로 바로 시작한다", () => {
    const spy = vi.spyOn(reducedMotion, "prefersReducedMotion").mockReturnValue(false);
    const rafSpy = vi.spyOn(window, "requestAnimationFrame");
    try {
      render(<AnimatedNumber value={7000} format={formatWon} countFromZero={false} />);
      expect(screen.getByText(formatWon(7000))).toBeInTheDocument();
      expect(rafSpy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      rafSpy.mockRestore();
    }
  });

  it("값이 바뀌면 애니메이션 프레임으로 점차 갱신되고, 끝나면 멈추며 언마운트 시 프레임을 취소한다", () => {
    const spy = vi.spyOn(reducedMotion, "prefersReducedMotion").mockReturnValue(false);
    let frameCb: FrameRequestCallback | null = null;
    const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frameCb = cb;
      return 1;
    });
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const nowSpy = vi.spyOn(performance, "now").mockReturnValue(0);
    try {
      const { rerender, unmount } = render(<AnimatedNumber value={0} format={formatWon} />);
      rerender(<AnimatedNumber value={1000} format={formatWon} />);
      expect(rafSpy).toHaveBeenCalledTimes(1);

      nowSpy.mockReturnValue(300);
      act(() => frameCb?.(300));
      expect(rafSpy).toHaveBeenCalledTimes(2);

      nowSpy.mockReturnValue(600);
      act(() => frameCb?.(600));
      expect(screen.getByText(formatWon(1000))).toBeInTheDocument();
      expect(rafSpy).toHaveBeenCalledTimes(2);

      unmount();
      expect(cancelSpy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
      nowSpy.mockRestore();
    }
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
  const renderTile = (inMyCards: boolean, onSelect = vi.fn()) => (
    <CatalogCardTile entry={entry} onSelect={onSelect} inMyCards={inMyCards} onToggleMyCards={() => {}} />
  );

  it("카드를 누르면 상세 창이 커질 위치(카드의 화면 좌표)를 함께 넘긴다", () => {
    const onSelect = vi.fn();
    render(renderTile(false, onSelect));
    fireEvent.click(screen.getByRole("button", { name: `${entry.name} 상세 정보 보기` }));
    expect(onSelect).toHaveBeenCalledWith(
      entry,
      expect.objectContaining({ x: expect.any(Number), y: expect.any(Number), width: expect.any(Number) }),
    );
  });

  it("스크롤 등장 효과와 기울기 영역 표시가 붙어 있다", () => {
    const { container } = render(renderTile(false));
    expect(container.querySelector("article")).toHaveClass("reveal-on-scroll");
    expect(container.querySelector("[data-tilt]")).not.toBeNull();
  });

  it("담기 상태가 바뀔 때만 아이콘이 튀어나오고, 처음 그릴 때는 그대로다", () => {
    const { rerender, container } = render(renderTile(false));
    expect(container.querySelector(".anim-icon-pop")).toBeNull();
    expect(screen.getByRole("button", { name: `${entry.name} 내 카드에 추가` })).toHaveTextContent("담기");

    rerender(renderTile(true));
    const button = screen.getByRole("button", { name: `${entry.name} 내 카드에서 제거` });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveTextContent("담음");
    expect(container.querySelector(".anim-icon-pop")).not.toBeNull();
  });
});

describe("CardComparisonDrawer", () => {
  const props = { onRemoveCard: () => {}, onClear: () => {}, onOpenModal: () => {} };
  const drawer = () => screen.queryByRole("complementary", { name: "카드 비교 서랍" });

  it("카드를 담으면 나타나고, 동작 줄이기 설정에서는 비우는 즉시 사라진다", () => {
    const { rerender } = render(<CardComparisonDrawer selectedCards={[entry]} {...props} />);
    expect(drawer()).toHaveClass("anim-drawer-in");

    rerender(<CardComparisonDrawer selectedCards={[]} {...props} />);
    expect(drawer()).toBeNull();
  });

  it("애니메이션을 켜면 내려가는 동안 마지막 카드를 보여주고 조작을 막은 뒤 사라진다", () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(reducedMotion, "prefersReducedMotion").mockReturnValue(false);
    try {
      const { rerender } = render(<CardComparisonDrawer selectedCards={[entry]} {...props} />);
      rerender(<CardComparisonDrawer selectedCards={[]} {...props} />);

      expect(drawer()).toHaveClass("anim-drawer-out");
      expect(drawer()).toHaveAttribute("inert");
      expect(drawer()).toHaveTextContent(entry.name);

      act(() => vi.advanceTimersByTime(300));
      expect(drawer()).toBeNull();
    } finally {
      spy.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("useTiltDelegation", () => {
  function TiltList() {
    const tilt = useTiltDelegation();
    return (
      <div data-testid="list" onPointerMove={tilt.onPointerMove} onPointerLeave={tilt.onPointerLeave}>
        <div data-tilt data-testid="tray">
          <span data-testid="inner" />
        </div>
      </div>
    );
  }

  it("마우스가 올라간 카드에만 기울기 값을 쓰고, 벗어나면 되돌린다", async () => {
    const spy = vi.spyOn(reducedMotion, "prefersReducedMotion").mockReturnValue(false);
    try {
      render(<TiltList />);
      const tray = screen.getByTestId("tray");
      fireEvent.pointerMove(screen.getByTestId("inner"), { pointerType: "mouse", clientX: 10, clientY: 10 });
      await waitFor(() => expect(tray).toHaveAttribute("data-tilting"));
      expect(tray.style.getPropertyValue("--tilt-x")).toMatch(/deg$/);

      fireEvent.pointerLeave(screen.getByTestId("list"));
      expect(tray).not.toHaveAttribute("data-tilting");
    } finally {
      spy.mockRestore();
    }
  });

  it("터치 입력과 동작 줄이기 설정에서는 기울지 않는다", async () => {
    render(<TiltList />);
    const tray = screen.getByTestId("tray");
    fireEvent.pointerMove(screen.getByTestId("inner"), { pointerType: "mouse" });
    fireEvent.pointerMove(screen.getByTestId("inner"), { pointerType: "touch" });
    await new Promise((r) => setTimeout(r, 50));
    expect(tray).not.toHaveAttribute("data-tilting");
  });
});

describe("revealOnScroll", () => {
  it("동작 줄이기 설정에서는 감시 없이 곧바로 보이게 한다", () => {
    const el = document.createElement("article");
    revealOnScroll(el);
    expect(el).toHaveAttribute("data-revealed");
  });

  it("애니메이션을 켜면 화면에 들어올 때까지 기다렸다가 표시하고, 떼어내면 감시를 끝낸다", () => {
    const spy = vi.spyOn(reducedMotion, "prefersReducedMotion").mockReturnValue(false);
    const observe = vi.fn();
    const unobserve = vi.fn();
    let callback: IntersectionObserverCallback = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: IntersectionObserverCallback) {
          callback = cb;
        }
        observe = observe;
        unobserve = unobserve;
        disconnect() {}
      },
    );
    try {
      const el = document.createElement("article");
      const cleanup = revealOnScroll(el);
      expect(observe).toHaveBeenCalledWith(el);
      expect(el).not.toHaveAttribute("data-revealed");

      callback([{ isIntersecting: true, target: el } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
      expect(el).toHaveAttribute("data-revealed");
      expect(unobserve).toHaveBeenCalledWith(el);

      cleanup?.();
      expect(unobserve).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
