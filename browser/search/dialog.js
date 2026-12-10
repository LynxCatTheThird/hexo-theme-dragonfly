// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
// 共用原生搜索弹层，各搜索服务负责索引与排序。
import { escapeHtml, safeUrl } from '../shared/html.js'

export { escapeHtml }
export const safeSearchUrl = raw => safeUrl(raw, '')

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
  const prevLink = isFirstPage
    ? '<span class="ais-Pagination-link ais-Pagination-link--disabled" aria-label="Previous Page"><i class="fas fa-angle-left"></i></span>'
    : `<a class="ais-Pagination-link" aria-label="Previous Page" href="#" data-page="${page - 1}"><i class="fas fa-angle-left"></i></a>`
  const nextLink = isLastPage
    ? '<span class="ais-Pagination-link ais-Pagination-link--disabled" aria-label="Next Page"><i class="fas fa-angle-right"></i></span>'
    : `<a class="ais-Pagination-link" aria-label="Next Page" href="#" data-page="${page + 1}"><i class="fas fa-angle-right"></i></a>`

  $paginationList.innerHTML = `<li class="ais-Pagination-item ais-Pagination-item--previousPage ${isFirstPage ? 'ais-Pagination-item--disabled' : ''}">${prevLink}</li>${parts.join('')}<li class="ais-Pagination-item ais-Pagination-item--nextPage ${isLastPage ? 'ais-Pagination-item--disabled' : ''}">${nextLink}</li>`
  $pagination.style.display = visible ? '' : 'none'
}

const isEditableElement = el => Boolean(
  el && typeof el.matches === 'function' && (el.matches('input, textarea, select') || el.isContentEditable)
)

export const createSearchDialog = (dialog, { onOpen, onClose, listSelector = '.search-result-list a[href], .ais-Hits-list a[href]' } = {}) => {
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

  const open = () => {
    if (dialog.open) return
    opener = document.activeElement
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
