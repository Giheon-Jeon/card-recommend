import { memo, type ComponentProps, type FunctionComponent } from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { expect, it, vi } from "vitest";

// 실제 CatalogCardTile을 그대로 그리되, 몇 번 다시 그려지는지 셉니다.
const counter = vi.hoisted(() => ({ renders: 0 }));
vi.mock("@/features/gallery/CatalogCardTile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/gallery/CatalogCardTile")>();
  type TileProps = ComponentProps<typeof actual.CatalogCardTile>;
  const Inner = (actual.CatalogCardTile as unknown as { type: FunctionComponent<TileProps> }).type;
  return {
    CatalogCardTile: memo(function CountedTile(props: TileProps) {
      counter.renders++;
      return Inner(props);
    }),
  };
});

import { CatalogGallery } from "@/features/gallery/CatalogGallery";
import { ToastProvider } from "@/contexts/ToastContext";
import { useMyCards } from "@/lib/my-cards/myCards";

function Gallery() {
  const myCards = useMyCards();
  return <CatalogGallery myCards={myCards} />;
}

it("검색어를 입력하는 동안(디바운스 전) 이미 그려진 카드 타일은 다시 그려지지 않는다", () => {
  render(
    <ToastProvider>
      <Gallery />
    </ToastProvider>,
  );
  const initialRenders = counter.renders;
  expect(initialRenders).toBeGreaterThan(0);

  const input = screen.getByTestId("catalog-search-input");
  for (const query of ["신", "신한", "신한카", ""]) {
    act(() => {
      fireEvent.change(input, { target: { value: query } });
    });
  }

  expect(counter.renders).toBe(initialRenders);
});
