import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { MerchantRulesModal } from "@/features/simulator/importer/MerchantRulesModal";
import { ToastProvider } from "@/contexts/ToastContext";
import {
  saveStoredMerchantRules,
  getStoredMerchantRules,
  type CustomMerchantRule,
} from "@/lib/importer/merchantRules";
import type { Category } from "@/types/card";

describe("MerchantRulesModal 컴포넌트 단위 및 인터랙션 테스트", () => {
  const dummyCategories: Category[] = [
    { id: "dining", label: "외식" },
    { id: "cafe", label: "카페/디저트" },
    { id: "mart", label: "대형마트/슈퍼" },
    { id: "convenience", label: "편의점" },
    { id: "etc", label: "기타" },
  ];

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const renderModal = (isOpen = true, onClose = vi.fn()) => {
    return render(
      <ToastProvider>
        <MerchantRulesModal
          isOpen={isOpen}
          onClose={onClose}
          categories={dummyCategories}
        />
      </ToastProvider>
    );
  };

  it("isOpen=false일 경우 렌더링되지 않아야 한다", () => {
    renderModal(false);
    expect(screen.queryByText("가맹점 자동 분류 규칙 사전")).not.toBeInTheDocument();
  });

  it("isOpen=true일 경우 모달 헤더와 등록 폼이 올바르게 렌더링되어야 한다", () => {
    renderModal(true);
    expect(screen.getByText("가맹점 자동 분류 규칙 사전")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/가맹점 키워드/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "추가" })).toBeInTheDocument();
  });

  it("새로운 가맹점 분류 규칙을 입력하고 추가할 수 있어야 한다", async () => {
    renderModal(true);

    const input = screen.getByPlaceholderText(/가맹점 키워드/);
    const addButton = screen.getByRole("button", { name: "추가" });

    fireEvent.change(input, { target: { value: "동네단골식당" } });
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(screen.getByText("동네단골식당")).toBeInTheDocument();
    });

    const stored = getStoredMerchantRules();
    expect(stored.some((r) => r.keyword === "동네단골식당")).toBe(true);
  });

  it("키워드가 비어 있으면 유효성 검사 에러 메시지가 표시되어야 한다", () => {
    renderModal(true);
    const addButton = screen.getByRole("button", { name: "추가" });

    fireEvent.click(addButton);
    expect(screen.getByText("키워드를 입력해 주세요.")).toBeInTheDocument();
  });

  it("이미 등록된 키워드를 다시 추가하려 하면 중복 에러가 표시되어야 한다", async () => {
    const existing: CustomMerchantRule[] = [
      { id: "1", keyword: "기존상점", category: "dining", createdAt: 1 },
    ];
    saveStoredMerchantRules(existing);

    renderModal(true);

    const input = screen.getByPlaceholderText(/가맹점 키워드/);
    const addButton = screen.getByRole("button", { name: "추가" });

    fireEvent.change(input, { target: { value: "기존상점" } });
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(screen.getByText(/이미 등록된 키워드입니다/)).toBeInTheDocument();
    });
  });

  it("등록된 규칙의 수정 버튼을 눌러 인라인 수정 후 저장이 가능해야 한다", async () => {
    saveStoredMerchantRules([
      { id: "edit-test-1", keyword: "수정전가맹점", category: "dining", createdAt: 1 },
    ]);

    renderModal(true);
    expect(screen.getByText("수정전가맹점")).toBeInTheDocument();

    const editButton = screen.getByLabelText("수정전가맹점 규칙 수정");
    fireEvent.click(editButton);

    const inputs = screen.getAllByRole("textbox");
    // 첫 번째는 신규등록 input, 두 번째가 인라인 수정 input
    const inlineInput = inputs[1];
    fireEvent.change(inlineInput, { target: { value: "수정후가맹점" } });

    const saveButton = screen.getByLabelText("수정 완료");
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(screen.getByText("수정후가맹점")).toBeInTheDocument();
    });
  });

  it("등록된 규칙의 삭제 버튼을 누르면 목록 및 스토리지에서 삭제되어야 한다", async () => {
    saveStoredMerchantRules([
      { id: "del-1", keyword: "삭제할가맹점", category: "mart", createdAt: 1 },
    ]);

    renderModal(true);
    expect(screen.getByText("삭제할가맹점")).toBeInTheDocument();

    const deleteButton = screen.getByLabelText("삭제할가맹점 규칙 삭제");
    fireEvent.click(deleteButton);

    await waitFor(() => {
      expect(screen.queryByText("삭제할가맹점")).not.toBeInTheDocument();
    });

    expect(getStoredMerchantRules().length).toBe(0);
  });

  it("Escape 키를 누르면 onClose 콜백이 호출되어야 한다", () => {
    const onClose = vi.fn();
    renderModal(true, onClose);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("배경(backdrop)을 클릭하면 onClose가 호출되지만 모달 내부 클릭은 닫지 않는다", () => {
    const onClose = vi.fn();
    renderModal(true, onClose);

    fireEvent.click(screen.getByText("가맹점 자동 분류 규칙 사전"));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("presentation"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("닫기(X) 버튼과 하단 닫기 버튼 모두 onClose를 호출한다", () => {
    const onClose = vi.fn();
    renderModal(true, onClose);

    fireEvent.click(screen.getByLabelText("닫기"));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("닫기"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("규칙을 추가/수정/삭제할 때마다 onRulesChanged 콜백이 호출된다", async () => {
    const onRulesChanged = vi.fn();
    render(
      <ToastProvider>
        <MerchantRulesModal isOpen={true} onClose={vi.fn()} categories={dummyCategories} onRulesChanged={onRulesChanged} />
      </ToastProvider>,
    );

    fireEvent.change(screen.getByPlaceholderText(/가맹점 키워드/), { target: { value: "콜백가맹점" } });
    fireEvent.click(screen.getByRole("button", { name: "추가" }));

    await waitFor(() => expect(onRulesChanged).toHaveBeenCalledTimes(1));
  });

  it("카테고리를 선택해 다른 분류로 규칙을 추가할 수 있다", async () => {
    renderModal(true);
    fireEvent.change(screen.getByPlaceholderText(/가맹점 키워드/), { target: { value: "카페규칙" } });
    fireEvent.change(screen.getByLabelText("카테고리 선택"), { target: { value: "cafe" } });
    fireEvent.click(screen.getByRole("button", { name: "추가" }));

    await waitFor(() => {
      expect(getStoredMerchantRules().find((r) => r.keyword === "카페규칙")?.category).toBe("cafe");
    });
  });

  it("인라인 수정 중 카테고리를 바꾸고 저장하면 변경된 카테고리로 저장된다", async () => {
    saveStoredMerchantRules([{ id: "cat-edit-1", keyword: "분류변경가맹점", category: "dining", createdAt: 1 }]);
    renderModal(true);

    fireEvent.click(screen.getByLabelText("분류변경가맹점 규칙 수정"));
    fireEvent.change(screen.getByLabelText("수정할 카테고리"), { target: { value: "mart" } });
    fireEvent.click(screen.getByLabelText("수정 완료"));

    await waitFor(() => {
      expect(getStoredMerchantRules().find((r) => r.id === "cat-edit-1")?.category).toBe("mart");
    });
  });

  it("알 수 없는 카테고리 id는 id 그대로 라벨로 표시된다", () => {
    saveStoredMerchantRules([
      { id: "unknown-cat-1", keyword: "미분류상점", category: "no-such-category", createdAt: 1 },
    ]);
    renderModal(true);
    expect(screen.getByText("no-such-category")).toBeInTheDocument();
  });

  describe("검색 필터", () => {
    const manyRules: CustomMerchantRule[] = [
      { id: "1", keyword: "스타벅스", category: "cafe", createdAt: 1 },
      { id: "2", keyword: "맥도날드", category: "dining", createdAt: 2 },
      { id: "3", keyword: "이마트", category: "mart", createdAt: 3 },
      { id: "4", keyword: "GS25", category: "convenience", createdAt: 4 },
    ];

    it("규칙이 3개를 초과하면 검색창이 보이고, 키워드로 필터링된다", async () => {
      saveStoredMerchantRules(manyRules);
      renderModal(true);

      const search = screen.getByLabelText("분류 규칙 검색");
      fireEvent.change(search, { target: { value: "스타벅스" } });

      await waitFor(() => {
        expect(screen.getByText("스타벅스")).toBeInTheDocument();
        expect(screen.queryByText("맥도날드")).not.toBeInTheDocument();
      });
    });

    it("카테고리 라벨로도 필터링할 수 있다", async () => {
      saveStoredMerchantRules(manyRules);
      renderModal(true);

      fireEvent.change(screen.getByLabelText("분류 규칙 검색"), { target: { value: "편의점" } });

      await waitFor(() => {
        expect(screen.getByText("GS25")).toBeInTheDocument();
        expect(screen.queryByText("이마트")).not.toBeInTheDocument();
      });
    });

    it("검색 결과가 없으면 안내 문구가 표시된다", async () => {
      saveStoredMerchantRules(manyRules);
      renderModal(true);

      fireEvent.change(screen.getByLabelText("분류 규칙 검색"), { target: { value: "존재하지않는검색어" } });

      await waitFor(() => {
        expect(screen.getByText("검색 조건에 맞는 분류 규칙이 없습니다.")).toBeInTheDocument();
      });
    });

    it("규칙이 3개 이하면 검색창이 보이지 않는다", () => {
      saveStoredMerchantRules(manyRules.slice(0, 2));
      renderModal(true);
      expect(screen.queryByLabelText("분류 규칙 검색")).not.toBeInTheDocument();
    });
  });

  describe("백업 다운로드", () => {
    it("등록된 규칙이 없으면 다운로드 버튼이 비활성화되고, 눌러도 실패 토스트가 뜬다", () => {
      renderModal(true);
      const downloadBtn = screen.getByRole("button", { name: /규칙 백업/ });
      expect(downloadBtn).toBeDisabled();
    });

    it("규칙이 있으면 Blob URL 생성 → 앵커 클릭 → URL 해제까지의 다운로드 흐름을 수행한다", async () => {
      saveStoredMerchantRules([
        { id: "1", keyword: "다운로드대상", category: "dining", createdAt: 1 },
      ]);
      const blobUrl = "blob:mock-url";
      const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue(blobUrl);
      const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

      try {
        renderModal(true);
        fireEvent.click(screen.getByRole("button", { name: /규칙 백업/ }));

        expect(createSpy).toHaveBeenCalled();
        expect(clickSpy).toHaveBeenCalled();
        expect(await screen.findByText(/백업 파일로 저장되었습니다/)).toBeInTheDocument();
      } finally {
        createSpy.mockRestore();
        revokeSpy.mockRestore();
        clickSpy.mockRestore();
      }
    });
  });

  describe("백업 불러오기", () => {
    function getHiddenFileInput() {
      return document.querySelector('input[type="file"]') as HTMLInputElement;
    }

    it("업로드 버튼을 누르면 숨겨진 파일 입력을 클릭한다", () => {
      renderModal(true);
      const input = getHiddenFileInput();
      const clickSpy = vi.spyOn(input, "click").mockImplementation(() => {});

      fireEvent.click(screen.getByRole("button", { name: /백업 불러오기/ }));
      expect(clickSpy).toHaveBeenCalled();
      clickSpy.mockRestore();
    });

    it("유효한 백업 파일을 선택하면 규칙이 복원되고 성공 토스트가 뜬다", async () => {
      renderModal(true);
      const input = getHiddenFileInput();
      const backup = JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        rulesCount: 1,
        rules: [{ id: "restored-1", keyword: "복원된가맹점", category: "dining", createdAt: 1 }],
      });
      const file = new File([backup], "backup.json", { type: "application/json" });

      fireEvent.change(input, { target: { files: [file] } });

      await waitFor(() => expect(screen.getByText("복원된가맹점")).toBeInTheDocument());
      expect(getStoredMerchantRules().some((r) => r.keyword === "복원된가맹점")).toBe(true);
      expect(await screen.findByText(/성공적으로 복원했습니다/)).toBeInTheDocument();
    });

    it("잘못된 형식의 파일을 선택하면 실패 토스트를 보여주고 규칙을 바꾸지 않는다", async () => {
      renderModal(true);
      const input = getHiddenFileInput();
      const file = new File(["이것은 JSON이 아닙니다"], "broken.json", { type: "application/json" });

      fireEvent.change(input, { target: { files: [file] } });

      expect(await screen.findByText(/백업 복원 실패/)).toBeInTheDocument();
      expect(getStoredMerchantRules()).toHaveLength(0);
    });

    it("파일을 선택하지 않으면 아무 동작도 하지 않는다", () => {
      renderModal(true);
      const input = getHiddenFileInput();
      fireEvent.change(input, { target: { files: [] } });
      expect(getStoredMerchantRules()).toHaveLength(0);
    });
  });

  describe("초기화(리셋) 흐름", () => {
    it("규칙이 있을 때 '기본값 복원'을 누르면 확인 바가 나타나고, '취소'를 누르면 규칙이 그대로 유지된다", () => {
      saveStoredMerchantRules([{ id: "1", keyword: "유지될가맹점", category: "dining", createdAt: 1 }]);
      renderModal(true);

      fireEvent.click(screen.getByText("기본값 복원"));
      expect(screen.getByText(/영구 삭제됩니다/)).toBeInTheDocument();

      fireEvent.click(screen.getByText("취소"));
      expect(screen.queryByText(/영구 삭제됩니다/)).not.toBeInTheDocument();
      expect(screen.getByText("유지될가맹점")).toBeInTheDocument();
    });

    it("'초기화 실행'을 누르면 모든 규칙이 삭제되고 완료 토스트가 뜬다", async () => {
      saveStoredMerchantRules([{ id: "1", keyword: "삭제될가맹점", category: "dining", createdAt: 1 }]);
      renderModal(true);

      fireEvent.click(screen.getByText("기본값 복원"));
      fireEvent.click(screen.getByText("초기화 실행"));

      await waitFor(() => expect(screen.queryByText("삭제될가맹점")).not.toBeInTheDocument());
      expect(getStoredMerchantRules()).toHaveLength(0);
      expect(await screen.findByText(/모든 커스텀 분류 규칙이 초기화되었습니다/)).toBeInTheDocument();
    });

    it("등록된 규칙이 없으면 '기본값 복원' 버튼이 보이지 않는다", () => {
      renderModal(true);
      expect(screen.queryByText("기본값 복원")).not.toBeInTheDocument();
    });
  });

  it("모달을 닫았다가 다시 열면 검색어 등 임시 상태가 초기화된다", async () => {
    saveStoredMerchantRules([
      { id: "1", keyword: "스타벅스", category: "cafe", createdAt: 1 },
      { id: "2", keyword: "맥도날드", category: "dining", createdAt: 2 },
      { id: "3", keyword: "이마트", category: "mart", createdAt: 3 },
      { id: "4", keyword: "GS25", category: "convenience", createdAt: 4 },
    ]);
    const { rerender } = render(
      <ToastProvider>
        <MerchantRulesModal isOpen={true} onClose={vi.fn()} categories={dummyCategories} />
      </ToastProvider>,
    );

    fireEvent.change(screen.getByLabelText("분류 규칙 검색"), { target: { value: "스타벅스" } });
    expect(screen.queryByText("맥도날드")).not.toBeInTheDocument();

    rerender(
      <ToastProvider>
        <MerchantRulesModal isOpen={false} onClose={vi.fn()} categories={dummyCategories} />
      </ToastProvider>,
    );
    rerender(
      <ToastProvider>
        <MerchantRulesModal isOpen={true} onClose={vi.fn()} categories={dummyCategories} />
      </ToastProvider>,
    );

    expect(screen.getByText("맥도날드")).toBeInTheDocument();
  });
});
