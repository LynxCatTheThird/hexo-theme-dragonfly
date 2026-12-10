// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import { createSearchDialog, bindSearchTriggers, renderSearchPagination, escapeHtml } from './dialog.js'
import { createMiniSearchIndex, searchMiniIndex } from './minisearch-core.js'
import { highlightSearchWords } from './highlight.js'

const initMiniSearch = () => {
  const config = GLOBAL_CONFIG.minisearch
  if (!config) return
  const { path, top_n_per_article: topN = 1, preload, pagination, languages } = config
  const enablePagination = Boolean(pagination?.enable)
  const hitsPerPage = Math.max(1, parseInt(pagination?.hitsPerPage, 10) || 8)

  const $searchDialog = document.querySelector('#minisearch-search .search-dialog')
  const $input = document.querySelector('#minisearch-search .search-input input')
  const $results = document.getElementById('minisearch-results')
  const $pagination = document.getElementById('minisearch-pagination')
  const $paginationList = document.querySelector('#minisearch-pagination .ais-Pagination-list')
  const $statsItem = document.getElementById('minisearch-stats')
  const $loadingStatus = document.getElementById('loading-status')
  if (!$searchDialog || !$input || !$results || !$statsItem) return

  let index = null
  let isfetched = false
  let hasFailed = false
  let fetchPromise = null
  let currentPage = 0
  let currentResultItems = []
  let isComposing = false
  let searchTimeout = null

  const fetchData = () => {
    if (isfetched) return Promise.resolve()
    if (fetchPromise) return fetchPromise
    hasFailed = false

    fetchPromise = fetch(path)
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`)
        return response.json()
      })
      .then(docs => {
        index = createMiniSearchIndex(Array.isArray(docs) ? docs : [])
        isfetched = true
        hasFailed = false
        window.dispatchEvent(new Event('search:loaded'))
      })
      .catch(error => {
        console.error('MiniSearch index fetch failed:', error)
        isfetched = false
        hasFailed = true
        index = null
        window.dispatchEvent(new Event('search:loaded'))
      })
      .finally(() => {
        fetchPromise = null
      })

    return fetchPromise
  }

  const prefetchData = () => {
    if (!isfetched && !hasFailed) fetchData()
  }

  const { open: openSearch, close: closeSearch, resetActive } = createSearchDialog($searchDialog, {
    onOpen: () => {
      if (isfetched) {
        $input.focus({ preventScroll: true })
      } else if (hasFailed) {
        const retryBtn = document.querySelector('#loading-database .search-retry')
        if (retryBtn) retryBtn.focus({ preventScroll: true })
        else fetchData()
      } else {
        fetchData()
      }
    },
    onClose: () => clearTimeout(searchTimeout)
  })

  const togglePagination = visible => {
    if ($pagination) $pagination.style.display = visible ? '' : 'none'
  }

  const renderResults = resultItems => {
    const itemsToDisplay = enablePagination
      ? resultItems.slice(currentPage * hitsPerPage, (currentPage + 1) * hitsPerPage)
      : resultItems

    if (enablePagination && itemsToDisplay.length === 0 && resultItems.length > 0) {
      currentPage = 0
      renderResults(resultItems)
      return
    }

    const html = itemsToDisplay.map((item, idx) => {
      const itemNumber = enablePagination ? currentPage * hitsPerPage + idx + 1 : idx + 1
      const lockIcon = item.encrypted ? '<i class="fas fa-lock search-result-lock" aria-hidden="true"></i> ' : ''
      return `<li class="search-hit-item" value="${itemNumber}"><a class="search-hit-link" href="${escapeHtml(item.href)}"><span class="search-result-title">${lockIcon}${item.titleHtml}</span>${item.snippetsHtml}</a></li>`
    }).join('')

    $results.innerHTML = `<ol class="search-result-list">${html}</ol>`
    resetActive()

    const stats = languages.hits_stats.replace(/\$\{hits}/, resultItems.length)
    $statsItem.innerHTML = `<hr><div class="search-result-stats">${escapeHtml(stats)}</div>`

    if (enablePagination) {
      const nbPages = Math.ceil(resultItems.length / hitsPerPage)
      renderSearchPagination($pagination, $paginationList, currentPage, nbPages, nbPages > 1)
    } else {
      togglePagination(false)
    }
  }

  const clearResults = () => {
    $results.textContent = ''
    $statsItem.textContent = ''
    togglePagination(false)
    currentResultItems = []
    currentPage = 0
    resetActive()
  }

  const showNoResults = query => {
    $results.textContent = ''
    const statsDiv = document.createElement('div')
    statsDiv.className = 'search-result-stats'
    statsDiv.textContent = languages.hits_empty.replace(/\$\{query}/, query)
    $statsItem.replaceChildren(statsDiv)
    togglePagination(false)
    currentResultItems = []
    currentPage = 0
    resetActive()
  }

  const runSearch = () => {
    if (!isfetched || !index) return
    const query = $input.value.trim()
    if (!query) {
      clearResults()
      if ($loadingStatus) $loadingStatus.hidden = true
      return
    }

    if ($loadingStatus) $loadingStatus.hidden = false
    const resultItems = searchMiniIndex(index, query, { topN, origin: location.origin })
    currentResultItems = resultItems
    currentPage = 0

    if (!resultItems.length) {
      showNoResults(query)
    } else {
      renderResults(resultItems)
    }
    if ($loadingStatus) $loadingStatus.hidden = true
  }

  const scheduleSearch = () => {
    if (isComposing) return
    clearTimeout(searchTimeout)
    if (!$input.value.trim()) {
      runSearch()
      return
    }
    searchTimeout = setTimeout(runSearch, 100)
  }

  dragonfly.addAppEventListener($input, 'compositionstart', () => { isComposing = true })
  dragonfly.addAppEventListener($input, 'compositionend', () => {
    isComposing = false
    scheduleSearch()
  })
  dragonfly.addAppEventListener($input, 'input', scheduleSearch)

  const $closeBtn = document.querySelector('#minisearch-search .search-close-button')
  if ($closeBtn) dragonfly.addAppEventListener($closeBtn, 'click', closeSearch)

  if (enablePagination && $pagination) {
    dragonfly.addAppEventListener($pagination, 'click', event => {
      event.preventDefault()
      const link = event.target.closest('a[data-page]')
      if (!link) return
      const page = parseInt(link.dataset.page, 10)
      if (!Number.isNaN(page) && currentResultItems.length > 0) {
        currentPage = page
        renderResults(currentResultItems)
      }
    })
  }

  dragonfly.addAppEventListener(window, 'search:loaded', () => {
    const $loadDataItem = document.getElementById('loading-database')
    if (!$loadDataItem) return
    if (!isfetched) {
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.className = 'search-retry'
      retry.textContent = languages.retry
      retry.addEventListener('click', () => {
        retry.disabled = true
        fetchData()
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

  if (preload) fetchData()
  togglePagination(false)
  bindSearchTriggers(openSearch, prefetchData)
  highlightSearchWords(document.getElementById('article-container'))

  dragonfly.addGlobalFn('encrypt', () => highlightSearchWords(document.getElementById('article-container')), 'search')
  dragonfly.addAppEventListener(window, 'theme:page-load', () => {
    closeSearch()
    highlightSearchWords(document.getElementById('article-container'))
    bindSearchTriggers(openSearch, prefetchData)
  })
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMiniSearch, { once: true })
else initMiniSearch()
