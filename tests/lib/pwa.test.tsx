import { render, screen, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import axe from "axe-core";
import { registerServiceWorker } from "@/lib/pwa";
import { OfflineStatusBanner } from "@/components/OfflineStatusBanner";
import { injectPrecacheManifest, isPrecacheAsset } from "../../vite.config";
import { catalogCards } from "@/lib/catalog/loadCatalog";

describe("__CATALOG_CARD_COUNT__와 catalogCards 정합성", () => {
  it("빌드 타임 상수 __CATALOG_CARD_COUNT__는 loadCatalog의 catalogCards 개수와 일치해야 한다", () => {
    // vite.config.ts의 catalogCardCount와 loadCatalog.ts의 catalogCards 필터는
    // 같은 기준(이름 있는 카드)을 각자 구현하므로, 한쪽만 바뀌면 조용히 틀어질 수 있다.
    // 상수끼리 비교하지 않고 실제 카탈로그 데이터에서 계산한 값과 비교한다.
    expect(__CATALOG_CARD_COUNT__).toBe(catalogCards.length);
  });
});

describe("PWA Manifest & Service Worker Asset Verification", () => {
  it("manifest.webmanifest 파일이 유효한 JSON이며 standalone, 테마 컬러, 아이콘 설정을 포함해야 한다", () => {
    const manifestPath = path.resolve(process.cwd(), "public/manifest.webmanifest");
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
    expect(manifest.name).toContain("카드 혜택 트래커");
    expect(manifest.short_name).toBe("카드혜택트래커");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.theme_color).toBe("#f4f7f5");
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  });

  it("public/sw.js 서비스 워커 파일이 존재하고 CacheFirst 및 StaleWhileRevalidate 핸들러를 포함해야 한다", () => {
    const swPath = path.resolve(process.cwd(), "public/sw.js");
    expect(fs.existsSync(swPath)).toBe(true);

    const swContent = fs.readFileSync(swPath, "utf-8");
    expect(swContent).toContain("cacheFirst");
    expect(swContent).toContain("staleWhileRevalidate");
    expect(swContent).toContain("SKIP_WAITING");
  });
});

describe("injectPrecacheManifest - 빌드 시 서비스 워커 프리캐시 주입", () => {
  const swSource = fs.readFileSync(path.resolve(process.cwd(), "public/sw.js"), "utf-8");

  it("public/sw.js의 프리캐시 목록과 캐시 버전 마커를 실제로 치환해야 한다", () => {
    const urls = ["/", "/index.html", "/assets/index-abc123.js"];
    const injected = injectPrecacheManifest(swSource, urls, "deadbeef0001");

    expect(injected).not.toContain("__PRECACHE_MANIFEST__");
    expect(injected).not.toContain("__CACHE_VERSION__");
    expect(injected).toContain(`const PRECACHE_URLS = ${JSON.stringify(urls)};`);
    expect(injected).toContain('const CACHE_VERSION = "deadbeef0001";');
  });

  it("글꼴 조각(woff2)은 프리캐시에서 제외하고 JS·CSS 번들은 포함해야 한다", () => {
    expect(isPrecacheAsset("index-abc123.js")).toBe(true);
    expect(isPrecacheAsset("index-abc123.css")).toBe(true);
    expect(isPrecacheAsset("PretendardVariable.subset.12-xyz.woff2")).toBe(false);
    expect(isPrecacheAsset("font.woff")).toBe(false);
  });

  it("치환 마커가 없는 서비스 워커는 조용히 넘어가지 않고 예외를 던져야 한다", () => {
    expect(() => injectPrecacheManifest("const PRECACHE_URLS = [];", ["/"], "v")).toThrow(
      /__PRECACHE_MANIFEST__/,
    );
  });

  it("cacheFirst는 프리캐시된 앱 셸 캐시까지 조회하도록 caches.match를 사용해야 한다", () => {
    const cacheFirstBody = swSource.slice(
      swSource.indexOf("async function cacheFirst"),
      swSource.indexOf("async function staleWhileRevalidate"),
    );
    expect(cacheFirstBody).toContain("caches.match(request)");
  });
});

describe("Service Worker Lifecycle Management", () => {
  const originalServiceWorker = navigator.serviceWorker;

  afterEach(() => {
    Object.defineProperty(navigator, "serviceWorker", {
      value: originalServiceWorker,
      configurable: true,
      writable: true,
    });
  });

  it("registerServiceWorker는 루트 scope로 서비스 워커를 등록하고 등록 객체를 반환해야 한다", async () => {
    const mockRegistration = {} as ServiceWorkerRegistration;
    const register = vi.fn().mockResolvedValue(mockRegistration);
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register },
      configurable: true,
      writable: true,
    });

    await expect(registerServiceWorker("/sw.js")).resolves.toBe(mockRegistration);
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
  });

  it("registerServiceWorker는 등록에 실패하면 예외 대신 null을 반환해야 한다", async () => {
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register: vi.fn().mockRejectedValue(new Error("blocked")) },
      configurable: true,
      writable: true,
    });

    await expect(registerServiceWorker()).resolves.toBeNull();
  });
});

describe("OfflineStatusBanner Component & Network Events", () => {
  const originalOnLine = Object.getOwnPropertyDescriptor(navigator, "onLine");

  beforeEach(() => {
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalOnLine) {
      Object.defineProperty(navigator, "onLine", originalOnLine);
    }
  });

  it("온라인 상태일 때는 오프라인 배너가 렌더링되지 않아야 한다", () => {
    render(<OfflineStatusBanner />);
    expect(screen.queryByTestId("offline-status-banner")).not.toBeInTheDocument();
  });

  it("offline 이벤트 발생 시 오프라인 배너가 표시되고 동작 가이드를 열고 닫을 수 있어야 한다", () => {
    render(<OfflineStatusBanner />);

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });

    const banner = screen.getByTestId("offline-status-banner");
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveTextContent("오프라인 상태");

    const toggleBtn = screen.getByTestId("offline-guide-toggle-btn");
    fireEvent.click(toggleBtn);

    const guidePanel = screen.getByTestId("offline-guide-panel");
    expect(guidePanel).toBeInTheDocument();
    expect(screen.getByTestId("offline-capability-catalog-gallery")).toHaveTextContent("오프라인 가능");
    expect(screen.getByTestId("offline-capability-gemini-ocr-advice")).toHaveTextContent("온라인 필요");
  });

  it("오프라인에서 online 이벤트 발생 시 네트워크 복구 배너가 표시되고 닫기 버튼으로 닫을 수 있어야 한다", () => {
    render(<OfflineStatusBanner />);

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByTestId("offline-status-banner")).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event("online"));
    });

    const reconnectedBanner = screen.getByTestId("online-reconnected-banner");
    expect(reconnectedBanner).toBeInTheDocument();
    expect(reconnectedBanner).toHaveTextContent("다시 연결되었습니다");

    fireEvent.click(screen.getByTestId("dismiss-reconnected-btn"));
    expect(screen.queryByTestId("online-reconnected-banner")).not.toBeInTheDocument();
  });

  it("오프라인 배너 및 동작 가이드 패널이 열린 상태에서 WCAG 접근성 위반이 없어야 한다", async () => {
    const { container } = render(<OfflineStatusBanner forceOffline />);

    fireEvent.click(screen.getByTestId("offline-guide-toggle-btn"));
    expect(screen.getByTestId("offline-guide-panel")).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});

