// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
// 共用原生搜索弹层，各搜索服务负责索引与排序。
export const escapeHtml = text => String(text ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

export const safeSearchUrl = raw => {
  try {
    const resolved = new URL(String(raw || ''), location.origin)
    return ['http:', 'https:'].includes(resolved.protocol) ? resolved.href : ''
  } catch {
    return ''
  }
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
  const prevLink = isFirstPage
    ? '<span class="ais-Pagination-link ais-Pagination-link--disabled" aria-label="Previous Page"><i class="fas fa-angle-left"></i></span>'
    : `<a class="ais-Pagination-link" aria-label="Previous Page" href="#" data-page="${page - 1}"><i class="fas fa-angle-left"></i></a>`
  const nextLink = isLastPage
    ? '<span class="ais-Pagination-link ais-Pagination-link--disabled" aria-label="Next Page"><i class="fas fa-angle-right"></i></span>'
    : `<a class="ais-Pagination-link" aria-label="Next Page" href="#" data-page="${page + 1}"><i class="fas fa-angle-right"></i></a>`

  $paginationList.innerHTML = `<li class="ais-Pagination-item ais-Pagination-item--previousPage ${isFirstPage ? 'ais-Pagination-item--disabled' : ''}">${prevLink}</li>${parts.join('')}<li class="ais-Pagination-item ais-Pagination-item--nextPage ${isLastPage ? 'ais-Pagination-item--disabled' : ''}">${nextLink}</li>`
  $pagination.style.display = visible ? '' : 'none'
}

export const createSearchDialog = (dialog, { onOpen, onClose } = {}) => {
  let opener, startedOutside = false
  const outside = event => {
    const rect = dialog.getBoundingClientRect()
    return event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
  }
  const close = () => { if (dialog.open) dialog.close() }
  dragonfly.addAppEventListener(dialog, 'pointerdown', event => { startedOutside = outside(event) })
  dragonfly.addAppEventListener(dialog, 'click', event => { if (startedOutside && outside(event)) close() })
  dragonfly.addAppEventListener(dialog, 'close', () => {
    if (dialog.open) return
    onClose?.()
    if (opener?.isConnected && document.activeElement !== opener) opener.focus({ preventScroll: true })
    opener = null
  })
  dragonfly.addAppEventListener(document, 'theme:page-leave', close)
  return {
    open: () => {
      if (dialog.open) return
      opener = document.activeElement
      dialog.showModal()
      onOpen?.()
    },
    close
  }
}
