// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import { createSearchDialog, bindSearchTriggers, renderSearchPagination, escapeHtml, safeSearchUrl } from './dialog.js'
import { highlightSearchWords } from './highlight.js'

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

const initPagefind = () => {
  const config = GLOBAL_CONFIG.pagefind
  if (!config) return
  const { bundlePath, sub_results: subResultsLimit = 3, preload, pagination, languages } = config
  const enablePagination = Boolean(pagination?.enable)
  const hitsPerPage = Math.max(1, parseInt(pagination?.hitsPerPage, 10) || 8)
  const normalizedBundle = String(bundlePath || '/pagefind').replace(/\/+$/, '')

  const $searchDialog = document.querySelector('#pagefind-search .search-dialog')
  const $input = document.querySelector('#pagefind-search .search-input input')
  const $results = document.getElementById('pagefind-results')
  const $pagination = document.getElementById('pagefind-pagination')
  const $paginationList = document.querySelector('#pagefind-pagination .ais-Pagination-list')
  const $statsItem = document.getElementById('pagefind-stats')
  const $loadingStatus = document.getElementById('loading-status')
  if (!$searchDialog || !$input || !$results || !$statsItem) return

  let pf = null
  let isReady = false
  let hasFailed = false
  let loadPromise = null
  let attemptCount = 0
  let currentPage = 0
  let currentResults = []
  let currentQuery = ''
  let searchRequestId = 0
  let isComposing = false
  let searchTimeout = null

  const loadRuntime = () => {
    if (isReady && pf) return Promise.resolve(pf)
    if (loadPromise) return loadPromise
    hasFailed = false

    const suffix = attemptCount > 0 ? `?retry=${attemptCount}` : ''
    attemptCount++
    const runtimeUrl = `${normalizedBundle}/pagefind.js${suffix}`

    loadPromise = import(runtimeUrl)
      .then(async mod => {
        await mod.options({
          bundlePath: `${normalizedBundle}/`,
          baseUrl: '/',
          highlightParam: 'highlight'
        })
        await mod.init()
        pf = mod
        isReady = true
        hasFailed = false
        window.dispatchEvent(new Event('search:loaded'))
        return pf
      })
      .catch(error => {
        console.error('Pagefind initialization failed:', error)
        pf = null
        isReady = false
        hasFailed = true
        window.dispatchEvent(new Event('search:loaded'))
      })
      .finally(() => {
        loadPromise = null
      })

    return loadPromise
  }

  const prefetchRuntime = () => {
    if (!isReady && !hasFailed) loadRuntime()
  }

  const { open: openSearch, close: closeSearch, resetActive } = createSearchDialog($searchDialog, {
    onOpen: () => {
      if (isReady) {
        $input.focus({ preventScroll: true })
      } else if (hasFailed) {
        const retryBtn = document.querySelector('#loading-database .search-retry')
        if (retryBtn) retryBtn.focus({ preventScroll: true })
        else loadRuntime()
      } else {
        loadRuntime()
      }
    },
    onClose: () => clearTimeout(searchTimeout)
  })

  const togglePagination = visible => {
    if ($pagination) $pagination.style.display = visible ? '' : 'none'
  }

  const clearResults = () => {
    currentResults = []
    currentPage = 0
    currentQuery = ''
    $results.textContent = ''
    $statsItem.textContent = ''
    togglePagination(false)
    resetActive()
  }

  const showNoResults = query => {
    $results.textContent = ''
    const statsDiv = document.createElement('div')
    statsDiv.className = 'search-result-stats'
    statsDiv.textContent = languages.hits_empty.replace(/\$\{query}/, query)
    $statsItem.replaceChildren(statsDiv)
    togglePagination(false)
    resetActive()
  }

  const renderPage = async (page, requestId) => {
    const safePage = enablePagination && page >= 0 && page * hitsPerPage < currentResults.length ? page : 0
    currentPage = safePage
    const startIdx = enablePagination ? safePage * hitsPerPage : 0
    const endIdx = enablePagination ? (safePage + 1) * hitsPerPage : 30
    const slice = currentResults.slice(startIdx, endIdx)

    const hydrated = await Promise.all(slice.map(result => result.data()))
    if (requestId !== searchRequestId) return

    const html = hydrated.map((data, idx) => {
      const itemNumber = startIdx + idx + 1
      const safeMainUrl = safeSearchUrl(data.url)
      if (!safeMainUrl) return ''

      const title = escapeHtml(data.meta?.title || data.url)
      const lockIcon = data.meta?.encrypted === 'true' ? '<i class="fas fa-lock search-result-lock" aria-hidden="true"></i> ' : ''
      const mainExcerpt = sanitizeExcerpt(data.excerpt)

      const subs = subResultsLimit > 0
        ? (data.sub_results || [])
            .filter(sub => {
              const safeSub = safeSearchUrl(sub.url)
              return safeSub && (sub.url.includes('#') || sub.title !== data.meta?.title)
            })
            .slice(0, subResultsLimit)
        : []

      const subListHtml = subs.length
        ? `<ul class="search-sub-results">${subs.map(sub => {
            const subHref = escapeHtml(safeSearchUrl(sub.url))
            const subTitle = escapeHtml(sub.title || '')
            const subExcerpt = sanitizeExcerpt(sub.excerpt)
            return `<li class="search-sub-result"><a class="search-sub-result-link" href="${subHref}"><span class="search-sub-result-title">${subTitle}</span>${subExcerpt ? `<p class="search-result">${subExcerpt}</p>` : ''}</a></li>`
          }).join('')}</ul>`
        : ''

      const mainExcerptHtml = !subs.length && mainExcerpt ? `<p class="search-result">${mainExcerpt}</p>` : ''

      return `<li class="search-hit-item" value="${itemNumber}"><div class="search-hit-body"><a class="search-hit-link" href="${escapeHtml(safeMainUrl)}"><span class="search-result-title">${lockIcon}${title}</span>${mainExcerptHtml}</a>${subListHtml}</div></li>`
    }).filter(Boolean).join('')

    $results.innerHTML = `<ol class="search-result-list">${html}</ol>`
    resetActive()

    const stats = languages.hits_stats.replace(/\$\{hits}/, currentResults.length)
    $statsItem.innerHTML = `<hr><div class="search-result-stats">${escapeHtml(stats)}</div>`

    if (enablePagination) {
      const nbPages = Math.ceil(currentResults.length / hitsPerPage)
      renderSearchPagination($pagination, $paginationList, safePage, nbPages, nbPages > 1)
    } else {
      togglePagination(false)
    }
  }

  const runSearch = async () => {
    if (!isReady || !pf) return
    const query = $input.value.trim()
    const requestId = ++searchRequestId

    if (!query) {
      clearResults()
      if ($loadingStatus) $loadingStatus.hidden = true
      return
    }

    currentQuery = query
    if ($loadingStatus) $loadingStatus.hidden = false

    try {
      const searchRes = await pf.search(query)
      if (requestId !== searchRequestId) return

      currentResults = searchRes?.results || []
      currentPage = 0

      if (!currentResults.length) {
        showNoResults(query)
      } else {
        await renderPage(0, requestId)
      }
    } catch (error) {
      if (requestId !== searchRequestId) return
      console.error('Pagefind search failed:', error)
      showNoResults(query)
    } finally {
      if (requestId === searchRequestId && $loadingStatus) {
        $loadingStatus.hidden = true
      }
    }
  }

  const scheduleSearch = () => {
    if (isComposing) return
    clearTimeout(searchTimeout)
    if (!$input.value.trim()) {
      runSearch()
      return
    }
    searchTimeout = setTimeout(runSearch, 150)
  }

  dragonfly.addAppEventListener($input, 'compositionstart', () => { isComposing = true })
  dragonfly.addAppEventListener($input, 'compositionend', () => {
    isComposing = false
    scheduleSearch()
  })
  dragonfly.addAppEventListener($input, 'input', scheduleSearch)

  const $closeBtn = document.querySelector('#pagefind-search .search-close-button')
  if ($closeBtn) dragonfly.addAppEventListener($closeBtn, 'click', closeSearch)

  if (enablePagination && $pagination) {
    dragonfly.addAppEventListener($pagination, 'click', async event => {
      event.preventDefault()
      const link = event.target.closest('a[data-page]')
      if (!link) return
      const page = parseInt(link.dataset.page, 10)
      if (!Number.isNaN(page) && page >= 0 && currentResults.length > 0 && currentQuery) {
        const requestId = ++searchRequestId
        if ($loadingStatus) $loadingStatus.hidden = false
        try {
          await renderPage(page, requestId)
        } catch (error) {
          if (requestId === searchRequestId) console.error('Pagefind page render failed:', error)
        } finally {
          if (requestId === searchRequestId && $loadingStatus) $loadingStatus.hidden = true
        }
      }
    })
  }

  dragonfly.addAppEventListener(window, 'search:loaded', () => {
    const $loadDataItem = document.getElementById('loading-database')
    if (!$loadDataItem) return
    if (!isReady) {
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.className = 'search-retry'
      retry.textContent = languages.retry
      retry.addEventListener('click', () => {
        retry.disabled = true
        loadRuntime()
      })
      $loadDataItem.replaceChildren(retry)
      if ($searchDialog.open) retry.focus({ preventScroll: true })
      return
    }
    if ($loadDataItem.nextElementSibling) $loadDataItem.nextElementSibling.style.visibility = 'visible'
    $loadDataItem.remove()
    if ($searchDialog.open) $input.focus({ preventScroll: true })
    runSearch()
  })

  if (preload) loadRuntime()
  togglePagination(false)
  bindSearchTriggers(openSearch, prefetchRuntime)
  highlightSearchWords(document.getElementById('article-container'))

  dragonfly.addGlobalFn('encrypt', () => highlightSearchWords(document.getElementById('article-container')), 'search')
  dragonfly.addAppEventListener(window, 'theme:page-load', () => {
    closeSearch()
    highlightSearchWords(document.getElementById('article-container'))
    bindSearchTriggers(openSearch, prefetchRuntime)
  })
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPagefind, { once: true })
else initPagefind()
