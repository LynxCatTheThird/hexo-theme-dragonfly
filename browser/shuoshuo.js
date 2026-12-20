// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
import { escapeHtml, safeUrl, safeMediaUrl } from './shared/html.js'
import { renderIcon } from './shared/icons.js'
import { ICON_COMMENTS, ICON_CHEVRON_LEFT, ICON_CHEVRON_RIGHT, ICON_CIRCLE_EXCLAMATION } from './shared/ui-icons.js'

(() => {
  const sortDataByDate = data => data.slice().sort((a, b) => new Date(b.date) - new Date(a.date))

  const filterDataByLimit = (data, limit) => {
    if (!limit || !limit.type) return data
    if (limit.type === 'num') return data.slice(0, limit.value)
    if (limit.type === 'date') {
      const limitDate = new Date(limit.value)
      return data.filter(item => new Date(item.date) >= limitDate)
    }
    return data
  }

  const createDateFormatter = timeZone => {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    })
    return date => {
      const fullDate = String(date ?? '').length === 10 ? `${date} 00:00:00` : date
      const parsed = new Date(fullDate)
      if (Number.isNaN(parsed.getTime())) return String(date ?? '')
      const [day, month, year, hour, minute, second] = formatter.format(parsed).match(/\d+/g)
      return `${year}-${month}-${day} ${hour}:${minute}:${second}`
    }
  }

  const sanitizeRemoteHtml = str => {
    const doc = new DOMParser().parseFromString(String(str ?? ''), 'text/html')
    doc.querySelectorAll('script, iframe, object, embed, style, link, meta, base, form, template').forEach(el => el.remove())
    for (const el of doc.body.querySelectorAll('*')) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase()
        if (name.startsWith('on') || name === 'srcdoc') {
          el.removeAttribute(attr.name)
          continue
        }
        if (name === 'href' || name === 'xlink:href' || name === 'action' || name === 'formaction') {
          const safe = safeUrl(attr.value, '')
          if (!safe) el.removeAttribute(attr.name)
        } else if (name === 'src') {
          const safe = safeMediaUrl(attr.value, '')
          if (!safe) el.removeAttribute(attr.name)
        }
      }
    }
    return doc.body.innerHTML
  }

  const addLazyload = (str, lazyConfig, isRemote = false) => {
    const html = isRemote ? sanitizeRemoteHtml(str) : String(str ?? '')
    if (!lazyConfig.enable || lazyConfig.field !== 'site' || html.indexOf('<img') === -1) return html
    const doc = new DOMParser().parseFromString(html, 'text/html')
    doc.querySelectorAll('img').forEach(img => {
      if (!img.hasAttribute('loading')) img.setAttribute('loading', 'lazy')
      if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async')
    })
    return doc.body.innerHTML
  }

  const runDestroy = shuoshuoComment => {
    if (!shuoshuoComment) return
    for (const [key, fn] of Object.entries(shuoshuoComment)) {
      if (key.startsWith('destroy')) fn()
    }
  }

  const mountCommentHandler = () => {
    const template = document.getElementById('shuoshuo-comment-template')
    if (!template) return
    const commentDiv = template.innerHTML
    window.addCommentToShuoshuo = e => {
      const btn = e.target.closest('.shuoshuo-comment-btn')
      if (!btn) return
      const ele = btn.closest('.container')?.nextElementSibling
      if (!ele) return
      const { shuoshuoComment } = window
      const shouldOpen = ele.classList.contains('no-comment')
      runDestroy(shuoshuoComment)
      if (shouldOpen) {
        ele.classList.remove('no-comment')
        ele.innerHTML = commentDiv
        const key = `${location.pathname.replace(/\/$/, '')}?key=${ele.getAttribute('data-key')}`
        dragonfly.switchComments(ele, key)
        shuoshuoComment?.loadComment?.(ele, key)
      }
    }
  }

  const init = () => {
    const scriptEl = document.querySelector('script[data-dragonfly-module="shuoshuo_runtime"]')
    const article = document.getElementById('article-container')
    if (!scriptEl || !article) return

    const config = JSON.parse(scriptEl.dataset.shuoshuoConfig || '{}')
    const pageSignal = dragonfly.pageSignal
    const formatToTimeZone = createDateFormatter(config.timezone)

    mountCommentHandler()
    dragonfly.addPageEventListener(article, 'click', e => {
      if (e.target.closest('.shuoshuo-comment-btn')) window.addCommentToShuoshuo?.(e)
    })

    const delay = (fn, ms) => {
      const cancel = () => clearTimeout(timer)
      const timer = setTimeout(() => {
        pageSignal.removeEventListener('abort', cancel)
        if (!pageSignal.aborted) fn()
      }, ms)
      pageSignal.addEventListener('abort', cancel, { once: true })
    }

    let currentPage = 1
    const itemsPerPage = 8
    let totalPages = 0
    let data = []

    const renderData = dataSlice => {
      if (pageSignal.aborted || !article.isConnected) return
      const isRemote = Boolean(config.shuoshuoUrl)
      const content = dataSlice.map(item => {
        const formattedDate = formatToTimeZone(item.date)
        const rawDateValid = !Number.isNaN(new Date(item.date).getTime())
        const diffTarget = rawDateValid ? item.date : formattedDate
        const tags = item.tags?.map(tag => `<span class="shuoshuo-tag">${escapeHtml(tag)}</span>`).join('') || ''
        const commentLabel = escapeHtml(config.commentLabel || 'Comment')
        const commentButton = item.key && config.commentsEnabled
          ? `<button type="button" class="shuoshuo-comment-btn" aria-label="${commentLabel}">${renderIcon(ICON_COMMENTS, 'fa-solid fa-comments')}</button>`
          : ''
        const commentContainer = item.key
          ? `<div class="shuoshuo-comment no-comment" data-key="${escapeHtml(item.key)}"></div>`
          : ''
        const avatarSrc = escapeHtml(safeMediaUrl(item.avatar || config.avatar, ''))

        return `
          <div class="shuoshuo-item">
            <div class="container">
              <div class="shuoshuo-item-header">
                <div class="shuoshuo-avatar">
                  <img class="no-lightbox" src="${avatarSrc}">
                </div>
                <div class="shuoshuo-info">
                  <div class="shuoshuo-author">${escapeHtml(item.author || config.author)}</div>
                  <time class="shuoshuo-date" title="${escapeHtml(formattedDate)}">
                    ${dragonfly.diffDate(diffTarget, true)}
                  </time>
                </div>
              </div>
              <div class="shuoshuo-content">${addLazyload(item.content, config.lazyload || {}, isRemote)}</div>
              <div class="shuoshuo-footer ${tags ? 'flex-between' : 'flex-end'}">
                ${tags ? `<div class="shuoshuo-tags">${tags}</div>` : ''}
                ${commentButton}
              </div>
            </div>
            ${commentContainer}
          </div>`
      }).join('')

      article.innerHTML = content
      document.dispatchEvent(new Event('shuoshuo:rendered'))
    }

    const setupNavEvents = nav => {
      dragonfly.addPageEventListener(nav.querySelector('.shuoshuo-prev-btn'), 'click', () => {
        if (currentPage > 1) { currentPage--; renderPage(currentPage) }
      })
      dragonfly.addPageEventListener(nav.querySelector('.shuoshuo-next-btn'), 'click', () => {
        if (currentPage < totalPages) { currentPage++; renderPage(currentPage) }
      })

      const input = nav.querySelector('.shuoshuo-page-input')
      dragonfly.addPageEventListener(input, 'focus', e => { e.target.placeholder = '' })
      dragonfly.addPageEventListener(input, 'blur', e => {
        if (!e.target.value.trim()) e.target.placeholder = currentPage
      })

      dragonfly.addPageEventListener(input, 'input', e => {
        const value = parseInt(e.target.value, 10) || 0
        let wasInvalid = false
        if (value > totalPages) { e.target.value = totalPages; wasInvalid = true }
        else if (value < 1 && e.target.value !== '') { e.target.value = 1; wasInvalid = true }
        if (wasInvalid) {
          e.target.classList.add('invalid')
          delay(() => e.target.classList.remove('invalid'), 500)
        }
      })

      dragonfly.addPageEventListener(input, 'keydown', e => {
        const value = e.target.value + e.key
        if (['Enter', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.key) || e.ctrlKey || e.metaKey) {
          if (e.key === 'Enter') {
            const inputValue = e.target.value.trim()
            const inputPage = inputValue === '' ? currentPage : parseInt(inputValue, 10)
            if (inputPage >= 1 && inputPage <= totalPages && inputPage !== currentPage) {
              currentPage = inputPage
              renderPage(currentPage)
            } else if (inputValue === '') {
              renderPage(currentPage)
            }
          }
          return
        }
        if (!/^\d$/.test(e.key)) { e.preventDefault(); return }
        const newValue = parseInt(value, 10) || 0
        if (newValue > totalPages || (value.length > 1 && newValue === 0)) {
          e.preventDefault()
          e.target.classList.add('invalid')
          delay(() => e.target.classList.remove('invalid'), 500)
        }
      })
    }

    const renderNavigation = () => {
      let nav = article.nextElementSibling
      const pageInfoText = (config.pageInfoTemplate || '')
        .replace(/\$\{current}/g, currentPage)
        .replace(/\$\{total}/g, totalPages)

      if (!nav || !nav.classList.contains('shuoshuo-navigation')) {
        nav = document.createElement('div')
        nav.className = 'shuoshuo-navigation'
        nav.innerHTML = `
          <button type="button" class="shuoshuo-prev-btn">${renderIcon(ICON_CHEVRON_LEFT, 'fa-solid fa-chevron-left')}</button>
          <span class="shuoshuo-page-info"></span>
          <input type="number" class="shuoshuo-page-input" min="1">
          <button type="button" class="shuoshuo-next-btn">${renderIcon(ICON_CHEVRON_RIGHT, 'fa-solid fa-chevron-right')}</button>
        `
        article.insertAdjacentElement('afterend', nav)
        setupNavEvents(nav)
      }

      nav.querySelector('.shuoshuo-page-info').textContent = pageInfoText
      nav.querySelector('.shuoshuo-prev-btn').disabled = currentPage === 1
      nav.querySelector('.shuoshuo-next-btn').disabled = currentPage === totalPages
      const input = nav.querySelector('.shuoshuo-page-input')
      input.max = totalPages
      input.placeholder = currentPage
    }

    const renderPage = page => {
      runDestroy(window.shuoshuoComment)
      const start = (page - 1) * itemsPerPage
      renderData(data.slice(start, start + itemsPerPage))
      renderNavigation()
    }

    const loadShuoshuo = async () => {
      try {
        let originData = []
        if (config.shuoshuoUrl) {
          article.innerHTML = `<div class="shuoshuo-loading" aria-busy="true">${Array.from({ length: 3 }, () => `
            <div class="shuoshuo-skeleton-card" aria-hidden="true">
              <div class="shuoshuo-skeleton-header">
                <span class="df-skeleton shuoshuo-skeleton-avatar"></span>
                <div class="shuoshuo-skeleton-meta">
                  <span class="df-skeleton df-skeleton-line" style="width:96px"></span>
                  <span class="df-skeleton df-skeleton-line" style="width:140px;height:10px"></span>
                </div>
              </div>
              <span class="df-skeleton df-skeleton-line" style="width:92%"></span>
              <span class="df-skeleton df-skeleton-line" style="width:68%"></span>
            </div>`).join('')}</div>`
          const response = await fetch(config.shuoshuoUrl, { signal: pageSignal })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          originData = await response.json()
        } else {
          const dataElement = document.getElementById('shuoshuo-data')
          originData = dataElement ? JSON.parse(dataElement.textContent) : []
        }

        if (pageSignal.aborted || !article.isConnected) return
        data = filterDataByLimit(sortDataByDate(originData), config.limit)
        totalPages = Math.ceil(data.length / itemsPerPage)

        if (data.length === 0) {
          article.innerHTML = '<div class="shuoshuo-empty"></div>'
          return
        }
        renderPage(currentPage)
      } catch (error) {
        if (pageSignal.aborted || !article.isConnected) return
        console.error(error)
        article.innerHTML = `<div class="shuoshuo-error">${renderIcon(ICON_CIRCLE_EXCLAMATION, 'fa-solid fa-circle-exclamation')}</div>`
      }
    }

    loadShuoshuo()
  }

  const cleanup = () => {
    runDestroy(window.shuoshuoComment)
    const article = document.getElementById('article-container')
    const nav = article?.nextElementSibling
    if (nav?.classList.contains('shuoshuo-navigation')) nav.remove()
  }

  dragonfly.addAppEventListener(document, 'theme:page-leave', cleanup)
  dragonfly.addAppEventListener(document, 'theme:page-load', init)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true })
  else init()
})()
