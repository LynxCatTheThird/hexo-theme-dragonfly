// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
import { escapeHtml } from './shared/html.js'

export const createSubtitleController = ({ win = window, doc = document, dragonfly = win.dragonfly, fetchImpl = win.fetch?.bind(win) } = {}) => {
  let seq = 0

  const cleanup = () => {
    seq++
    win.typed?.destroy()
    win.typed = null
  }

  const mount = (config, typedSrc) => {
    const target = doc.getElementById('subtitle')
    if (!target) return
    const { effect, source, sub = [], typed_option = {} } = config || {}
    const subContent = typeof sub === 'string' ? [sub] : (Array.isArray(sub) ? sub : [])
    const signal = dragonfly.pageSignal

    const initTyped = strings => {
      win.typed?.destroy()
      win.typed = new win.Typed('#subtitle', Object.assign({
        strings,
        startDelay: 300,
        typeSpeed: 150,
        loop: true,
        backSpeed: 50
      }, typed_option))
    }

    const processSubtitle = (content, extraContents = [], { escapeForTyped = false } = {}) => {
      if (signal?.aborted) return
      if (effect) {
        const format = val => (escapeForTyped ? escapeHtml(val) : val)
        const list = content === subContent ? [] : subContent.slice()
        if (extraContents.length > 0) list.unshift(...extraContents.map(format))
        if (typeof content === 'string') list.unshift(format(content))
        else if (Array.isArray(content)) list.unshift(...content.map(format))
        if (list.length > 0) initTyped(list)
      } else {
        target.textContent = typeof content === 'string'
          ? content
          : (Array.isArray(content) && content.length > 0 ? content[0] : '')
      }
    }

    const run = callback => {
      const currentSeq = ++seq
      const invoke = () => {
        if (!signal?.aborted && currentSeq === seq) callback(currentSeq)
      }
      if (effect && typeof win.Typed !== 'function') {
        dragonfly.getScript(typedSrc).then(invoke).catch(err => console.error('[subtitle] Failed to load typed.js:', err))
      } else {
        invoke()
      }
    }

    const fetchSubtitle = (fetcher, parser) => {
      run(currentSeq => {
        Promise.resolve()
          .then(() => fetcher(signal))
          .then(parser)
          .then(({ content, extra = [] }) => {
            if (signal?.aborted || currentSeq !== seq) return
            processSubtitle(content, extra, { escapeForTyped: true })
          })
          .catch(err => {
            if (signal?.aborted || currentSeq !== seq) return
            console.error('Failed to get the subtitle API:', err)
            processSubtitle(subContent)
          })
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
      run(() => processSubtitle(subContent))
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
    controller.mount(config, scriptEl.dataset.typedSrc)
  }
  dragonfly.addAppEventListener(document, 'theme:page-leave', controller.cleanup)
  dragonfly.addAppEventListener(document, 'theme:page-load', refresh)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true })
  else refresh()
}
