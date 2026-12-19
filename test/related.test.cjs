// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { getRelatedPosts, resolvePostPagination } = require('../scripts/common/related')

const mkPost = (path, title, opts = {}) => ({
  path,
  title,
  date: new Date(opts.date || '2026-01-01T00:00:00Z'),
  updated: new Date(opts.updated || opts.date || '2026-01-01T00:00:00Z'),
  series: opts.series || '',
  categories: (opts.categories || []).map(name => ({ name })),
  tags: (opts.tags || []).map(name => ({ name })),
  content: opts.content || '',
  encrypt: Boolean(opts.encrypt),
  hidden: Boolean(opts.hidden),
  published: opts.published !== false
})

test('相关文章推荐确定性：相同输入多次计算顺序完全一致，无随机抖动', () => {
  const posts = [
    mkPost('a/', '当前文章', { date: '2026-05-01', tags: ['开发'], content: '<p>前端开发</p>' }),
    mkPost('b/', '文章 B', { date: '2026-04-01', tags: ['开发'], content: '<p>前端开发</p>' }),
    mkPost('c/', '文章 C', { date: '2026-04-01', tags: ['开发'], content: '<p>前端开发</p>' }),
    mkPost('d/', '文章 D', { date: '2026-04-10', tags: ['开发'], content: '<p>前端开发</p>' })
  ]
  const cfg = { post: { related: { algorithm: 'hybrid', limit: 6 } }, encrypt: { noindex: true } }
  const first = getRelatedPosts(posts[0], posts, cfg).map(item => item.path)
  for (let i = 0; i < 10; i++) {
    assert.deepEqual(getRelatedPosts(posts[0], posts, cfg).map(item => item.path), first)
  }
  // 同分按日期较新优先，同日期按 path 字典序。
  assert.deepEqual(first, ['d/', 'b/', 'c/'])
})

test('多信号排序：同系列 > 稀有标签 IDF > 深层多级分类 > 浅层分类，且孤岛标签可凭分类与文本找到推荐', () => {
  const current = mkPost('cur/', '旧手机刷机优化计划之二', {
    date: '2026-06-01',
    series: '旧手机优化计划',
    categories: ['科学与技术', '计算机'],
    tags: ['A1', '独立标签'],
    content: '<p>使用内核编译工具与电池温控策略优化老旧安卓设备续航表现。</p>'
  })
  const sameSeries = mkPost('series/', '旧手机刷机优化计划之三', {
    date: '2026-06-05',
    series: '旧手机优化计划',
    categories: ['科学与技术', '计算机'],
    tags: ['安卓'],
    content: '<p>继续调整内核调度参数与电池温控。</p>'
  })
  const deepCat = mkPost('deep/', 'Linux 内核调优笔记', {
    date: '2026-05-20',
    categories: ['科学与技术', '计算机'],
    tags: ['Linux'],
    content: '<p>内核编译参数与调度器调优指南。</p>'
  })
  const shallowCat = mkPost('shallow/', '高中生物竞赛指南', {
    date: '2026-05-25',
    categories: ['科学与技术', '生物'],
    tags: ['生物竞赛'],
    content: '<p>植物生理学与动物学复习笔记。</p>'
  })
  const onlyAiTag = mkPost('ai-only/', '完全无关的随感', {
    date: '2026-05-30',
    categories: ['随感'],
    tags: ['A1', '随感'],
    content: '<p>今天下了一场春雨，窗外安静极了。</p>'
  })

  const posts = [current, sameSeries, deepCat, shallowCat, onlyAiTag]
  const cfg = {
    post: { related: { algorithm: 'hybrid', limit: 6 } },
    notice: { ai: { enable: true, hide_tags: true } },
    encrypt: { noindex: true }
  }

  const results = getRelatedPosts(current, posts, cfg)
  const paths = results.map(item => item.path)
  assert.equal(paths[0], 'series/', '同系列文章必须排第一')
  assert.equal(paths[1], 'deep/', '同两级分类+文本相似应高于仅共享一级分类')
  assert.equal(paths[2], 'shallow/', '共享一级分类仍可兜底推荐')
  assert.ok(!paths.includes('ai-only/'), '隐藏 AI 标签 A1 不应触发错误推荐，无关正文也应被阈值过滤')
})

test('标签 IDF 加权：稀有标签权重高于泛标签', () => {
  const current = mkPost('cur/', 'Rust 内存模型', {
    tags: ['Rust', '随笔'],
    content: '<p>所有权与借用检查器。</p>'
  })
  const rareTag = mkPost('rare/', 'Rust 异步编程', {
    date: '2026-01-01',
    tags: ['Rust'],
    content: '<p>Tokio 运行时。</p>'
  })
  const commonTag = mkPost('common/', '周末随笔', {
    date: '2026-02-01',
    tags: ['随笔'],
    content: '<p>喝咖啡看书。</p>'
  })
  const fillers = [1, 2, 3, 4].map(i => mkPost(`f${i}/`, `日常 ${i}`, { tags: ['随笔'], content: '<p>杂谈。</p>' }))
  const posts = [current, rareTag, commonTag, ...fillers]
  const cfg = { post: { related: { algorithm: 'taxonomy', limit: 6 } }, encrypt: { noindex: true } }
  const results = getRelatedPosts(current, posts, cfg)
  assert.equal(results[0].path, 'rare/', '共享稀有标签的文章应排在仅共享高频泛标签的文章前面')
})

test('加密文章隔离：默认 noindex 跳过整篇加密文章，且即使关闭 noindex 也绝不读取明文正文参与文本匹配', () => {
  const current = mkPost('cur/', '密码学基础', {
    tags: ['安全'],
    content: '<p>量子抗性算法与密钥派生机制详解。</p>'
  })
  const secretPost = mkPost('secret/', '私人日记', {
    tags: ['日记'],
    encrypt: true,
    content: '<div class="df-encrypt-box" data-encrypt-scope="post"></div>'
  })
  secretPost._encrypt_origin = '<p>量子抗性算法与密钥派生机制详解。</p>'

  const posts = [current, secretPost]
  const cfgHide = { post: { related: { algorithm: 'hybrid', limit: 6 } }, encrypt: { noindex: true } }
  assert.equal(getRelatedPosts(current, posts, cfgHide).length, 0)

  const cfgShow = { post: { related: { algorithm: 'hybrid', limit: 6 } }, encrypt: { noindex: false } }
  assert.equal(getRelatedPosts(current, posts, cfgShow).length, 0, '绝不能读取 _encrypt_origin 进行正文匹配')
})

test('上下篇导航：同系列优先串联、支持同分类作用域并跳过整篇加密与隐藏文章', () => {
  const s1 = mkPost('s1/', '系列之 1', { date: '2026-01-01', series: '优化计划', categories: ['技术'] })
  const midNoise = mkPost('mid/', '中间插播', { date: '2026-01-02', categories: ['随感'] })
  const secret = mkPost('sec/', '加密笔记', { date: '2026-01-03', categories: ['技术'], encrypt: true })
  const hidden = mkPost('hid/', '隐藏草稿', { date: '2026-01-04', categories: ['技术'], hidden: true })
  const s2 = mkPost('s2/', '系列之 2', { date: '2026-01-05', series: '优化计划', categories: ['技术'] })
  const s3 = mkPost('s3/', '系列之 3', { date: '2026-01-06', series: '优化计划', categories: ['技术'] })
  const tech2 = mkPost('t2/', '独立技术文', { date: '2026-01-07', categories: ['技术'] })

  const all = [s1, midNoise, secret, hidden, s2, s3, tech2]

  // 1. 同系列文章优先按 series 配置串联（忽略中间插播文章）
  const seriesNav = resolvePostPagination(s2, all, {
    post: { pagination: 1, pagination_scope: 'all' },
    series: { order_by: 'date', order: 1 },
    encrypt: { noindex: true }
  })
  assert.equal(seriesNav.prev?.path, 's1/')
  assert.equal(seriesNav.next?.path, 's3/')

  // 2. 普通文章全站作用域跳过加密与隐藏文章（pagination: 1 为较旧在左、较新在右）
  const allNav = resolvePostPagination(midNoise, all, {
    post: { pagination: 1, pagination_scope: 'all' },
    encrypt: { noindex: true }
  })
  assert.equal(allNav.prev?.path, 's1/')
  assert.equal(allNav.next?.path, 's2/', '必须跳过中间的加密与隐藏文章')

  // 3. pagination: 2 反转方向（较新在左、较旧在右）
  const revNav = resolvePostPagination(midNoise, all, {
    post: { pagination: 2, pagination_scope: 'all' },
    encrypt: { noindex: true }
  })
  assert.equal(revNav.prev?.path, 's2/')
  assert.equal(revNav.next?.path, 's1/')

  // 4. category 作用域仅在同最深层分类内导航
  const catNav = resolvePostPagination(tech2, all, {
    post: { pagination: 1, pagination_scope: 'category' },
    encrypt: { noindex: true }
  })
  assert.equal(catNav.prev?.path, 's3/')
  assert.equal(catNav.next, null)
})
