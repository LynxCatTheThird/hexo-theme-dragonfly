// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。

const shuffleList = items => {
  const list = items.slice()
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

const commonPrefixLength = (a, b) => {
  const len = Math.min(a.length, b.length)
  let i = 0
  while (i < len && a[i] === b[i]) i++
  return i
}

export const createTypewriter = (target, options = {}, { win = window, doc = document } = {}) => {
  const rawStrings = Array.isArray(options.strings) ? options.strings.map(s => String(s ?? '')).filter(Boolean) : []
  if (!target || !rawStrings.length) return { destroy () {} }

  const startDelay = options.start_delay ?? options.startDelay ?? 300
  const typeSpeed = options.type_speed ?? options.typeSpeed ?? 150
  const backSpeed = options.back_speed ?? options.backSpeed ?? 50
  const backDelay = options.back_delay ?? options.backDelay ?? 700
  const loop = options.loop ?? true
  const shuffle = options.shuffle ?? false
  const smartBackspace = options.smart_backspace ?? options.smartBackspace ?? true
  const showCursor = options.show_cursor ?? options.showCursor ?? true
  const cursorChar = options.cursor_char ?? options.cursorChar ?? '|'

  const strings = (shuffle ? shuffleList(rawStrings) : rawStrings).map(s => Array.from(s))
  const reducedMotion = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)

  let destroyed = false
  let timerId = null
  let cursorEl = null

  const removeCursor = () => {
    cursorEl?.remove?.()
    cursorEl = null
  }

  const destroy = () => {
    destroyed = true
    if (timerId !== null) {
      clearTimeout(timerId)
      timerId = null
    }
    removeCursor()
  }

  if (reducedMotion) {
    target.textContent = strings[0].join('')
    return { destroy }
  }

  if (showCursor && typeof doc.createElement === 'function' && target.parentNode) {
    cursorEl = doc.createElement('span')
    cursorEl.className = 'typed-cursor'
    cursorEl.setAttribute('aria-hidden', 'true')
    cursorEl.textContent = String(cursorChar)
    target.insertAdjacentElement?.('afterend', cursorEl)
  }

  let strIdx = 0
  let charIdx = 0
  let deleting = false
  let stopAt = 0

  const schedule = (fn, delay) => {
    if (destroyed) return
    timerId = setTimeout(() => {
      timerId = null
      if (!destroyed) fn()
    }, Math.max(0, delay))
  }

  const tick = () => {
    const current = strings[strIdx]
    if (!deleting) {
      charIdx++
      target.textContent = current.slice(0, charIdx).join('')
      if (charIdx < current.length) {
        schedule(tick, typeSpeed)
        return
      }
      if (!loop && strIdx === strings.length - 1) return
      if (strings.length === 1 && !loop) return
      const nextIdx = (strIdx + 1) % strings.length
      stopAt = smartBackspace && strings.length > 1 ? commonPrefixLength(current, strings[nextIdx]) : 0
      deleting = true
      schedule(tick, backDelay)
    } else {
      charIdx--
      target.textContent = current.slice(0, Math.max(0, charIdx)).join('')
      if (charIdx > stopAt) {
        schedule(tick, backSpeed)
        return
      }
      deleting = false
      strIdx = (strIdx + 1) % strings.length
      schedule(tick, typeSpeed)
    }
  }

  target.textContent = ''
  schedule(tick, startDelay)

  return { destroy }
}

export const createSubtitleController = ({ win = window, doc = document, dragonfly = win.dragonfly, fetchImpl = win.fetch?.bind(win) } = {}) => {
  let seq = 0
  let activeTypewriter = null

  const cleanup = () => {
    seq++
    activeTypewriter?.destroy()
    activeTypewriter = null
  }

  const mount = config => {
    const target = doc.getElementById('subtitle')
    if (!target) return
    const { effect, source, sub = [], option = {} } = config || {}
    const subContent = typeof sub === 'string' ? [sub] : (Array.isArray(sub) ? sub : [])
    const signal = dragonfly.pageSignal

    const startTyping = strings => {
      activeTypewriter?.destroy()
      activeTypewriter = createTypewriter(target, Object.assign({
        strings,
        startDelay: 300,
        typeSpeed: 150,
        loop: true,
        backSpeed: 50
      }, option), { win, doc })
    }

    const processSubtitle = (content, extraContents = []) => {
      if (signal?.aborted) return
      if (effect) {
        const list = content === subContent ? [] : subContent.slice()
        if (extraContents.length > 0) list.unshift(...extraContents)
        if (typeof content === 'string') list.unshift(content)
        else if (Array.isArray(content)) list.unshift(...content)
        if (list.length > 0) startTyping(list)
      } else {
        target.textContent = typeof content === 'string'
          ? content
          : (Array.isArray(content) && content.length > 0 ? content[0] : '')
      }
    }

    const fetchSubtitle = (fetcher, parser) => {
      const currentSeq = ++seq
      Promise.resolve()
        .then(() => fetcher(signal))
        .then(parser)
        .then(({ content, extra = [] }) => {
          if (signal?.aborted || currentSeq !== seq) return
          processSubtitle(content, extra)
        })
        .catch(err => {
          if (signal?.aborted || currentSeq !== seq) return
          console.error('Failed to get the subtitle API:', err)
          processSubtitle(subContent)
        })
    }

    if (source === 1) {
      fetchSubtitle(
        s => fetchImpl('https://v1.hitokoto.cn', { signal: s }).then(res => res.json()),
        data => {
          if (!data?.hitokoto) throw new Error('Failed to parse the return value of Hitokoto API')
          return { content: data.hitokoto, extra: data.from ? ['出自 ' + data.from] : [] }
        }
      )
    } else if (source === 2) {
      fetchSubtitle(
        s => fetchImpl('https://v.api.aa1.cn/api/yiyan/index.php', { signal: s }).then(res => res.text()),
        data => {
          const match = /<p>(.*?)<\/p>/.exec(data)
          if (match && match[1]) return { content: match[1] }
          throw new Error('Failed to parse the return value of the Yiyan API')
        }
      )
    } else if (source === 3) {
      fetchSubtitle(
        () => dragonfly.getScript('https://sdk.jinrishici.com/v2/browser/jinrishici.js').then(() =>
          new Promise((resolve, reject) => {
            win.jinrishici.load(result => {
              if (result?.data?.content) resolve(result.data.content)
              else reject(new Error('Failed to parse the return value of Jinrishici API'))
            }, err => {
              reject(err || new Error('Failed to load Jinrishici API'))
            })
          })
        ),
        content => ({ content })
      )
    } else if (subContent.length > 0) {
      ++seq
      processSubtitle(subContent)
    }
  }

  return { mount, cleanup }
}

if (typeof document !== 'undefined' && typeof dragonfly !== 'undefined') {
  const controller = createSubtitleController()
  const refresh = () => {
    const scriptEl = document.querySelector('script[data-dragonfly-module="subtitle_runtime"]')
    if (!scriptEl) return
    const config = JSON.parse(scriptEl.dataset.subtitleConfig || '{}')
    controller.mount(config)
  }
  dragonfly.addAppEventListener(document, 'theme:page-leave', controller.cleanup)
  dragonfly.addAppEventListener(document, 'theme:page-load', refresh)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true })
  else refresh()
}
