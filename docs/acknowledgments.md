<!-- SPDX-License-Identifier: Apache-2.0；Dragonfly 项目文件，来源与署名见 NOTICE。 -->

# 鸣谢

Dragonfly 的诞生与演进受益于众多开源项目、设计实践与社区作者的积累。关于正式版权声明、保留署名与随分发物附带的第三方许可证全文，请参阅 [NOTICE](../NOTICE) 与 [LICENSES](../LICENSES)。

## 框架与主题基础

- **[Hexo](https://hexo.io/)**（MIT）：宿主静态博客框架与插件生态基础。
- **[Butterfly](https://github.com/jerryc127/hexo-theme-butterfly)**（Jerry / CrazyWong 及贡献者，Apache-2.0）：Dragonfly 的直接上游基础。
- **[Melody](https://github.com/Molunerfinn/hexo-theme-melody)**（Molunerfinn 及贡献者，MIT）：Butterfly 的历史基础。
- **[NexT](https://github.com/iissnan/hexo-theme-next)**（iissnan 及贡献者，MIT）：上游保留的 `note` 与 `tabs` 标签插件历史来源。

## 设计与实现参考

- **[Redefine](https://github.com/EvanNotFound/hexo-theme-redefine)**（EvanNotFound 及贡献者）：设计思路启发（独立从零实现，未复用其 GPL-3.0 源码），借鉴了多 CDN 提供商配置体系、Swup 无刷新导航与主题模块化架构理念。
- **[hexo-blog-encrypt](https://github.com/D0n9X1n/hexo-blog-encrypt)**（D0n9X1n 及贡献者，MIT）：内置加密引擎独立实现于 Node `node:crypto` 与浏览器 Web Crypto API（PBKDF2-SHA256 + AES-256-GCM），其 Front matter 约定、解锁/重锁交互与 Xray 样式构型参考了该项目。
- **[Codrops TextInputEffects](https://tympanus.net/codrops/2015/01/08/inspiration-text-input-effects/)**（`"Nao"`）：加密密码框双线水波横向滑过的交互视觉灵感来源（SVG 曲线路径与样式由 Dragonfly 独立重绘实现）。
- **[@easyops-cn/docusaurus-search-local](https://github.com/easyops-cn/docusaurus-search-local)**：内置 MiniSearch 引擎的客户端中文词典回溯切分与多级模糊召回级联借鉴了其实现思路。
- **[VitePress](https://github.com/vuejs/vitepress)** 与 **[Pagefind](https://github.com/Pagefind/pagefind)**：命令面板式搜索弹层布局、分类/标签快筛、小节 `#` 标题锚点子结果交互以及 View Transitions 深浅色平滑切换实践参考了二者的经验。
- **[KaTeX `copy-tex`](https://github.com/KaTeX/KaTeX/tree/main/contrib/copy-tex)**（MIT）：内置选中公式复制 TeX 源码（`browser/modules/copy.js`）的交互语义参考了该扩展。
- **[Emil Kowalski](https://emilkowal.ski/)**、**[Josh W. Comeau](https://www.joshwcomeau.com/)** 与 **[CSS-Tricks](https://css-tricks.com/)**：正文多行链接（`article_style.link`）的双层底线阻尼划过、`@media (hover: hover)` 触屏防粘滞隔离、现代 CSS Reset 思路、外链图标悬停微动以及暗色低眩光配色（参照 GitHub Dark 柔和亮蓝原则）参考了其前端交互与排版实践。
- **[NProgress](https://github.com/rstacruz/nprogress)**：内置顶部细进度条（`appearance.preloader`）的防闪烁延迟与渐进推进体验参考了这一交互范式。
- **[山岳库博（kmar.top）](https://kmar.top/)**（空梦）：在 Hexo / Butterfly 性能优化与站点精简方面分享了许多务实的实践经验，本主题在首屏 HTML 瘦身、图标精灵图去重与非关键资源按需延迟加载的复盘与改进过程中受到了其思路启发。
- **[Apache Software Foundation](https://www.apache.org/foundation/license-faq.html#LicenseHeader)** 与 **[LLVM Project](https://github.com/llvm/llvm-project)**：源码 SPDX 版权短头与第三方许可归档组织方式参考了其通行规范。

## 核心引擎与构建工具

- **[esbuild](https://esbuild.github.io/)**（Evan Wallace，MIT）：驱动主题浏览器 ESM 打包、现代 CSS 编译以及内置输出压缩管线。
- **[MiniSearch](https://github.com/lucaong/minisearch)**（Luca Ongaro，MIT）、**[Fuse.js](https://github.com/krisk/Fuse)**（Kiro Risk，Apache-2.0）与 **[Pagefind](https://github.com/Pagefind/pagefind)**（MIT）：驱动内置的三套本地搜索引擎。
- **[Shiki](https://github.com/shikijs/shiki)**（Pine Wu、Anthony Fu 及贡献者，MIT）：提供构建期 TextMate 双主题代码高亮。
- **[markdown-it](https://github.com/markdown-it/markdown-it)**（MIT）与 **[mdit-plugins](https://github.com/mdit-plugins/mdit-plugins)**（`@mdit/plugin-*`，Mr.Hope，MIT）：驱动内置 Markdown 渲染与扩展语法。
- **[KaTeX](https://katex.org/)**（Khan Academy，MIT）与 **[MathJax](https://www.mathjax.org/)**（MathJax Consortium，Apache-2.0）：提供数学公式及 `mhchem` 化学方程式的构建期预渲染与客户端支持。

## 浏览器组件、生态集成与测试工具

- **[Swup](https://github.com/swup/swup)**（MIT）：提供无刷新页面导航与 Head / Preload / Scripts / A11y 官方插件体系。
- **[PhotoSwipe](https://github.com/dimsemenov/PhotoSwipe)**（Dmitry Semenov，MIT）与 **[medium-zoom](https://github.com/francoischalifour/medium-zoom)**（François Chalifour，MIT）：提供画廊式与轻量原位图片灯箱。
- **[ECharts](https://echarts.apache.org/)**（Apache Software Foundation，Apache-2.0）、**[Chart.js](https://www.chartjs.org/)**（MIT）与 **[Mermaid](https://mermaid.js.org/)**（MIT）：提供图表与流程图支持（Mermaid 13 默认构建期预渲染双主题 SVG，并保留按需客户端回退）。
- **[@egjs/infinitegrid](https://github.com/naver/egjs-infinitegrid)**（NAVER Corp.，MIT）：提供瀑布流首页与等高相册排版布局。
- **[Artalk](https://artalk.js.org/)**（MIT）、**[Twikoo](https://twikoo.js.org/)**（MIT）与 **[Waline](https://waline.js.org/)**：支持自托管的评论系统与阅读计数集成。
- **[Vercount](https://vercount.one/)**：内置访客计数默认对接的服务。
- **[Font Awesome Free](https://fontawesome.com/)**（Fonticons, Inc.，CC BY 4.0 / SIL OFL 1.1 / MIT）：提供主题图标集。
- **[Playwright](https://playwright.dev/)**（Microsoft，Apache-2.0）：驱动主题在真实 Chromium 环境下的端到端回归测试。

## 视觉资源

- **[Lorc — Dragonfly](https://game-icons.net/1x1/lorc/dragonfly.html)**（Game-icons.net）：项目蜻蜓标志与站点图标原图，按 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 使用，调整了配色和显示尺寸。
