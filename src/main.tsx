import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './index.css'
import App from './App.tsx'
import { registerServiceWorker } from '@/lib/pwa'
import { consumeShareLink } from '@/lib/share/shareLink'
import { catalogCards, categories } from '@/lib/catalog/loadCatalog'

// 공유 링크(#tab=…&spend=…&compare=…)는 첫 렌더 전에 한 번만 읽어 적용합니다.
const catalogIds = new Set(catalogCards.map((card) => card.sourceId))
const initialShare = consumeShareLink(categories, (id) => catalogIds.has(id))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialShare={initialShare} />
  </StrictMode>,
)

if (import.meta.env.PROD) {
  registerServiceWorker('/sw.js')
}
