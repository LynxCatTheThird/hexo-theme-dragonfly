// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import { mountSearchController, escapeHtml, safeSearchUrl } from './dialog.js'
import { highlightInlineText } from './highlight.js'

const stripTaxonomyFromExcerpt = (excerptHtml, categories, tags) => {
  const taxonomy = [...categories, ...tags].map(v => String(v ?? '').trim()).filter(Boolean)
  if (!excerptHtml || !taxonomy.length) return excerptHtml
  const plain = excerptHtml.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  if (!plain) return ''
  const norm = s => s.replace(/[.。…\s]+/g, ' ').trim().toLowerCase()
  const taxonomyJoined = norm(taxonomy.join(' '))
  const plainNorm = norm(plain)
  if (plainNorm === taxonomyJoined || taxonomy.some(item => norm(item) === plainNorm)) return ''
  return excerptHtml
}

const sanitizeExcerpt = html => {
  const tpl = document.createElement('template')
  tpl.innerHTML = String(html ?? '')
  const parts = []
  const walk = node => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        parts.push(escapeHtml(child.nodeValue))
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.tagName === 'MARK') {
          parts.push('<mark class="search-keyword">')
          walk(child)
          parts.push('</mark>')
        } else {
          walk(child)
        }
      }
    }
  }
  walk(tpl.content)
  return parts.join('')
}

const sortFilterKeys = obj => Object.entries(obj || {})
  .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
  .map(([key]) => key)

const initPagefind = () => {
  const config = GLOBAL_CONFIG.pagefind
  if (!config) return
  const { bundlePath, sub_results: subResultsLimit = 3 } = config
  const normalizedBundle = String(bundlePath || '/pagefind').replace(/\/+$/, '')

  let pf = null
  let attemptCount = 0

  mountSearchController({
    name: 'pagefind',
    config,
    debounceMs: 150,
    maxUnpaginated: 30,
    load: async () => {
      const suffix = attemptCount > 0 ? `?retry=${attemptCount}` : ''
      attemptCount++
      const runtimeUrl = `${normalizedBundle}/pagefind.js${suffix}`
      const mod = await import(runtimeUrl)
      await mod.options({
        bundlePath: `${normalizedBundle}/`,
        baseUrl: '/',
        highlightParam: 'highlight'
      })
      await mod.init()
      pf = mod
      const rawFilters = typeof mod.filters === 'function' ? await mod.filters() : {}
      return {
        categories: sortFilterKeys(rawFilters?.category),
        tags: sortFilterKeys(rawFilters?.tag)
      }
    },
    search: async (query, { category, tag }) => {
      const filters = {}
      if (category) filters.category = [category]
      if (tag) filters.tag = [tag]
      const hasFilters = Boolean(category || tag)
      const searchRes = await pf.search(query || null, hasFilters ? { filters } : undefined)
      const rawResults = searchRes?.results || []
      const queryTerms = String(query ?? '').split(/\s+/).filter(Boolean)

      return {
        total: rawResults.length,
        getPage: async (start, end) => {
          const hydrated = await Promise.all(rawResults.slice(start, end).map(result => result.data()))
          return hydrated.map(data => {
            const safeMainUrl = safeSearchUrl(data.url)
            if (!safeMainUrl) return null

            const rawTitle = data.meta?.title || data.url
            const titleHtml = highlightInlineText(rawTitle, queryTerms).html || escapeHtml(rawTitle)
            const isEncrypted = data.meta?.encrypted === 'true'
            const categories = Array.isArray(data.filters?.category) ? data.filters.category : []
            const tags = Array.isArray(data.filters?.tag) ? data.filters.tag : []
            const mainExcerpt = isEncrypted ? '' : stripTaxonomyFromExcerpt(sanitizeExcerpt(data.excerpt), categories, tags)

            const subs = !isEncrypted && subResultsLimit > 0 && queryTerms.length > 0
              ? (data.sub_results || [])
                  .filter(sub => {
                    const safeSub = safeSearchUrl(sub.url)
                    return safeSub && (sub.url.includes('#') || sub.title !== data.meta?.title)
                  })
                  .slice(0, subResultsLimit)
                  .map(sub => ({
                    href: safeSearchUrl(sub.url),
                    titleHtml: highlightInlineText(sub.title || '', queryTerms).html || escapeHtml(sub.title || ''),
                    excerptHtml: sanitizeExcerpt(sub.excerpt)
                  }))
              : []

            const snippetsHtml = !subs.length && mainExcerpt ? `<p class="search-result">${mainExcerpt}</p>` : ''

            return {
              href: safeMainUrl,
              titleHtml,
              snippetsHtml,
              subResults: subs,
              categories,
              tags,
              highlightTerms: queryTerms,
              encrypted: isEncrypted
            }
          }).filter(Boolean)
        }
      }
    }
  })
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPagefind, { once: true })
else initPagefind()
