/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { compactCatalog, latestFetchedAt, splitCatalogForBundle } from './src/lib/catalog/catalogCompaction.ts'

const rootDir = import.meta.dirname

const PRECACHE_PATTERN = /self\.__PRECACHE_MANIFEST__\s*\|\|\s*\[[\s\S]*?\]/
const CACHE_VERSION_PLACEHOLDER = '"__CACHE_VERSION__"'

/**
 * 설치 시점에 미리 캐시할 빌드 애셋인지 판별합니다.
 * 글꼴(woff/woff2)은 유니코드 범위별로 잘게 나뉜 파일이 많아(Pretendard 약 90개)
 * 프리캐시하지 않고, 실제로 쓰인 조각만 런타임(cacheFirst)에 캐시합니다.
 */
export function isPrecacheAsset(fileName: string): boolean {
  return /\.(js|css|json|svg|png)$/i.test(fileName)
}

/**
 * 서비스 워커 소스에 프리캐시 URL 목록과 캐시 버전을 주입합니다.
 * 치환 대상 마커가 없으면 조용히 넘어가지 않고 빌드를 실패시킵니다.
 */
export function injectPrecacheManifest(
  swContent: string,
  precacheUrls: string[],
  cacheVersion: string,
): string {
  if (!PRECACHE_PATTERN.test(swContent)) {
    throw new Error('[card-tracker-pwa] sw.js에서 self.__PRECACHE_MANIFEST__ 마커를 찾을 수 없습니다.')
  }
  if (!swContent.includes(CACHE_VERSION_PLACEHOLDER)) {
    throw new Error('[card-tracker-pwa] sw.js에서 "__CACHE_VERSION__" 마커를 찾을 수 없습니다.')
  }
  return swContent
    .replace(PRECACHE_PATTERN, () => JSON.stringify(precacheUrls))
    .replace(CACHE_VERSION_PLACEHOLDER, () => JSON.stringify(cacheVersion))
}

/**
 * 프로덕션 빌드 시 생성된 정적 애셋 및 카탈로그 번들(cards-catalog-*.js) 목록을
 * 서비스 워커(dist/sw.js)의 프리캐시 매니페스트에 자동 주입하는 내장 PWA 플러그인입니다.
 * 애셋 목록 기반 해시를 캐시 버전으로 사용해, 배포마다 이전 버전 캐시가 정리되도록 합니다.
 */
function cardTrackerPwaPlugin(): Plugin {
  let outDir = path.resolve(rootDir, 'dist')

  return {
    name: 'card-tracker-pwa',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const swPath = path.join(outDir, 'sw.js')
      if (!fs.existsSync(swPath)) return

      const assetsDir = path.join(outDir, 'assets')
      const precacheUrls = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg']

      if (fs.existsSync(assetsDir)) {
        const files = fs.readdirSync(assetsDir).sort()
        for (const file of files) {
          if (isPrecacheAsset(file)) {
            precacheUrls.push(`/assets/${file}`)
          }
        }
      }

      const indexHtmlPath = path.join(outDir, 'index.html')
      const hash = createHash('sha256').update(precacheUrls.join('\n'))
      if (fs.existsSync(indexHtmlPath)) {
        hash.update(fs.readFileSync(indexHtmlPath))
      }
      const cacheVersion = hash.digest('hex').slice(0, 12)

      const swContent = fs.readFileSync(swPath, 'utf-8')
      fs.writeFileSync(swPath, injectPrecacheManifest(swContent, precacheUrls, cacheVersion), 'utf-8')
    },
  }
}

const CATALOG_JSON_PATH = path.resolve(rootDir, 'data/catalog/cards-catalog.json')

/**
 * 원본 카탈로그(data/catalog/cards-catalog.json)를 읽어 파싱합니다. 플러그인/define에서 공용으로 씁니다.
 * JSON.parse 결과라 compactCatalogPlugin의 transform 훅과 동일하게 any로 둡니다(호출부에서 필요한 모양으로 씀).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function readRawCatalog(): any[] {
  return JSON.parse(fs.readFileSync(CATALOG_JSON_PATH, 'utf-8'))
}

/** 상세 전용 필드(annualFeeText)만 담은 가상 모듈 ID. CardDetailModal/CardComparisonModal이 동적 import로 조회합니다. */
const CATALOG_DETAIL_VIRTUAL_ID = 'virtual:cards-catalog-detail'
const RESOLVED_CATALOG_DETAIL_VIRTUAL_ID = '\0' + CATALOG_DETAIL_VIRTUAL_ID

/** loadCatalog.ts의 catalogCards 필터(이름 없는 항목 제외)와 반드시 같아야 합니다. catalogCardCount(pwa.ts용) 계산에 씁니다. */
function isNamedCatalogEntry(entry: { name?: string }): boolean {
  return Boolean(entry.name?.trim())
}

/**
 * 카드 카탈로그 JSON을 번들에 넣기 전에 줄이고(수집 시각 제거, 주소 앞부분 생략), 다시
 * "core"(목록/검색/인덱싱/혜택 계산에 필요한 범위)와 "detail"(상세 화면 전용 annualFeeText)로
 * 나눕니다. 개발·테스트·빌드 모두 같은 모양을 받도록 항상 적용하며, 앱은 loadCatalog에서
 * core를 다시 펼치고, 상세 화면은 getCatalogEntryDetail로 detail을 동적 import해 병합합니다.
 *
 * `virtual:cards-catalog-detail`은 가상 모듈이라 dev 서버와 빌드가 같은 변환 코드를 타므로
 * "개발·테스트·빌드 모두 같은 모양" 원칙이 그대로 유지됩니다.
 */
function compactCatalogPlugin(): Plugin {
  return {
    name: 'card-tracker-compact-catalog',
    enforce: 'pre',
    resolveId(id) {
      if (id === CATALOG_DETAIL_VIRTUAL_ID) return RESOLVED_CATALOG_DETAIL_VIRTUAL_ID
    },
    load(id) {
      if (id !== RESOLVED_CATALOG_DETAIL_VIRTUAL_ID) return null
      const { detail } = splitCatalogForBundle(compactCatalog(readRawCatalog()))
      return `export default ${JSON.stringify(detail)}`
    },
    transform(code, id) {
      if (!/[\\/]cards-catalog\.json$/.test(id.split('?')[0])) return null
      const { core } = splitCatalogForBundle(compactCatalog(JSON.parse(code)))
      return { code: JSON.stringify(core), map: null }
    },
  }
}

/** 카탈로그 수집 기준일. 번들에서는 fetchedAt을 빼므로 빌드할 때 한 번 계산해 상수로 넣습니다. */
const catalogFetchedAt = latestFetchedAt(readRawCatalog() as { fetchedAt?: string }[])

/** 카드 장수(이름 있는 카드만, catalogCards와 동일 기준). pwa.ts가 catalogCards 전체 대신 이 숫자만 씁니다. */
const catalogCardCount = (readRawCatalog() as { name?: string }[]).filter(isNamedCatalogEntry).length

// https://vite.dev/config/
export default defineConfig({
  define: {
    __CATALOG_FETCHED_AT__: JSON.stringify(catalogFetchedAt),
    __CATALOG_CARD_COUNT__: JSON.stringify(catalogCardCount),
  },
  plugins: [compactCatalogPlugin(), react(), tailwindcss(), cardTrackerPwaPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(rootDir, './src'),
      '@data': path.resolve(rootDir, './data'),
    },
  },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('cards-catalog-detail')) {
            return 'cards-catalog-detail'
          }
          if (id.includes('cards-catalog.json')) {
            return 'cards-catalog'
          }
          if (id.includes('@google/generative-ai')) {
            return 'gemini-ai'
          }
          if (id.includes('node_modules')) {
            return 'vendor'
          }
        },
      },
    },
  },
  test: {
    environment: 'happy-dom',
    setupFiles: ['./tests/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        lines: 81,
        branches: 74,
      },
      exclude: [
        'node_modules/**',
        'dist/**',
        'tests/**',
        'data/**',
        '**/*.d.ts',
        'vite.config.ts',
      ],
    },
  },
})
