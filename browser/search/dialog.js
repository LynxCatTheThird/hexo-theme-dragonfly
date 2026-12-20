// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
// 共用原生搜索弹层与统一搜索控制器，各引擎仅负责索引加载与检索排序。
import { escapeHtml, safeUrl } from '../shared/html.js'
import { renderIcon } from '../shared/icons.js'
import { ICON_FOLDER_OPEN, ICON_ANGLE_LEFT, ICON_ANGLE_RIGHT, ICON_LOCK, ICON_FOLDER, ICON_TIMES, ICON_HISTORY } from '../shared/ui-icons.js'
import { highlightInlineText, highlightSearchWords } from './highlight.js'

export { escapeHtml }
export const safeSearchUrl = raw => safeUrl(raw, '')

const HISTORY_KEY = 'dragonfly-search-history'
const MAX_HISTORY = 5
const MAX_FILTER_CATEGORIES = 12
const MAX_ZERO_TAGS = 10

const readHistory = () => {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(v => String(v ?? '').trim())
      .filter(v => v && v.length <= 80)
      .slice(0, MAX_HISTORY)
  } catch {
    return []
  }
}

const writeHistory = list => {
  try {
    if (!list.length) localStorage.removeItem(HISTORY_KEY)
    else localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY)))
  } catch {}
}

const recordHistory = query => {
  const value = String(query ?? '').trim()
  if (!value || value.length > 80) return
  const next = [value, ...readHistory().filter(item => item.toLowerCase() !== value.toLowerCase())].slice(0, MAX_HISTORY)
  writeHistory(next)
}

export const renderSearchMeta = (categories = [], tags = [], highlightTerms = []) => {
  const catList = Array.isArray(categories) ? categories.map(v => String(v ?? '').trim()).filter(Boolean) : []
  const tagList = Array.isArray(tags) ? tags.map(v => String(v ?? '').trim()).filter(Boolean) : []
  if (!catList.length && !tagList.length) return ''

  const parts = []
  if (catList.length) {
    let anyCatMatched = false
    const catHtml = catList.map(cat => {
      const { html, matched } = highlightInlineText(cat, highlightTerms)
      if (matched) anyCatMatched = true
      return `<button type="button" data-search-category="${escapeHtml(cat)}" class="search-meta-cat">${html}</button>`
    }).join('<span class="search-meta-sep" aria-hidden="true">/</span>')
    parts.push(`<span class="search-meta-categories${anyCatMatched ? ' is-matched' : ''}">${renderIcon(ICON_FOLDER_OPEN, 'fas fa-folder-open', 'aria-hidden="true"')}<span>${catHtml}</span></span>`)
  }

  if (tagList.length) {
    const tagsHtml = tagList.map(tag => {
      const { html, matched } = highlightInlineText(tag, highlightTerms)
      return `<button type="button" data-search-tag="${escapeHtml(tag)}" class="search-meta-tag${matched ? ' is-matched' : ''}">#${html}</button>`
    }).join('')
    parts.push(`<span class="search-meta-tags">${tagsHtml}</span>`)
  }

  return `<div class="search-result-meta">${parts.join('')}</div>`
}

export const renderSearchPagination = ($pagination, $paginationList, page, nbPages, visible = true) => {
  if (!$pagination || !$paginationList) return
  if (nbPages <= 1) {
    $pagination.style.display = 'none'
    $paginationList.innerHTML = ''
    return
  }

  const isFirstPage = page === 0
  const isLastPage = page === nbPages - 1

  // 按屏幕宽度控制页码数量。
  const isMobile = window.innerWidth < 768
  const maxVisiblePages = isMobile ? 3 : 5
  let startPage = Math.max(0, page - Math.floor(maxVisiblePages / 2))
  const endPage = Math.min(nbPages - 1, startPage + maxVisiblePages - 1)

  // 调整起始页码，保持可见页数稳定。
  if (endPage - startPage + 1 < maxVisiblePages) {
    startPage = Math.max(0, endPage - maxVisiblePages + 1)
  }

  const parts = []

  // 省略前段页码时保留首页入口。
  if (nbPages > maxVisiblePages && startPage > 0) {
    parts.push('<li class="ais-Pagination-item ais-Pagination-item--page"><a class="ais-Pagination-link" aria-label="Page 1" href="#" data-page="0">1</a></li>')
    if (startPage > 1) {
      parts.push('<li class="ais-Pagination-item ais-Pagination-item--ellipsis"><span class="ais-Pagination-link">...</span></li>')
    }
  }

  // 生成当前页附近的页码。
  for (let i = startPage; i <= endPage; i++) {
    if (i === page) {
      parts.push(`<li class="ais-Pagination-item ais-Pagination-item--page ais-Pagination-item--selected"><span class="ais-Pagination-link" aria-label="Page ${i + 1}">${i + 1}</span></li>`)
    } else {
      parts.push(`<li class="ais-Pagination-item ais-Pagination-item--page"><a class="ais-Pagination-link" aria-label="Page ${i + 1}" href="#" data-page="${i}">${i + 1}</a></li>`)
    }
  }

  // 省略后段页码时保留末页入口。
  if (nbPages > maxVisiblePages && endPage < nbPages - 1) {
    if (endPage < nbPages - 2) {
      parts.push('<li class="ais-Pagination-item ais-Pagination-item--ellipsis"><span class="ais-Pagination-link">...</span></li>')
    }
    parts.push(`<li class="ais-Pagination-item ais-Pagination-item--page"><a class="ais-Pagination-link" aria-label="Page ${nbPages}" href="#" data-page="${nbPages - 1}">${nbPages}</a></li>`)
  }

  // 生成上一页和下一页入口。
  const prevIcon = renderIcon(ICON_ANGLE_LEFT, 'fas fa-angle-left')
  const nextIcon = renderIcon(ICON_ANGLE_RIGHT, 'fas fa-angle-right')
  const prevLink = isFirstPage
    ? `<span class="ais-Pagination-link ais-Pagination-link--disabled" aria-label="Previous Page">${prevIcon}</span>`
    : `<a class="ais-Pagination-link" aria-label="Previous Page" href="#" data-page="${page - 1}">${prevIcon}</a>`
  const nextLink = isLastPage
    ? `<span class="ais-Pagination-link ais-Pagination-link--disabled" aria-label="Next Page">${nextIcon}</span>`
    : `<a class="ais-Pagination-link" aria-label="Next Page" href="#" data-page="${page + 1}">${nextIcon}</a>`

  $paginationList.innerHTML = `<li class="ais-Pagination-item ais-Pagination-item--previousPage ${isFirstPage ? 'ais-Pagination-item--disabled' : ''}">${prevLink}</li>${parts.join('')}<li class="ais-Pagination-item ais-Pagination-item--nextPage ${isLastPage ? 'ais-Pagination-item--disabled' : ''}">${nextLink}</li>`
  $pagination.style.display = visible ? '' : 'none'
}

const isEditableElement = el => Boolean(
  el && typeof el.matches === 'function' && (el.matches('input, textarea, select') || el.isContentEditable)
)

export const createSearchDialog = (dialog, { onOpen, onClose, listSelector = '.search-result-list a[href]' } = {}) => {
  let opener
  let startedOutside = false
  let activeIndex = -1

  const getLinks = () => Array.from(dialog.querySelectorAll(listSelector))

  const resetActive = () => {
    for (const el of dialog.querySelectorAll('.search-hit-active')) {
      el.classList.remove('search-hit-active')
    }
    activeIndex = -1
  }

  const setActive = nextIndex => {
    const links = getLinks()
    resetActive()
    if (!links.length) return
    const index = ((nextIndex % links.length) + links.length) % links.length
    activeIndex = index
    const target = links[index]
    target.classList.add('search-hit-active')
    target.scrollIntoView({ block: 'nearest' })
  }

  const outside = event => {
    const rect = dialog.getBoundingClientRect()
    return event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
  }

  const close = () => { if (dialog.open) dialog.close() }

  const open = trigger => {
    if (dialog.open) return
    opener = trigger || document.activeElement
    dialog.showModal()
    onOpen?.()
  }

  dragonfly.addAppEventListener(dialog, 'pointerdown', event => { startedOutside = outside(event) })
  dragonfly.addAppEventListener(dialog, 'click', event => { if (startedOutside && outside(event)) close() })
  dragonfly.addAppEventListener(dialog, 'close', () => {
    if (dialog.open) return
    resetActive()
    onClose?.()
    if (opener?.isConnected && document.activeElement !== opener) opener.focus({ preventScroll: true })
    opener = null
  })

  dragonfly.addAppEventListener(dialog, 'keydown', event => {
    if (!dialog.open || event.isComposing) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive(activeIndex + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      const links = getLinks()
      setActive(activeIndex <= 0 ? links.length - 1 : activeIndex - 1)
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      if (event.target?.closest?.('button, a[href]')) return
      const links = getLinks()
      const target = links[activeIndex]
      if (target && target.classList.contains('search-hit-active')) {
        event.preventDefault()
        target.click()
      }
    }
  })

  dragonfly.addAppEventListener(document, 'keydown', event => {
    if (event.defaultPrevented || event.isComposing) return
    const key = typeof event.key === 'string' ? event.key.toLowerCase() : ''
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === 'k') {
      event.preventDefault()
      if (dialog.open) close()
      else open()
      return
    }
    if (!dialog.open && !document.querySelector('dialog[open]') && event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !isEditableElement(document.activeElement)) {
      event.preventDefault()
      open()
    }
  })

  dragonfly.addAppEventListener(document, 'theme:page-leave', close)

  return { open, close, resetActive }
}

export const bindSearchTriggers = (open, onPrefetch) => {
  const $searchButton = document.querySelector('#search-button > .search')
  if (!$searchButton) return
  dragonfly.addPageEventListener($searchButton, 'click', open)
  if (typeof onPrefetch === 'function') {
    dragonfly.addPageEventListener($searchButton, 'pointerenter', onPrefetch, { once: true })
    dragonfly.addPageEventListener($searchButton, 'focus', onPrefetch, { once: true })
  }
}

const renderItemHtml = (item, itemNumber) => {
  const safeHref = safeSearchUrl(item.href)
  if (!safeHref) return ''
  const lockIcon = item.encrypted ? `${renderIcon(ICON_LOCK, 'fas fa-lock search-result-lock', 'aria-hidden="true"')} ` : ''
  const metaHtml = renderSearchMeta(item.categories, item.tags, item.highlightTerms)
  const subs = Array.isArray(item.subResults) ? item.subResults.filter(s => s && safeSearchUrl(s.href)) : []

  const subListHtml = subs.length
    ? `<ul class="search-sub-results">${subs.map(sub => {
        const subHref = escapeHtml(safeSearchUrl(sub.href))
        const subExcerpt = sub.excerptHtml ? `<p class="search-result">${sub.excerptHtml}</p>` : ''
        return `<li class="search-sub-result"><a class="search-sub-result-link" href="${subHref}"><span class="search-sub-result-title"><span class="search-sub-result-hash" aria-hidden="true">#</span>${sub.titleHtml}</span>${subExcerpt}</a></li>`
      }).join('')}</ul>`
    : ''

  const snippetsHtml = item.snippetsHtml ? `<div class="search-hit-snippets">${item.snippetsHtml}</div>` : ''

  return `<li class="search-hit-item" value="${itemNumber}"><div class="search-hit-body"><a class="search-hit-link" href="${escapeHtml(safeHref)}"><span class="search-result-title">${lockIcon}${item.titleHtml}</span></a>${metaHtml}${snippetsHtml}${subListHtml}</div></li>`
}

/**
 * 统一挂载命令面板式搜索控制器（MiniSearch / Fuse.js / Pagefind 共用）。
 */
export const mountSearchController = ({
  name,
  config,
  debounceMs = 100,
  maxUnpaginated = 50,
  load,
  search
}) => {
  if (!config) return
  const { preload, pagination, languages = {} } = config
  const enablePagination = Boolean(pagination?.enable)
  const hitsPerPage = Math.max(1, parseInt(pagination?.hits_per_page ?? pagination?.hitsPerPage, 10) || 8)

  const rootSelector = `#${name}-search`
  const $searchDialog = document.querySelector(`${rootSelector} .search-dialog`)
  const $input = document.querySelector(`${rootSelector} .search-input input`)
  const $clearBtn = document.querySelector(`${rootSelector} .search-clear-button`)
  const $searchIcon = document.querySelector(`${rootSelector} .search-input-icon > i`)
  const $loadingStatus = document.getElementById('loading-status')
  const $loadDataItem = document.getElementById('loading-database')
  const $filters = document.getElementById(`${name}-filters`)
  const $zeroState = document.getElementById(`${name}-zero-state`)
  const $results = document.getElementById(`${name}-results`)
  const $body = document.querySelector(`${rootSelector} .search-body`)
  const $pagination = document.getElementById(`${name}-pagination`)
  const $paginationList = document.querySelector(`#${name}-pagination .ais-Pagination-list`)
  const $statsItem = document.getElementById(`${name}-stats`)
  const $closeBtn = document.querySelector(`${rootSelector} .search-close-button`)

  if (!$searchDialog || !$input || !$results || !$statsItem) return

  const initialLoadingHtml = $loadDataItem ? $loadDataItem.innerHTML : ''

  let isReady = false
  let hasFailed = false
  let loadPromise = null
  let facets = { categories: [], tags: [] }
  let activeCategory = ''
  let activeTag = ''
  let currentQuery = ''
  let currentResultSet = null
  let currentPage = 0
  let searchRequestId = 0
  let isComposing = false
  let searchTimeout = null

  const setSearching = busy => {
    if ($loadingStatus) $loadingStatus.hidden = !busy
    if ($searchIcon) $searchIcon.hidden = busy
  }

  const syncClearButton = () => {
    if ($clearBtn) $clearBtn.hidden = !$input.value.length
  }

  const togglePagination = visible => {
    if ($pagination) $pagination.style.display = visible ? '' : 'none'
  }

  const renderFilters = () => {
    if (!$filters) return
    const cats = (facets.categories || []).slice(0, MAX_FILTER_CATEGORIES)
    if (!isReady || (!cats.length && !activeTag)) {
      $filters.hidden = true
      $filters.textContent = ''
      return
    }

    const parts = [
      `<button type="button" class="search-filter-chip${!activeCategory && !activeTag ? ' is-active' : ''}" data-filter-all aria-pressed="${!activeCategory && !activeTag}">${escapeHtml(languages.filter_all || 'All')}</button>`
    ]

    for (const cat of cats) {
      const active = activeCategory === cat
      parts.push(`<button type="button" class="search-filter-chip${active ? ' is-active' : ''}" data-filter-category="${escapeHtml(cat)}" aria-pressed="${active}">${renderIcon(ICON_FOLDER, 'fas fa-folder', 'aria-hidden="true"')}<span>${escapeHtml(cat)}</span></button>`)
    }

    if (activeTag) {
      parts.push(`<button type="button" class="search-filter-chip is-active is-tag-filter" data-clear-tag aria-pressed="true"><span>#${escapeHtml(activeTag)}</span>${renderIcon(ICON_TIMES, 'fas fa-times', 'aria-hidden="true"')}</button>`)
    }

    $filters.innerHTML = parts.join('')
    $filters.hidden = false
  }

  const renderZeroState = () => {
    if (!$zeroState) return
    if (!isReady) {
      $zeroState.hidden = true
      return
    }

    const history = readHistory()
    const quickTags = (facets.tags || []).slice(0, MAX_ZERO_TAGS)
    if (!history.length && !quickTags.length) {
      $zeroState.hidden = true
      $zeroState.textContent = ''
      return
    }

    const blocks = []
    if (history.length) {
      const clearLabel = escapeHtml(languages.clear_history || 'Clear')
      const titleLabel = escapeHtml(languages.recent_searches || 'Recent searches')
      const itemsHtml = history.map(term => (
        `<li class="search-history-row"><button type="button" class="search-history-item" data-history-query="${escapeHtml(term)}">${renderIcon(ICON_HISTORY, 'fas fa-history', 'aria-hidden="true"')}<span>${escapeHtml(term)}</span></button><button type="button" class="search-history-remove" data-history-remove="${escapeHtml(term)}" aria-label="${clearLabel} ${escapeHtml(term)}">${renderIcon(ICON_TIMES, 'fas fa-times', 'aria-hidden="true"')}</button></li>`
      )).join('')
      blocks.push(`<section class="search-zero-section"><div class="search-zero-head"><span class="search-zero-title">${titleLabel}</span><button type="button" class="search-history-clear" data-history-clear>${clearLabel}</button></div><ul class="search-history-list">${itemsHtml}</ul></section>`)
    }

    if (quickTags.length) {
      const tagsHtml = quickTags.map(tag => (
        `<button type="button" class="search-zero-tag" data-search-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`
      )).join('')
      blocks.push(`<section class="search-zero-section search-zero-tags-section"><div class="search-zero-tags">${tagsHtml}</div></section>`)
    }

    $zeroState.innerHTML = blocks.join('')
    $zeroState.hidden = false
  }

  const ensureLoaded = () => {
    if (isReady) return Promise.resolve()
    if (loadPromise) return loadPromise
    hasFailed = false

    loadPromise = Promise.resolve()
      .then(() => load())
      .then(loadedFacets => {
        facets = {
          categories: Array.isArray(loadedFacets?.categories) ? loadedFacets.categories : [],
          tags: Array.isArray(loadedFacets?.tags) ? loadedFacets.tags : []
        }
        isReady = true
        hasFailed = false
        window.dispatchEvent(new Event('search:loaded'))
      })
      .catch(error => {
        console.error(`${name} search initialization failed:`, error)
        isReady = false
        hasFailed = true
        window.dispatchEvent(new Event('search:loaded'))
      })
      .finally(() => {
        loadPromise = null
      })

    return loadPromise
  }

  const prefetchData = () => {
    if (!isReady && !hasFailed) ensureLoaded()
  }

  const { open: openSearch, close: closeSearch, resetActive } = createSearchDialog($searchDialog, {
    onOpen: () => {
      syncClearButton()
      if (isReady) {
        renderFilters()
        if (!$input.value.trim() && !activeCategory && !activeTag) renderZeroState()
        $input.focus({ preventScroll: true })
      } else if (hasFailed) {
        const retryBtn = document.querySelector('#loading-database .search-retry')
        if (retryBtn) retryBtn.focus({ preventScroll: true })
        else ensureLoaded()
      } else {
        ensureLoaded()
      }
    },
    onClose: () => clearTimeout(searchTimeout)
  })

  const clearResults = () => {
    currentResultSet = null
    currentPage = 0
    currentQuery = ''
    $results.textContent = ''
    $statsItem.textContent = ''
    togglePagination(false)
    resetActive()
    renderZeroState()
  }

  const showNoResults = label => {
    currentResultSet = null
    currentPage = 0
    if ($zeroState) $zeroState.hidden = true
    $results.textContent = ''
    const statsDiv = document.createElement('div')
    statsDiv.className = 'search-result-stats'
    statsDiv.textContent = (languages.hits_empty || 'No results found for: ${query}').replace(/\$\{query}/, label)
    $statsItem.replaceChildren(statsDiv)
    togglePagination(false)
    resetActive()
  }

  const renderPage = async (page, requestId) => {
    if (!currentResultSet) return
    const total = currentResultSet.total
    const safePage = enablePagination && page >= 0 && page * hitsPerPage < total ? page : 0
    currentPage = safePage
    const startIdx = enablePagination ? safePage * hitsPerPage : 0
    const endIdx = enablePagination ? (safePage + 1) * hitsPerPage : Math.min(total, maxUnpaginated)

    const items = await currentResultSet.getPage(startIdx, endIdx)
    if (requestId !== searchRequestId) return

    const html = (items || []).map((item, idx) => renderItemHtml(item, startIdx + idx + 1)).filter(Boolean).join('')
    if ($zeroState) $zeroState.hidden = true
    $results.innerHTML = `<ol class="search-result-list">${html}</ol>`
    if ($body) $body.scrollTop = 0
    resetActive()

    const statsText = (languages.hits_stats || '${hits} results found').replace(/\$\{hits}/, total)
    const statsDiv = document.createElement('div')
    statsDiv.className = 'search-result-stats'
    statsDiv.textContent = statsText
    $statsItem.replaceChildren(statsDiv)

    if (enablePagination) {
      const nbPages = Math.ceil(total / hitsPerPage)
      renderSearchPagination($pagination, $paginationList, safePage, nbPages, nbPages > 1)
    } else {
      togglePagination(false)
    }
  }

  const runSearch = async () => {
    if (!isReady) return
    const query = $input.value.trim()
    const requestId = ++searchRequestId
    syncClearButton()

    if (!query && !activeCategory && !activeTag) {
      clearResults()
      setSearching(false)
      return
    }

    currentQuery = query
    setSearching(true)

    try {
      const resultSet = await search(query, { category: activeCategory, tag: activeTag })
      if (requestId !== searchRequestId) return

      const total = Number(resultSet?.total) || 0
      if (!total) {
        const displayLabel = query || [activeCategory, activeTag ? `#${activeTag}` : ''].filter(Boolean).join(' ')
        showNoResults(displayLabel)
      } else {
        currentResultSet = resultSet
        currentPage = 0
        await renderPage(0, requestId)
      }
    } catch (error) {
      if (requestId !== searchRequestId) return
      console.error(`${name} search failed:`, error)
      showNoResults(query || activeCategory || activeTag)
    } finally {
      if (requestId === searchRequestId) setSearching(false)
    }
  }

  const scheduleSearch = () => {
    syncClearButton()
    if (isComposing) return
    clearTimeout(searchTimeout)
    if (!$input.value.trim()) {
      runSearch()
      return
    }
    searchTimeout = setTimeout(runSearch, debounceMs)
  }

  const applyFilter = ({ category = activeCategory, tag = activeTag }) => {
    activeCategory = category
    activeTag = tag
    renderFilters()
    runSearch()
  }

  dragonfly.addAppEventListener($input, 'compositionstart', () => { isComposing = true })
  dragonfly.addAppEventListener($input, 'compositionend', () => {
    isComposing = false
    scheduleSearch()
  })
  dragonfly.addAppEventListener($input, 'input', scheduleSearch)

  if ($clearBtn) {
    dragonfly.addAppEventListener($clearBtn, 'click', () => {
      $input.value = ''
      syncClearButton()
      $input.focus({ preventScroll: true })
      runSearch()
    })
  }

  if ($closeBtn) dragonfly.addAppEventListener($closeBtn, 'click', closeSearch)

  if ($filters) {
    dragonfly.addAppEventListener($filters, 'click', event => {
      const allBtn = event.target.closest('[data-filter-all]')
      if (allBtn) {
        applyFilter({ category: '', tag: '' })
        return
      }
      const catBtn = event.target.closest('[data-filter-category]')
      if (catBtn) {
        const cat = catBtn.dataset.filterCategory || ''
        applyFilter({ category: activeCategory === cat ? '' : cat })
        return
      }
      const clearTagBtn = event.target.closest('[data-clear-tag]')
      if (clearTagBtn) {
        applyFilter({ tag: '' })
      }
    })
  }

  if ($zeroState) {
    dragonfly.addAppEventListener($zeroState, 'click', event => {
      const clearAll = event.target.closest('[data-history-clear]')
      if (clearAll) {
        writeHistory([])
        renderZeroState()
        $input.focus({ preventScroll: true })
        return
      }
      const removeBtn = event.target.closest('[data-history-remove]')
      if (removeBtn) {
        const target = removeBtn.dataset.historyRemove || ''
        writeHistory(readHistory().filter(item => item !== target))
        renderZeroState()
        $input.focus({ preventScroll: true })
        return
      }
      const historyBtn = event.target.closest('[data-history-query]')
      if (historyBtn) {
        $input.value = historyBtn.dataset.historyQuery || ''
        syncClearButton()
        $input.focus({ preventScroll: true })
        runSearch()
        return
      }
      const tagBtn = event.target.closest('[data-search-tag]')
      if (tagBtn) {
        const tag = tagBtn.dataset.searchTag || ''
        applyFilter({ tag: activeTag === tag ? '' : tag })
      }
    })
  }

  dragonfly.addAppEventListener($results, 'click', event => {
    const tagBtn = event.target.closest('[data-search-tag]')
    if (tagBtn) {
      event.preventDefault()
      event.stopPropagation()
      const tag = tagBtn.dataset.searchTag || ''
      applyFilter({ tag: activeTag === tag ? '' : tag })
      return
    }
    const catBtn = event.target.closest('[data-search-category]')
    if (catBtn) {
      event.preventDefault()
      event.stopPropagation()
      const cat = catBtn.dataset.searchCategory || ''
      applyFilter({ category: activeCategory === cat ? '' : cat })
      return
    }
    const link = event.target.closest('a[href]')
    if (link && currentQuery) {
      recordHistory(currentQuery)
    }
  })

  if (enablePagination && $pagination) {
    dragonfly.addAppEventListener($pagination, 'click', async event => {
      event.preventDefault()
      const link = event.target.closest('a[data-page]')
      if (!link || !currentResultSet) return
      const page = parseInt(link.dataset.page, 10)
      if (!Number.isNaN(page) && page >= 0 && currentResultSet.total > 0) {
        const requestId = ++searchRequestId
        setSearching(true)
        try {
          await renderPage(page, requestId)
        } catch (error) {
          if (requestId === searchRequestId) console.error(`${name} page render failed:`, error)
        } finally {
          if (requestId === searchRequestId) setSearching(false)
        }
      }
    })
  }

  dragonfly.addAppEventListener(window, 'search:loaded', () => {
    const $loadingEl = document.getElementById('loading-database')
    if (!isReady) {
      if (!$loadingEl) return
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.className = 'search-retry'
      retry.textContent = languages.retry || 'Retry'
      retry.addEventListener('click', () => {
        retry.disabled = true
        if (initialLoadingHtml) $loadingEl.innerHTML = initialLoadingHtml
        ensureLoaded()
      })
      $loadingEl.replaceChildren(retry)
      if ($searchDialog.open) retry.focus({ preventScroll: true })
      return
    }
    const focusWasInLoading = Boolean($loadingEl && $loadingEl.contains(document.activeElement))
    if ($loadingEl) $loadingEl.remove()
    renderFilters()
    if ($searchDialog.open && (focusWasInLoading || !$searchDialog.contains(document.activeElement))) {
      $input.focus({ preventScroll: true })
    }
    runSearch()
  })

  window.__dfSearchOpen = openSearch
  if (preload) ensureLoaded()
  togglePagination(false)
  syncClearButton()
  bindSearchTriggers(openSearch, prefetchData)
  highlightSearchWords(document.getElementById('article-container'))

  dragonfly.addGlobalFn('encrypt', () => highlightSearchWords(document.getElementById('article-container')), 'search')
  dragonfly.addAppEventListener(window, 'theme:page-load', () => {
    closeSearch()
    $input.value = ''
    activeCategory = ''
    activeTag = ''
    syncClearButton()
    if (isReady) {
      renderFilters()
      clearResults()
    }
    highlightSearchWords(document.getElementById('article-container'))
    bindSearchTriggers(openSearch, prefetchData)
  })
}
