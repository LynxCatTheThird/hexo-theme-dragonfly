// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import { mountSearchController } from './dialog.js'
import { createMiniSearchIndex, searchMiniIndex, getMiniSearchFacets } from './minisearch-core.js'

const initMiniSearch = () => {
  const config = GLOBAL_CONFIG.minisearch
  if (!config) return
  const {
    path,
    top_n_per_article: topN = 1,
    sub_results: subResultsLimit = 3,
    fuzzy_distance: fuzzyDistance = 1
  } = config

  let index = null

  mountSearchController({
    name: 'minisearch',
    config,
    debounceMs: 100,
    load: async () => {
      const response = await fetch(path)
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      const docs = await response.json()
      index = createMiniSearchIndex(Array.isArray(docs) ? docs : [])
      return getMiniSearchFacets(index)
    },
    search: (query, { category, tag }) => {
      const items = searchMiniIndex(index, query, {
        topN,
        subResultsLimit,
        fuzzyDistance,
        category,
        tag,
        origin: location.origin
      })
      return {
        total: items.length,
        getPage: (start, end) => items.slice(start, end)
      }
    }
  })
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMiniSearch, { once: true })
else initMiniSearch()
