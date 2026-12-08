// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
(() => {
  const escapeHtml = str => String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

  const safeUrl = raw => {
    try {
      const resolved = new URL(String(raw || ''), location.origin)
      return ['http:', 'https:'].includes(resolved.protocol) ? resolved.href : '#'
    } catch {
      return '#'
    }
  }

  const changeContent = (content, labels) => {
    if (!content) return ''
    let result = String(content)
      .replace(/<img[^>]*>/gis, `[${labels.image}]`)
      .replace(/<pre><code>[\s\S]*?<\/pre>/gi, `[${labels.code}]`)
      .replace(/<a[^>]+?>[\s\S]*?<\/a>/gi, `[${labels.link}]`)
      .replace(/<code[^>]*?>[\s\S]*?<\/code>/gi, `[${labels.code}]`)
      .replace(/<[^>]+>/g, '')

    if (result.length > 150) {
      result = Array.from(result).slice(0, 150).join('') + '...'
    }
    return result
  }

  const generateHtml = (array, ele, config) => {
    const { labels, avatar, lazyloadPlugin, lazyloadNative } = config
    if (!array.length) {
      ele.textContent = labels.zero
      return
    }

    const imgAttr = lazyloadPlugin ? 'data-lazy-src' : 'src'
    const lazyAttr = lazyloadNative ? 'loading="lazy"' : ''

    ele.innerHTML = array.map(item => {
      const url = escapeHtml(safeUrl(item.url))
      const avatarHtml = avatar && item.avatar
        ? `<a href="${url}" class="thumbnail"><img ${imgAttr}="${escapeHtml(safeUrl(item.avatar))}" alt="${escapeHtml(item.nick)}" ${lazyAttr}></a>`
        : ''
      const content = escapeHtml(item.content)
      const nick = escapeHtml(item.nick)
      const date = escapeHtml(item.date)
      return `<div class="aside-list-item">${avatarHtml}<div class="content">
        <a class="comment" href="${url}" title="${content}">${content}</a>
        <div class="name"><span>${nick} / </span><time datetime="${date}">${dragonfly.diffDate(item.date, true)}</time></div>
      </div></div>`
    }).join('')

    window.lazyLoadInstance?.update()
  }

  const fetchWaline = async (provider, limit, labels, signal) => {
    const res = await fetch(`${provider.serverURL}/api/comment?type=recent&count=${limit}`, { signal })
    const result = await res.json()
    return (result.data || []).map(e => ({
      content: changeContent(e.comment, labels),
      avatar: e.avatar,
      nick: e.nick,
      url: (e.url || '') + '#' + e.objectId,
      date: e.time || e.insertedAt
    }))
  }

  const fetchTwikoo = async (provider, limit, labels, signal) => {
    if (typeof window.twikoo === 'undefined') {
      await dragonfly.getScript(provider.scriptSrc)
    }
    if (signal.aborted) return []
    const res = await window.twikoo.getRecentComments({
      envId: provider.envId,
      region: provider.region,
      pageSize: limit,
      includeReply: true
    })
    return (res || []).map(e => ({
      content: changeContent(e.comment, labels),
      avatar: e.avatar,
      nick: e.nick,
      url: (e.url || '') + '#' + e.id,
      date: new Date(e.created).toISOString()
    }))
  }

  const fetchArtalk = async (provider, limit, labels, signal) => {
    const avatarDefaultFormat = val => (val && !String(val).startsWith('d=') ? `d=${val}` : (val || ''))
    let avatarCdn = provider.avatarCdn || ''
    let avatarDefault = avatarDefaultFormat(provider.avatarDefault)

    if (!avatarCdn || !avatarDefault) {
      try {
        const res = await fetch(`${provider.server}/api/v2/conf`, { signal })
        const result = await res.json()
        const { mirror, params, default: defaults } = result.frontend_conf.gravatar
        avatarCdn = avatarCdn || mirror
        avatarDefault = avatarDefaultFormat(provider.avatarDefault || params || defaults)
      } catch (err) {
        if (signal.aborted) throw err
        console.error(err)
      }
    }

    const searchParams = new URLSearchParams({
      site_name: provider.site,
      limit: String(limit * 2)
    })
    const res = await fetch(`${provider.server}/api/v2/stats/latest_comments?${searchParams}`, { signal })
    const result = await res.json()
    return (result.data || [])
      .filter(e => !e.is_pending)
      .slice(0, limit)
      .map(e => ({
        avatar: avatarCdn && e.email_encrypted ? `${avatarCdn}${e.email_encrypted}?${avatarDefault}` : '',
        content: changeContent(e.content_marked, labels),
        nick: e.nick,
        url: e.page_url,
        date: e.date
      }))
  }

  const fetchers = {
    waline: fetchWaline,
    twikoo: fetchTwikoo,
    artalk: fetchArtalk
  }

  const init = () => {
    const scriptEl = document.querySelector('script[data-dragonfly-module="newest_comments"]')
    const $dom = document.querySelector('#card-newest-comments .aside-list')
    if (!scriptEl || !$dom) return

    const config = JSON.parse(scriptEl.dataset.newestCommentsConfig || '{}')
    const { provider, limit, storage, labels } = config
    const fetcher = fetchers[provider?.type]
    if (!fetcher) return

    const keyName = `${provider.type}-newest-comments`
    const cached = dragonfly.saveToLocal.get(keyName)
    if (cached) {
      generateHtml(JSON.parse(cached), $dom, config)
      return
    }

    const signal = dragonfly.pageSignal
    fetcher(provider, limit, labels, signal)
      .then(array => {
        dragonfly.saveToLocal.set(keyName, JSON.stringify(array), storage / (60 * 24))
        if (!signal.aborted && $dom.isConnected) generateHtml(array, $dom, config)
      })
      .catch(err => {
        if (signal.aborted || !$dom.isConnected) return
        console.error(err)
        const fallback = dragonfly.saveToLocal.get(keyName)
        if (fallback) generateHtml(JSON.parse(fallback), $dom, config)
        else $dom.textContent = labels.error
      })
  }

  dragonfly.addAppEventListener(document, 'theme:page-load', init)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true })
  else init()
})()
