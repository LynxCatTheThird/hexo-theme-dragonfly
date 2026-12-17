<!-- SPDX-License-Identifier: Apache-2.0；Dragonfly 项目修改，来源与署名见 NOTICE。 -->
<p align="center"><img src="source/img/dragonfly.svg" width="128" height="128" alt="Dragonfly 蜻蜓标志"></p>

# Dragonfly

基于 Hexo 的静态博客主题，提供卡片布局、深色模式、搜索、数学公式与图表，并通过按需加载和页面生命周期管理控制浏览器资源。

[![版本](https://img.shields.io/github/package-json/v/LynxCatTheThird/hexo-theme-dragonfly/dev)](package.json)
[![测试](https://github.com/LynxCatTheThird/hexo-theme-dragonfly/actions/workflows/test.yml/badge.svg?branch=dev)](https://github.com/LynxCatTheThird/hexo-theme-dragonfly/actions/workflows/test.yml)
[![许可证](https://img.shields.io/github/license/LynxCatTheThird/hexo-theme-dragonfly)](LICENSE)
[![星标](https://img.shields.io/github/stars/LynxCatTheThird/hexo-theme-dragonfly?style=social)](https://github.com/LynxCatTheThird/hexo-theme-dragonfly)

[配置指南](docs/configuration.md) · [文章写作](docs/writing.md) · [开发与分发](docs/development.md) · [迁移说明](docs/migration.md) · [报告问题](https://github.com/LynxCatTheThird/hexo-theme-dragonfly/issues)

> [!Caution]
> Dragonfly 的开发高度依赖 AI 编程工具。虽然开发者已经对全部由 AI 生成的代码尽力做过人工审核，但是由于知识和精力所限，并不能保证所做的修改没有任何问题。简而言之，您可以将本项目理解为许愿编程（Wish Coding）的产物。
>
> 因此，在您迁移之前，请完整备份旧的站点配置，用自己全部的文章在本地和预览环境测试，并详细检查全部功能，切勿直接推送至生产环境！

## 安装

使用 Node.js 22.14 或更高版本、Hexo 8；测试覆盖 Node.js 22、24。主题的兼容检查最低接受 Hexo 5.3，旧版本需自行验证所用组件。

在站点根目录执行：

```sh
git clone -b dev --depth 1 https://github.com/LynxCatTheThird/hexo-theme-dragonfly.git themes/dragonfly
pnpm --dir themes/dragonfly install --prod --config.lockfile=false
# 或使用 npm：npm install --prefix themes/dragonfly --omit=dev --no-package-lock
cp themes/dragonfly/_config.yml _config.dragonfly.yml
```

在站点 `_config.yml` 中设置 `theme: dragonfly`（推荐同时设置 `syntax_highlighter: shiki` 启用构建期双主题代码高亮），随后运行 `pnpm exec hexo generate` 或 `pnpm exec hexo server`（亦兼容 `npx hexo ...`）。日常设置写入根目录的 `_config.dragonfly.yml`，站点内容和自定义资源放在站点的 `source/` 中。

推荐的新站点最小生产配置与常见组合见[配置指南](docs/configuration.md#推荐生产配置最佳实践)。分发包名为 `hexo-theme-dragonfly`，公开 npm 发布完成前使用上述 Git 安装方式；归档安装与发布步骤见[开发文档](docs/development.md)。

## 常用功能

- 布局与交互：响应式卡片布局、侧栏、文章目录、阅读模式、深色模式、Swup 无刷新导航与零依赖顶部进度条。
- 写作与渲染：内置 Markdown 扩展（脚注、任务列表、剧透黑幕、上下标、高亮标记）、Shiki / Highlight.js 构建期代码高亮、KaTeX 与 MathJax 预渲染、ECharts、Chart.js 与 Mermaid。
- 检索与媒体：内置 MiniSearch / Fuse.js / Pagefind 三套零外部服务的本地搜索引擎、原生图片懒加载与 PhotoSwipe v5 / medium-zoom 灯箱。
- 站点与规范：Artalk、Twikoo、Waline 评论，内置文章与局部内容加密（Web Crypto AES-256-GCM）、构建期零依赖输出压缩（复用内置 `esbuild`）、访问统计、文章字数与阅读时长、外链 `nofollow`、结构化数据、AI 参与标识与多 CDN 提供商托管。

以上能力均已内置，站点无需额外安装 `hexo-generator-searchdb`、`hexo-filter-nofollow`、`hexo-wordcount`、`hexo-pangu`、`hexo-blog-encrypt` 或 `hexo-yam` 等同类插件。具体开关、默认值与第三方服务参数以 [\_config.yml](_config.yml) 为准，字段统一采用小写 `snake_case`；更新前请先备份站点配置，更新后按[迁移说明](docs/migration.md)核对变更。

## 贡献

欢迎通过 [Issue](https://github.com/LynxCatTheThird/hexo-theme-dragonfly/issues) 或 Pull Request 提交问题、改进和测试结果。Dragonfly 独立维护，问题反馈请使用本仓库的入口。

## 鸣谢

### 上游与主题基础

- **[Butterfly](https://github.com/jerryc127/hexo-theme-butterfly)**（Jerry / CrazyWong 及贡献者）：Dragonfly 的直接上游基础。
- **[Melody](https://github.com/Molunerfinn/hexo-theme-melody)**（Molunerfinn 及贡献者）：Butterfly 的历史基础。
- **[NexT](https://github.com/iissnan/hexo-theme-next)**（iissnan 及贡献者）：上游保留的 `note` 与 `tabs` 标签插件历史来源。

### 设计与实现参考

- **[Redefine](https://github.com/EvanNotFound/hexo-theme-redefine)**（EvanNotFound 及贡献者）：设计思路启发（独立从零实现，未复用其 GPL-3.0 源码），借鉴了多 CDN 提供商配置体系、Swup 无刷新导航与主题模块化架构理念。
- **[@easyops-cn/docusaurus-search-local](https://github.com/easyops-cn/docusaurus-search-local)**：内置 MiniSearch 引擎的客户端中文词典回溯切分与多级模糊召回级联借鉴了其实现思路。
- **[VitePress](https://github.com/vuejs/vitepress)** 与 **[Pagefind](https://github.com/Pagefind/pagefind)**：命令面板式搜索弹层布局、分类/标签快筛与小节 `#` 标题锚点子结果交互参考了二者的实践。
- **[Emil Kowalski](https://emilkowal.ski/)**、**[Josh W. Comeau](https://www.joshwcomeau.com/)** 与 **[CSS-Tricks](https://css-tricks.com/)**：正文多行链接（`article_style.link`）的双层底线阻尼划过、`@media (hover: hover)` 触屏防粘滞隔离、外链图标悬停微动以及暗色低眩光配色（参照 GitHub Dark 柔和亮蓝原则）参考了其前端交互与排版实践。
- **[NProgress](https://github.com/rstacruz/nprogress)**：零外部依赖内置顶部细进度条（`appearance.preloader`）的防闪烁延迟与渐进推进体验参考了这一交互范式。
- **[Apache Software Foundation](https://www.apache.org/foundation/license-faq.html#LicenseHeader)** 与 **[LLVM Project](https://github.com/llvm/llvm-project)**：源码 SPDX 版权短头与第三方许可归档组织方式参考了其通行规范。

### 核心内置引擎与视觉资源

- **[MiniSearch](https://github.com/lucaong/minisearch)**（Luca Ongaro）、**[Fuse.js](https://github.com/krisk/Fuse)**（Kiro Risk）与 **[Pagefind](https://github.com/Pagefind/pagefind)**：驱动内置的三套本地搜索引擎。
- **[Swup](https://github.com/swup/swup)**：提供无刷新页面导航与插件生命周期机制。
- **[markdown-it](https://github.com/markdown-it/markdown-it)** 与 **[mdit-plugins](https://github.com/mdit-plugins/mdit-plugins)**（`@mdit/plugin-*`）：驱动内置 Markdown 渲染与扩展语法。
- **[Shiki](https://github.com/shikijs/shiki)**（Pine Wu、Anthony Fu 及贡献者）与 **[esbuild](https://esbuild.github.io/)**（Evan Wallace）：提供构建期 TextMate 双主题代码高亮以及浏览器 ESM 与现代 CSS 编译打包。
- **[PhotoSwipe](https://github.com/dimsemenov/PhotoSwipe)**（Dmitry Semenov）与 **[medium-zoom](https://github.com/francoischalifour/medium-zoom)**（François Chalifour）：提供 MIT 许可的画廊式与轻量原位图片灯箱。
- **[Lorc — Dragonfly](https://game-icons.net/1x1/lorc/dragonfly.html)**（Game-icons.net）：项目蜻蜓标志与站点图标原图，按 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 使用，调整了配色和显示尺寸。

## 许可证

主题采用 [Apache License 2.0](LICENSE)，原始来源、保留署名和第三方许可见 [NOTICE](NOTICE) 与 [LICENSES](LICENSES)。站点文章的版权设置独立于主题代码许可。

## 星标历史

[![Dragonfly 星标历史](https://api.star-history.com/svg?repos=LynxCatTheThird/hexo-theme-dragonfly&type=Date)](https://star-history.com/#LynxCatTheThird/hexo-theme-dragonfly&Date)
