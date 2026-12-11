// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const pug = require('pug')
const { orderPostTags, filterVisibleTags } = require('../scripts/common/tags')
const { resolveAiNotice, buildAigcMeta } = require('../scripts/common/ai_notice')
const defaults = require('../scripts/common/default_config')

const collectYamlKeys = content => {
  const keys = []
  const stack = []
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const match = rawLine.match(/^(\s*)([A-Za-z0-9_]+):/)
    if (!match) continue
    const indent = match[1].length
    const key = match[2]
    while (stack.length && stack[stack.length - 1].indent >= indent) {
      stack.pop()
    }
    stack.push({ indent, key })
    keys.push(stack.map(item => item.key).join('.'))
  }
  return keys
}

test('orderPostTags 保持 Front-matter 原始标签顺序并兼容多种格式', () => {
  // 模拟 Hexo 按 Tag 集合全局插入顺序返回乱序 tags.data，以及外部 YAML 渲染器。
  const yamlRender = {
    renderSync: ({ text }) => {
      const result = {}
      const lines = text.split(/\r?\n/)
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^(tags?):\s*(.*)$/)
        if (!m) continue
        if (m[2].trim()) {
          result[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '')
        } else {
          result[m[1]] = []
          for (let j = i + 1; j < lines.length; j++) {
            const item = lines[j].match(/^\s+-\s+(.+)$/)
            if (item) result[m[1]].push(item[1].trim())
            else break
          }
        }
      }
      return result
    }
  }
  const hexoMock = { render: yamlRender }

  // 共享标签被全局先创建的标签插到前面时，仍按本文 Front-matter 顺序输出。
  const postA = {
    raw: '---\ntitle: 记梦\ntags:\n  - 随感\n  - A0\n---\n正文',
    tags: { data: [{ name: 'A0', path: 'tags/A0/' }, { name: '随感', path: 'tags/随感/' }, { name: '插件追加', path: 'tags/extra/' }] }
  }
  assert.deepEqual(orderPostTags(postA, hexoMock).map(t => t.name), ['随感', 'A0', '插件追加'])

  // 兼容无前导 ---、CRLF 换行、单数 tag 及数字标签（使用回退解析器，不依赖 hexo.render）。
  const postB = {
    raw: 'title: 测试\r\ntag: 2026\r\n---\r\n正文',
    tags: { data: [{ name: '2026', path: 'tags/2026/' }] }
  }
  assert.deepEqual(orderPostTags(postB, {}).map(t => t.name), ['2026'])

  // 加密文章同样完整保留 raw 中的标签顺序。
  const postEncrypted = {
    raw: '---\r\ntitle: 加密测试\r\ntags:\r\n  - 前端\r\n  - A1\r\npassword: 114514\r\n---\r\n加密内容',
    encrypt: true,
    tags: { data: [{ name: 'A1', path: 'tags/A1/' }, { name: '前端', path: 'tags/前端/' }] }
  }
  assert.deepEqual(orderPostTags(postEncrypted, hexoMock).map(t => t.name), ['前端', 'A1'])
})

test('resolveAiNotice 支持 Front-matter 字段、对象覆盖、显式关闭及标签回退', () => {
  assert.equal(resolveAiNotice({ ai: false, tags: { data: [{ name: 'A2' }] } }), null)
  assert.deepEqual(resolveAiNotice({ ai: 'a3' }), { level: 'A3', note: null, producer: null, fromTag: false })
  assert.deepEqual(resolveAiNotice({ ai: { level: 'A2', note: '由人类整理讨论稿', producer: 'Claude' } }), {
    level: 'A2', note: '由人类整理讨论稿', producer: 'Claude', fromTag: false
  })
  // 多等级标签同时出现时按政策取较高等级。
  assert.deepEqual(resolveAiNotice({ tags: { data: [{ name: '随感' }, { name: 'A1' }, { name: 'A2' }] } }), {
    level: 'A2', note: null, producer: null, fromTag: true
  })
})

test('filterVisibleTags 根据 notice.ai.hide_tags 开关隐藏或保留 A0–A4 标签，并保留 Query 对象', () => {
  const tags = [{ name: '前端' }, { name: 'A1' }, { name: 'a0' }, { name: '随感' }]
  assert.deepEqual(filterVisibleTags(tags, { notice: { ai: { enable: true, hide_tags: true } } }).map(t => t.name), ['前端', '随感'])
  assert.deepEqual(filterVisibleTags(tags, { notice: { ai: { enable: true, hide_tags: false } } }).map(t => t.name), ['前端', 'A1', 'a0', '随感'])
  assert.deepEqual(filterVisibleTags(tags, { notice: { ai: { enable: false, hide_tags: true } } }).map(t => t.name), ['前端', 'A1', 'a0', '随感'])

  // 非隐藏模式下必须原样保留 Hexo Warehouse Query，避免 tagcloud(site.tags) 调用 toArray() 崩溃。
  const mockQuery = {
    length: tags.length,
    toArray: () => tags,
    filter: fn => ({ toArray: () => tags.filter(fn), length: tags.filter(fn).length })
  }
  const unchanged = filterVisibleTags(mockQuery, { notice: { ai: { enable: false, hide_tags: true } } })
  assert.equal(unchanged, mockQuery)
  assert.equal(typeof unchanged.toArray, 'function')
  const filtered = filterVisibleTags(mockQuery, { notice: { ai: { enable: true, hide_tags: true } } })
  assert.equal(typeof filtered.toArray, 'function')
  assert.deepEqual(filtered.toArray().map(t => t.name), ['前端', '随感'])

  // 回退解析器支持零缩进 YAML 列表与内联行尾注释。
  const zeroIndentPost = {
    raw: '---\ntags:\n- Rust\n- A1 # level\n---\n',
    tags: { data: [{ name: 'A1' }, { name: 'Rust' }] }
  }
  assert.deepEqual(orderPostTags(zeroIndentPost).map(t => t.name), ['Rust', 'A1'])
  const inlineCommentPost = {
    raw: '---\ntags: [Go, C++] # comment\n---\n',
    tags: { data: [{ name: 'C++' }, { name: 'Go' }] }
  }
  assert.deepEqual(orderPostTags(inlineCommentPost).map(t => t.name), ['Go', 'C++'])
})

test('ai-notice 与 ai_meta 模板正确渲染显式提示块和 GB 45438-2025 隐式标识', () => {
  const theme = structuredClone(defaults)
  theme.notice.ai.enable = true
  const config = { author: 'LynxCatTheThird', title: '猫说 Meow', url: 'https://www.lynx3.me' }
  const commonLocals = {
    theme,
    config,
    globalPageType: 'post',
    _p: key => key,
    url_for: value => value,
    full_url_for: value => 'https://www.lynx3.me' + value,
    ai_notice_info: page => resolveAiNotice(page),
    aigc_meta_json: (aiInfo, page) => buildAigcMeta(aiInfo, page, theme.notice.ai, config, value => 'https://www.lynx3.me' + value)
  }

  // A0 不输出 AIGC meta，仅输出 ai-disclosure 与正文提示块。
  const postA0 = { path: 'article/a0/', abbrlink: 'aaaa0000', permalink: 'https://www.lynx3.me/article/a0/', tags: { data: [{ name: 'A0' }] } }
  const headA0 = pug.renderFile(path.resolve(__dirname, '../layout/includes/head/ai_meta.pug'), { ...commonLocals, page: postA0 })
  assert.ok(headA0.includes('<meta name="ai-disclosure" content="A0"'))
  assert.ok(!headA0.includes('name="AIGC"'))
  assert.ok(!headA0.includes('data-swup-theme'))

  // A2 输出完整 AIGC JSON 隐式标识且不含 data-swup-theme。
  const postA2 = { path: 'article/a2/', abbrlink: 'bbbb2222', permalink: 'https://www.lynx3.me/article/a2/', ai: { level: 'A2', note: '讨论整理成文' } }
  const headA2 = pug.renderFile(path.resolve(__dirname, '../layout/includes/head/ai_meta.pug'), { ...commonLocals, page: postA2 })
  assert.ok(headA2.includes('<meta name="ai-disclosure" content="A2"'))
  assert.ok(headA2.includes('<link rel="ai-policy" href="https://www.lynx3.me/policy/ai/"'))
  assert.ok(!headA2.includes('data-swup-theme'))
  const aigcMatch = headA2.match(/name="AIGC" content="([^"]+)"/)
  assert.ok(aigcMatch)
  const payload = JSON.parse(aigcMatch[1].replace(/&quot;/g, '"'))
  assert.deepEqual(payload, {
    Label: '1',
    ContentProducer: 'LynxCatTheThird',
    ProduceID: 'bbbb2222',
    ReservedCode1: 'A2',
    ContentPropagator: 'www.lynx3.me',
    PropagateID: 'https://www.lynx3.me/article/a2/',
    ReservedCode2: ''
  })

  const noticeHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/post/ai-notice.pug'), { ...commonLocals, page: postA2 })
  assert.ok(noticeHtml.includes('id="post-ai-notice"'))
  assert.ok(noticeHtml.includes('class="post-notice ai-level-a2 post-notice-style-flat"'))
  assert.ok(noticeHtml.includes('class="post-notice-badge"'))
  assert.ok(noticeHtml.includes('class="post-notice-link"'))
  assert.ok(noticeHtml.includes('讨论整理成文'))
  assert.ok(noticeHtml.includes('href="/policy/ai/"'))

  // show_levels 支持大小写不敏感匹配。
  const lowerTheme = structuredClone(theme)
  lowerTheme.notice.ai.show_levels = ['a2']
  const lowerNoticeHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/post/ai-notice.pug'), { ...commonLocals, theme: lowerTheme, page: postA2 })
  assert.ok(lowerNoticeHtml.includes('id="post-ai-notice"'))
})

test('outdate-notice 模板与 addPostOutdateNotice 共用统一样式及多语言文案', async () => {
  const { pathToFileURL } = require('node:url')
  const theme = structuredClone(defaults)
  theme.notice.outdate.enable = true
  const outdateHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/post/outdate-notice.pug'), {
    theme,
    page: { updated: new Date('2024-01-01T00:00:00Z') },
    date_xml: date => date.toISOString(),
    _p: key => (key === 'post.outdate_notice.message' ? 'Updated ${days} days ago.' : key)
  })
  assert.ok(outdateHtml.includes('id="post-outdate-notice"'))
  assert.ok(outdateHtml.includes('class="post-notice outdate-notice post-notice-style-flat"'))
  assert.ok(outdateHtml.includes('role="note"'))
  assert.ok(outdateHtml.includes('hidden'))
  assert.ok(outdateHtml.includes('post.outdate_notice.title'))

  const dataMatch = outdateHtml.match(/data="([^"]+)"/)
  assert.ok(dataMatch)
  const dataJson = dataMatch[1].replace(/&quot;/g, '"')
  const parsed = JSON.parse(dataJson)
  assert.equal(parsed.limitDay, 365)
  assert.equal(parsed.message, 'Updated ${days} days ago.')

  const { addPostOutdateNotice } = await import(pathToFileURL(path.resolve(__dirname, '../browser/dates.js')).href)
  const makeEnv = diff => {
    const desc = { textContent: '' }
    const ele = {
      hidden: true,
      getAttribute: attr => (attr === 'data' ? dataJson : null),
      querySelector: sel => (sel === '.post-notice-desc' ? desc : null)
    }
    globalThis.document = { getElementById: id => (id === 'post-outdate-notice' ? ele : null) }
    globalThis.dragonfly = { diffDate: () => diff }
    return { ele, desc }
  }

  try {
    const fresh = makeEnv(100)
    addPostOutdateNotice()
    assert.equal(fresh.ele.hidden, true)
    assert.equal(fresh.desc.textContent, '')

    const stale = makeEnv(400)
    addPostOutdateNotice()
    assert.equal(stale.ele.hidden, false)
    assert.equal(stale.desc.textContent, 'Updated 400 days ago.')
  } finally {
    delete globalThis.document
    delete globalThis.dragonfly
  }
})

test('全部语言文件的 i18n 键集合严格一致', () => {
  const dir = path.resolve(__dirname, '../languages')
  const files = fs.readdirSync(dir).filter(name => name.endsWith('.yml')).sort()
  assert.equal(files.length, 7)
  const baseline = collectYamlKeys(fs.readFileSync(path.join(dir, 'default.yml'), 'utf8'))
  for (const file of files) {
    const current = collectYamlKeys(fs.readFileSync(path.join(dir, file), 'utf8'))
    assert.deepEqual(current, baseline, `${file} 键集合与 default.yml 不一致`)
  }
})
