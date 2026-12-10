// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
import { createSearchDialog, escapeHtml, safeSearchUrl, renderSearchPagination } from './dialog.js'

const initAlgolia = () => {
  const { algolia } = GLOBAL_CONFIG
  const { appId, apiKey, indexName, hitsPerPage: rawHitsPerPage = 5, languages } = algolia
  const hitsPerPage = Math.max(1, parseInt(rawHitsPerPage, 10) || 5)

  if (!appId || !apiKey || !indexName) {
    return console.error('Algolia setting is invalid!')
  }

  const CONTENT_FIELDS = ['contentStripTruncate', 'contentStrip', 'content']
  const HIGHLIGHT_PARAMS = {
    highlightPreTag: '<mark>',
    highlightPostTag: '</mark>',
    attributesToHighlight: ['title', 'content', 'contentStrip', 'contentStripTruncate']
  }

  // 复用标签匹配表达式，修复截断后的 HTML。
  const TAG_REGEX = /<\/?([a-zA-Z][a-zA-Z0-9]*)[^>]*\/?>/g

  const $searchDialog = document.querySelector('#algolia-search .search-dialog')
  const $loadingStatus = document.getElementById('loading-status')
  const $hits = document.getElementById('algolia-hits')
  const $hitsEmpty = document.getElementById('algolia-hits-empty')
  const $hitsList = document.querySelector('#algolia-hits .ais-Hits-list')
  const $hitsWrapper = document.querySelector('#algolia-hits .ais-Hits')
  const $pagination = document.getElementById('algolia-pagination')
  const $paginationList = document.querySelector('#algolia-pagination .ais-Pagination-list')
  const $stats = document.querySelector('#algolia-info .ais-Stats-text')
  const $searchInput = document.querySelector('#algolia-search-input .ais-SearchBox-input')
  const $searchForm = document.querySelector('#algolia-search-input .ais-SearchBox-form')

  const showLoading = show => {
    if ($loadingStatus) $loadingStatus.hidden = !show
  }
  const { open: openSearch, close: closeSearch, resetActive } = createSearchDialog($searchDialog, {
    onOpen: () => showLoading(false)
  })

  const searchClickFn = () => {
    const $searchButton = document.querySelector('#search-button > .search')
    if ($searchButton) dragonfly.addPageEventListener($searchButton, 'click', openSearch)
  }

  const searchFnOnce = () => {
    dragonfly.addAppEventListener(document.querySelector('#algolia-search .search-close-button'), 'click', closeSearch)
  }

  const extractContentStr = content => {
    if (!content) return ''
    if (typeof content === 'string') return content.trim()
    if (typeof content === 'object') {
      if (content.value !== undefined) {
        const str = String(content.value).trim()
        return str || ''
      }
      if (content.matchedWords || content.matchLevel || content.fullyHighlighted !== undefined) return ''
      try {
        const str = JSON.stringify(content).trim()
        return (str === '{}' || str === '[]' || str === '""') ? '' : str
      } catch (e) { return '' }
    }
    if (content.toString && typeof content.toString === 'function') {
      const str = content.toString().trim()
      return (str === '[object Object]' || str === '[object Array]') ? '' : str
    }
    return ''
  }

  const extractHighlightValue = highlightObj => {
    if (!highlightObj) return ''
    if (typeof highlightObj === 'string') return highlightObj.trim()
    if (typeof highlightObj === 'object' && highlightObj.value !== undefined) {
      return String(highlightObj.value).trim()
    }
    return ''
  }

  const cutContent = content => {
    const contentStr = extractContentStr(content)
    if (!contentStr) return ''

    const firstOccur = contentStr.indexOf('<mark>')
    let start = firstOccur - 30
    let end = firstOccur + 120
    let pre = ''
    let post = ''

    if (start <= 0) {
      start = 0
      end = 140
    } else {
      pre = '...'
    }

    if (end > contentStr.length) {
      end = contentStr.length
    } else {
      post = '...'
    }

    let substr = contentStr.substring(start, end)

    // 移除截断边界处的不完整标签。
    const firstCloseBracket = substr.indexOf('>')
    const firstOpenBracket = substr.indexOf('<')
    if (firstCloseBracket !== -1 && (firstOpenBracket === -1 || firstCloseBracket < firstOpenBracket)) {
      substr = substr.substring(firstCloseBracket + 1)
    }

    const lastOpenBracket = substr.lastIndexOf('<')
    const lastCloseBracket = substr.lastIndexOf('>')
    if (lastOpenBracket !== -1 && lastOpenBracket > lastCloseBracket) {
      substr = substr.substring(0, lastOpenBracket)
    }

    // 补齐截断内容中的标签。
    const tagStack = []
    let balancedStr = ''
    let lastIndex = 0
    let match

    TAG_REGEX.lastIndex = 0
    while ((match = TAG_REGEX.exec(substr)) !== null) {
      const fullTag = match[0]
      const tagName = match[1]
      const tagStart = match.index

      // 追加当前标签前的文本。
      balancedStr += substr.substring(lastIndex, tagStart)

      if (fullTag.startsWith('</')) {
        // 遇到闭合标签时移除对应的起始标签。
        const idx = tagStack.lastIndexOf(tagName)
        if (idx !== -1) tagStack.splice(idx, 1)
      } else if (!fullTag.endsWith('/>') && !fullTag.startsWith('<!')) {
        // 记录需要闭合的起始标签。
        tagStack.push(tagName)
      }
      balancedStr += fullTag
      lastIndex = tagStart + fullTag.length
    }
    balancedStr += substr.substring(lastIndex)

    // 闭合剩余标签。
    for (let i = tagStack.length - 1; i >= 0; i--) {
      balancedStr += `</${tagStack[i]}>`
    }

    // 修复摘要开头被截断的 mark 标签。
    if (start > 0 || pre) {
      const checkStart = Math.max(0, start - 30)
      const actualFirstOpenBracket = contentStr.indexOf('<', checkStart)
      const actualFirstMark = contentStr.indexOf('<mark>', checkStart)
      if (actualFirstOpenBracket !== -1 && (actualFirstMark === -1 || actualFirstOpenBracket < actualFirstMark)) {
        pre = '...'
      }
    }

    return `${pre}${balancedStr}${post}`
  }

  let searchClient

  if (window['algoliasearch/lite'] && typeof window['algoliasearch/lite'].liteClient === 'function') {
    searchClient = window['algoliasearch/lite'].liteClient(appId, apiKey)
  } else if (typeof window.algoliasearch === 'function') {
    searchClient = window.algoliasearch(appId, apiKey)
  } else {
    return console.error('Algolia search client not found!')
  }

  if (!searchClient) {
    return console.error('Failed to initialize Algolia search client')
  }

  let currentQuery = ''
  let searchRequestId = 0 // 查询序号，用于忽略过期响应。

  const toggleResultsVisibility = (hasResults, showPagination = hasResults) => {
    $pagination.style.display = (hasResults && showPagination) ? '' : 'none'
    $stats.style.display = hasResults ? '' : 'none'
  }

  const renderHits = (hits, query, page = 0) => {
    if (hits.length === 0 && query) {
      $hitsEmpty.textContent = languages.hits_empty.replace(/\$\{query}/, query)
      $hitsEmpty.style.display = ''
      $hitsWrapper.style.display = 'none'
      $stats.style.display = 'none'
      resetActive()
      return
    }

    $hitsEmpty.style.display = 'none'

    const hitsHTML = hits.map((hit, index) => {
      const itemNumber = page * hitsPerPage + index + 1
      const rawLink = hit.permalink || (GLOBAL_CONFIG.root + (hit.path || ''))
      const safeLink = safeSearchUrl(rawLink) || '#'
      const result = hit._highlightResult || hit

      // 优先读取高亮摘要，其次使用原始正文。
      let content = ''
      for (const field of CONTENT_FIELDS) {
        if (result[field]) { content = cutContent(result[field]); break }
        if (hit[field]) { content = cutContent(escapeHtml(extractContentStr(hit[field]))); break }
      }

      // 优先读取高亮标题，其次对原始标题做 HTML 转义。
      let title = 'no-title'
      if (hit._highlightResult?.title) {
        title = extractHighlightValue(hit._highlightResult.title) || 'no-title'
      }
      if (title === 'no-title') {
        if (typeof hit.title === 'string' && hit.title.trim()) {
          title = escapeHtml(hit.title.trim())
        } else if (hit.title?.value) {
          title = escapeHtml(String(hit.title.value).trim()) || 'no-title'
        }
      }

      return `<li class="ais-Hits-item" value="${itemNumber}">
          <a href="${escapeHtml(safeLink)}" class="algolia-hit-item-link">
            <span class="algolia-hits-item-title">${title}</span>
            ${content ? `<div class="algolia-hit-item-content">${content}</div>` : ''}
          </a>
        </li>`
    }).join('')

    $hitsList.innerHTML = hitsHTML
    resetActive()
    $hitsWrapper.style.display = query ? '' : 'none'

    if (hits.length > 0) {
      $stats.style.display = ''
    }
  }

  const renderPagination = (page, nbPages) => renderSearchPagination($pagination, $paginationList, page, nbPages, Boolean(currentQuery))

  const renderStats = (nbHits, processingTimeMS, query) => {
    if (query) {
      const stats = languages.hits_stats
        .replace(/\$\{hits}/, nbHits)
        .replace(/\$\{time}/, processingTimeMS)
      $stats.innerHTML = `<hr>${escapeHtml(stats)}`
      $stats.style.display = ''
    } else {
      $stats.style.display = 'none'
    }
  }

  const performSearch = async (query, page = 0) => {
    const trimmedQuery = query.trim()

    if (!trimmedQuery) {
      currentQuery = ''
      searchRequestId++
      renderHits([], '', 0)
      renderPagination(0, 0)
      renderStats(0, 0, '')
      toggleResultsVisibility(false)
      return
    }

    showLoading(true)
    currentQuery = trimmedQuery
    const requestId = ++searchRequestId

    try {
      let result

      if (searchClient && typeof searchClient.search === 'function') {
        // Algolia v5 多索引搜索。
        const searchResult = await searchClient.search([{
          indexName,
          query: trimmedQuery,
          params: { page, hitsPerPage, ...HIGHLIGHT_PARAMS }
        }])
        result = searchResult.results[0]
      } else if (searchClient && typeof searchClient.initIndex === 'function') {
        // Algolia v4 单索引搜索。
        const index = searchClient.initIndex(indexName)
        result = await index.search(trimmedQuery, { page, hitsPerPage, ...HIGHLIGHT_PARAMS })
      } else {
        throw new Error('Algolia: No compatible search method available')
      }

      // 忽略已被新查询替代的结果。
      if (requestId !== searchRequestId) return

      renderHits(result.hits || [], trimmedQuery, page)

      const actualNbPages = result.nbHits <= hitsPerPage ? 1 : (result.nbPages || 0)
      renderPagination(page, actualNbPages)
      renderStats(result.nbHits || 0, result.processingTimeMS || 0, trimmedQuery)

      const hasResults = result.hits && result.hits.length > 0
      toggleResultsVisibility(hasResults, actualNbPages > 1)
    } catch (error) {
      if (requestId !== searchRequestId) return
      console.error('Algolia search error:', error)
      renderHits([], trimmedQuery, page)
      renderPagination(0, 0)
      renderStats(0, 0, trimmedQuery)
    } finally {
      if (requestId === searchRequestId) {
        showLoading(false)
      }
    }
  }

  let searchTimeout
  const debouncedSearch = (query, delay = 300) => {
    clearTimeout(searchTimeout)
    // 查询为空时立即清空结果。
    if (!query.trim()) {
      performSearch(query)
      return
    }
    searchTimeout = setTimeout(() => performSearch(query), delay)
  }

  const initializeSearch = () => {
    showLoading(false)

    if ($searchInput) {
      dragonfly.addAppEventListener($searchInput, 'input', e => {
        debouncedSearch(e.target.value)
      })
    }

    if ($searchForm) {
      dragonfly.addAppEventListener($searchForm, 'submit', e => {
        e.preventDefault()
        performSearch($searchInput ? $searchInput.value : '')
      })
    }

    // 分页事件委托。
    dragonfly.addAppEventListener($pagination, 'click', e => {
      e.preventDefault()
      const link = e.target.closest('a[data-page]')
      if (link) {
        const page = parseInt(link.dataset.page, 10)
        if (!isNaN(page) && currentQuery) {
          performSearch(currentQuery, page)
        }
      }
    })

    // 初始化搜索状态。
    toggleResultsVisibility(false)
  }

  initializeSearch()
  searchClickFn()
  searchFnOnce()

  dragonfly.addAppEventListener(window, 'theme:page-load', () => {
    closeSearch()
    searchClickFn()
  })
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAlgolia, { once: true })
else initAlgolia()
