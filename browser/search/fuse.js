// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import { mountSearchController } from './dialog.js'
import { createFuseIndex, searchFuseIndex, getFuseFacets } from './fuse-core.js'

const initFuseSearch = () => {
  const config = GLOBAL_CONFIG.fuse
  if (!config) return
  const {
    path,
    top_n_per_article: topN = 1,
    sub_results: subResultsLimit = 3,
    threshold = 0.35,
    min_match_char_length: minMatchCharLength = 1,
    use_extended_search: useExtendedSearch = true
  } = config

  let bundle = null

  mountSearchController({
    name: 'fuse',
    config,
    debounceMs: 100,
    load: async () => {
      const response = await fetch(path)
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      const docs = await response.json()
      bundle = createFuseIndex(Array.isArray(docs) ? docs : [], {
        threshold,
        minMatchCharLength,
        useExtendedSearch
      })
      return getFuseFacets(bundle)
    },
    search: (query, { category, tag }) => {
      const items = searchFuseIndex(bundle, query, {
        topN,
        subResultsLimit,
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

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initFuseSearch, { once: true })
else initFuseSearch()
