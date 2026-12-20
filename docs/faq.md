<!-- SPDX-License-Identifier: Apache-2.0；Dragonfly 项目文件，来源与署名见 NOTICE。 -->

# 常见问题（FAQ）

本文整理了关于 Dragonfly 定位、架构取舍、依赖选型与长期规划的常见疑问。配置项细节请查阅[配置指南](configuration.md)，从旧版本或 Butterfly 升级请查阅[迁移说明](migration.md)。

---

## 1. 这个主题的意义和目的是什么？

上游的 Butterfly 是一套设计经典、生态成熟、非常优秀的 Hexo 主题，也是 Dragonfly 的起点。但在长期使用过程中，它逐渐暴露出几类现实痛点：

- **现代化演进放缓**：上游已较长时间没有引入架构级新特性，仍保留了不少早年为兼容旧浏览器而引入的依赖（如 Stylus、Pjax、老旧懒加载/打字机库等）和松散的全局脚本模式。
- **不完全契合中国大陆开发者的默认环境**：不少默认 CDN、外部搜索服务（Algolia）与海外评论系统在大陆网络环境下延迟高、不稳定或维护门槛偏高。
- **常见博客能力分散在大量第三方插件里**：本地搜索、外链 `nofollow`、字数统计、文章加密、构建压缩、Markdown 扩展往往需要拼装六七个停更或半维护状态的插件，升级 Hexo/Node 时极易冲突。

Dragonfly 的目的不是推翻 Butterfly 的视觉与阅读习惯，而是**在保留这套经得起时间检验的卡片排版和信息密度的前提下，用现代浏览器与 Node.js 原生能力重做底层**：少依赖、默认国内可达、合规透明、测试完备，让个人博客能长期省心运行。

---

## 2. Dragonfly 和上游 Butterfly 有哪些不同？

客观而言，两者共享早期的卡片视觉结构与部分模板骨架，但在工程架构、功能边界与维护策略上已经分叉：

| 维度 | Butterfly（上游） | Dragonfly |
| --- | --- | --- |
| **样式与脚本构建** | `hexo-renderer-stylus` + `normalize.css` + 传统全局脚本 | 标准现代 CSS + 内置 `esbuild` 编译；浏览器端采用原生 ESM 按需分包 |
| **无刷新导航与生命周期** | Pjax + 分散事件回调 | Swup 4 + 显式 `pageLoad` / `pageCleanup` / `AbortSignal` 页面作用域 |
| **核心能力集成度** | 多项能力依赖站点自行安装第三方 Hexo 插件 | 内置 Markdown 扩展、Shiki / Highlight.js、KaTeX / MathJax SSR、三套本地搜索、Web Crypto 加密、零依赖输出压缩、外链 `nofollow` 与 AI 参与标识 |
| **配置体系** | 偏平铺历史配置，注重向旧版本兼容 | 收拢为 7 大类、统一小写 `snake_case`，不再背负历史平铺键与 `window.btf` 兼容包袱 |
| **第三方生态与许可** | 保留大量海外评论/分析/广告/特效与 Fancybox | 精简为 Artalk / Twikoo / Waline 三套评论，排除 GPLv3/商业许可组件（如 Fancybox），提供 `npmmirror` / `zstatic` 等国内友好 CDN 预设 |
| **工程验证** | 以常规主题维护为主 | 随库维护单元测试、Chromium Playwright 浏览器集成测试与独立消费包构建测试 |

Dragonfly 仍会关注上游有价值的修复并按需吸纳（同时保留原作者署名），但不再以“逐项兼容上游配置”为目标。

---

## 3. 为什么不支持 IE、旧版 Safari 等老旧浏览器？

Dragonfly 直接依托现代浏览器基线（Baseline）原生能力来替代过去臃肿的第三方库和 Polyfill，包括但不限于：

- CSS `color-mix()`、`:has()`、`text-autospace` 与现代布局特性；
- 原生 `<dialog>`、`<img loading="lazy">`、`ResizeObserver` / `IntersectionObserver`；
- ESM 动态 `import()`、`AbortController` / `AbortSignal`；
- `Intl.Segmenter`、`Intl.DateTimeFormat` 与浏览器原生 `Web Crypto API`（`PBKDF2` + `AES-GCM`）；
- 渐进增强的 `View Transitions API`。

放弃远古浏览器可以省掉整套转译层、Polyfill 和冗余样式补丁，显著压缩首屏体积并降低维护成本。对于较旧的现代浏览器，文章正文、SSR 数学公式和构建期代码高亮依然可正常阅读，仅增强型动效（如深浅色 View Transitions 过渡）会自动无缝降级。

---

## 4. 为什么移除了或替换了这些组件与功能？

Dragonfly 对上游 Butterfly 历史集成的调整主要分为三类：**用浏览器/Node 原生能力或零依赖自研模块替代旧库**、**替换为更合适且许可清晰的现代库**、以及**主动精简不再内置的边缘集成**。对照完整迭代记录整理如下：

| 原组件 / 功能 | 处理方式 | 现方案 | 主要原因 |
| --- | --- | --- | --- |
| `hexo-renderer-stylus`、`normalize.css`、`Stylus nib`、`css_prefix` | 内置自研 / 原生替代 | 标准现代 CSS + 内置 `esbuild` + 精简现代 Reset | Stylus 生态停滞且编译慢；现代 CSS 原生支持变量与 `color-mix()`，配合 `esbuild` 毫秒级编译且零预处理器依赖 |
| `hexo-blog-encrypt` | 内置自研 / 原生替代 | 内置 Web Crypto 加密引擎（`PBKDF2-SHA256` + `AES-256-GCM`） | 原生支持局部 `{% encrypt %}` 块、加密目录、可控缓存、隐身直链与全链路防索引泄露（RSS/Atom/Sitemap/搜索/OG/JSON-LD） |
| `hexo-yam` / `hexo-all-minifier` | 内置自研 / 原生替代 | 内置零依赖输出压缩管线（复用 `esbuild` + 原生 JSON） | 省去近百个老旧压缩依赖包，站点构建显著提速而 Brotli 传输体积基本持平（见[附录一](#附录一输出压缩引擎实测对比)） |
| `hexo-generator-searchdb` + 旧 `local_search` | 内置自研 / 原生替代 | 内置 `MiniSearch` / `Fuse.js` / `Pagefind` + 原生 `<dialog>` 面板 | 取代旧版简陋子串匹配，提供中文词典回溯模糊、小节 `#` 锚点直达、分类标签快筛与可选 WASM 分片检索 |
| `moment-timezone` | 内置自研 / 原生替代 | 浏览器原生 `Intl.DateTimeFormat` | 彻底省去庞大时区数据包与第三方日期库 |
| `typed.js` | 内置自研 / 原生替代 | 内置零依赖副标题打字机 | 几十行原生代码即可满足副标题轮播需求，零外链依赖 |
| `vanilla-lazyload` | 内置自研 / 原生替代 | 原生 `<img loading="lazy" decoding="async">` + 构建期本地图片宽高探测 | 现代浏览器已原生支持懒加载，保留真实 `src`/`srcset`，并自动补全本地静态图 `width`/`height` 降低 CLS 抖动 |
| `pace-js` & 全屏预加载遮罩 | 内置自研 / 原生替代 | 内置零依赖顶部细进度条 | 避免全屏遮罩阻塞首屏可见内容，轻巧无侵入 |
| `hexo-filter-nofollow` | 内置自研 / 原生替代 | 内置 `htmlparser2` 外链 `nofollow` 滤波器 | 少装一个停更插件，构建期一次性完成外链安全属性注入 |
| `hexo-pangu` | 内置自研 / 原生替代 | 原生 CSS `text-autospace: normal` | 无需在构建期或浏览器端改写 DOM 文本节点，由浏览器排版引擎原生处理中英文混排间距 |
| `katex/contrib/copy-tex` | 内置自研 / 原生替代 | 内置 `browser/modules/copy.js` 公式复制模块 | 与文章复制版权链路统一托管，减少第三方脚本请求 |
| 不蒜子（`busuanzi`）外链脚本 | 内置自研 / 原生替代 | 内置轻量 `visitor_counter`（默认对接 Vercount API） | 摆脱长期不稳定的老旧外链脚本，支持超时控制与自定义接口 |
| 旧版单标签随机相关文章与纯时间上下篇 | 内置自研 / 原生替代 | 内置确定性多信号混合推荐（系列/多级分类/标签 IDF/`Intl.Segmenter` TF-IDF）+ 同系列优先上下篇 | 消除每次构建随机抖动造成的全站伪变更，解决孤岛标签无推荐问题，并自动跳过加密文章 |
| 旧版纯前端 `MathJax` / `KaTeX` 渲染与全局脚本 | 内置自研 / 原生替代 | 构建期 Markdown 扩展 + SSR 公式预渲染 + ESM 按需分包（`esbuild`） | 公开文章公式关闭 JS 仍可读；按页面 DOM 条件按需加载 ESM 模块，并以 `AbortSignal` 根治切页泄漏 |
| `Pjax` | 替换为现代库 | `Swup 4`（Head / Preload / Scripts / A11y 插件） | 旧版 Pjax 长期缺乏维护；Swup 4 模块化清晰，与显式页面生命周期配合更稳定 |
| `Fancybox`（`@fancyapps/ui`） | 替换为现代库 | `PhotoSwipe v5`（按需加载） | Fancybox v4 起改为 GPLv3 / 商业许可，与 Apache-2.0 分发存在合规冲突；PhotoSwipe v5 为纯粹 MIT 许可且触控手势流畅 |
| `Prism.js` | 替换为现代库 | `Shiki`（与 `Highlight.js` 并列可选） | Prism.js 长期维护停滞；Shiki 在构建期基于 TextMate 语法输出亮/暗双主题 HTML，零浏览器运行时开销 |
| `Algolia` / `DocSearch` | 主动精简移除 | 内置三套本地搜索引擎 | 需外部账号、爬虫同步或额度管理，且跨境访问延迟高；个人博客采用零外部服务的本地搜索更可靠 |
| 海外或陈旧评论（Disqus、Disqusjs、Giscus、Utterances、Gitalk、Valine、Livere、Facebook Comments、Remark42） | 主动精简移除 | 收拢为 **Artalk / Twikoo / Waline** | 部分服务在大陆访问受限、长期停更或存在安全隐患；收拢为三套维护活跃且支持自托管的现代方案 |
| 第三方分析与广告位（Google/Baidu/Cloudflare/Clarity/CNZZ/Umami、Google AdSense、侧栏广告卡） | 主动精简移除 | 按需通过 `inject` 自行注入 | 侵入性强且平台脚本频繁变动，不属于主题核心职责 |
| 分享栏与在线客服（AddToAny、Share.js、Chatra、Crisp、Tidio、Knocket） | 主动精简移除 | 按需通过 `inject` 自行注入 | 拖慢首屏加载、干扰阅读且绝大多数个人博客并不使用 |
| `butterfly-extsrc` 与 7 项画布/雪花/彩带装饰特效 | 主动精简移除 | 不再内置 | 持续占用 CPU/GPU 渲染资源、干扰阅读并引入额外外链依赖 |
| PWA 清单与 Service Worker 模板 | 主动精简移除 | 不再内置 | 静态博客一旦 SW 缓存策略处理不当，极易造成读者长期停留在“幽灵旧页”，排障成本远高于收益 |
| `snackbar` 提示条、`abcjs` 乐谱、`tw_cn.js` 繁简转换 | 主动精简移除 | 不再内置 | 受众极窄或已被更克制的交互替代，降低核心包维护面 |
| 旧版平铺配置键与 `window.btf` 别名 | 主动精简移除 | 7 大类小写 `snake_case` + `window.dragonfly` | 消除双套键名优先级冲突与历史死代码（完整映射见[迁移说明](migration.md)） |

---

## 5. 为什么没有替换为其他更“新”或呼声更高的方案？

Dragonfly 坚持一条选型原则：**“技术新”“基准强”与“适合本主题”是三件不同的事**。相比单纯追新，我们更看重真实场景收益、依赖体量、开源许可兼容性以及跨平台长期维护成本：

| 呼声较高 / 更“新”的备选方案 | Dragonfly 当前方案 | 未采纳原因（适合优先） |
| --- | --- | --- |
| `Lightning CSS`、`@minify-html/node`、`Oxc` | 复用已内置的 `esbuild` + 原生 JSON | 真实站点 Brotli 实测中，`esbuild` 搭配安全 HTML 压缩已打平甚至优于 `@minify-html/node`；`Lightning CSS` 仅多省约 `0.4 KB` / 整站构建省 `4.9 ms`，却需额外引入原生二进制、处理 MPL-2.0 许可与跨平台适配摩擦（量化证明见[附录一](#附录一输出压缩引擎实测对比)） |
| `Starry Night` / `Tree-sitter` | `Shiki` / `Highlight.js` | 依赖更重、体积更大，对静态博客代码片段高亮属于“杀鸡用牛刀”；Shiki 已覆盖主流语言且构建期直出零客户端开销 |
| 仅保留 `Pagefind` 或换用新锐搜索库（如 `Orama`） | `MiniSearch` / `Fuse.js` / `Pagefind` 三选一 | 几十到几百篇的个人博客用 MiniSearch 单文件索引即可兼顾体积与中文模糊召回；保留三套引擎让不同体量站长按需选用，避免“一刀切”增加部署复杂度 |
| 全能媒体工作台类复杂灯箱 | `PhotoSwipe v5` + `medium-zoom` | 阅读型博客 99% 的看图需求只是“点开放大、手势缩放、左右切图、顺滑关闭”；现有组合克制、轻巧且全 MIT 许可 |
| 主题层强制将所有图片转码为 `AVIF` | 保留原格式 + 原生懒加载 + 本地尺寸探测 | AVIF 在细小中文截图、无损压缩及部分社交平台 `og:image` 预览上仍不如 WebP / PNG 省心；图片编码属于内容资产策略，由站长按图类自选更合理 |
| 基于外部向量 Embedding / LLM 的相关文章推荐 | 零依赖确定性多信号混合算法（系列/分类/标签 IDF/本地分词 TF-IDF） | 避免把静态构建绑定到外部 API 密钥、网络波动与额外费用上；本地算法毫秒级完成且 100% 离线确定性可复现 |

---

## 6. 有些组件看起来并不“现代”，为什么还是保留了？

同样基于“适合”的务实原则，以下组件虽然年代较早或不是最新潮流，但目前仍具备不可替代的实用价值：

- **`Highlight.js`（作为与 Shiki 并列的可选项）**：构建期速度极快、零 WASM 初始化开销、与 Hexo 原生代码高亮机制兼容性最好，适合文章数极多、追求极致构建速度或已有成熟 Highlight.js 样式的站点，与 Shiki 形成互补。
- **`medium-zoom`**：虽然发布已久、版本趋于稳定，但体积极轻、零依赖、MIT 许可，点开原位放大、滚动即收回的体验极其纯粹，在只需要轻量化单图放大的博客场景里依然很难找到明显更优的替代品。
- **`Pug` 模板引擎**：Pug 在构建期运行，不是浏览器端性能瓶颈；在 Hexo 生态下替换模板引擎意味着重写全部视图并彻底割裂既有定制方式，投入产出比极低。
- **`Font Awesome` 图标语法（已升级为构建期按需内联 SVG）**：大量 Hexo / Butterfly 用户习惯直接在配置与标签外挂里填写 `fas fa-*` / `fab fa-*` 类名和 `\f101` 等 Unicode 转义。Dragonfly 默认开启 `icons.mode: svg`，保留用户熟悉的 FA 书写方式，但在构建期直接从本地依赖按需提取对应图标的 SVG 路径并内联（CSS 伪元素转为 SVG `mask`），既不破坏配置习惯，又彻底消除了全量 Font Awesome 字体与样式表的外部网络开销；有特殊字体需求时仍可通过 `icons.mode: font` 回退。
- **`hexo-generator-feed` / `hexo-generator-sitemap` 等 Hexo 官方生态插件**：上游维护稳定、功能边界清晰，主题只需通过构建期滤波器衔接加固（例如自动净化加密文章的订阅源与 Sitemap），没有必要为了“全部内置”而重复造轮子。

---

## 7. 为什么不再保留旧版平铺配置与 `window.btf` 兼容？

保留两套配置键名和全局别名看似省事，实则会在配置合并、样式编译和运行时脚本里埋下大量难以察觉的优先级冲突与死代码，也让新用户难以分辨哪个键才是规范写法。Dragonfly 在 6.0 alpha 阶段选择一次性整理为 7 大分组、全量小写 `snake_case` 和统一的 `window.dragonfly`，并在[迁移说明](migration.md)中提供完整对照表，换取后续更清晰的长期维护体验。

---

## 8. 内置文章加密有多安全？适合存放敏感内容吗？

Dragonfly 的加密引擎采用标准 **PBKDF2-SHA256**（默认 600,000 次迭代，支持单篇覆盖至更高值）+ **AES-256-GCM** 认证加密，并在默认开启 `encrypt.noindex: true` 时自动封死搜索引擎爬虫、Sitemap、RSS/Atom、Open Graph、JSON-LD、站内搜索、相关推荐与 `<!-- more -->` 自动摘要泄露；配合 `hidden: true`（或 `encrypt.unlisted: true`）还可做到仅限直链访问。

但必须客观认识**一切静态站点客户端加密的理论边界**：

- 密文与盐值随静态网页公开分发，攻击者拿到网页后可以进行离线暴力破解，因此**口令本身的熵值是安全性的决定因素**；
- 仅作娱乐或防君子用途可使用普通口令，若用于真正敏感的内容，务必使用 **12 位以上高熵随机口令**，开启 `hidden: true`，并且**切勿将包含明文或密码的 Markdown 源码推送到公开 Git 仓库**（建议私有保存或本地单独管理）。

---

## 9. 有计划脱离 Hexo 独立发展，或移植到 Astro / Hugo / VitePress 等框架吗？

**目前暂时没有移植计划**，主要基于以下几点现实考虑：

1. **Hexo 本身并没有不能用**：在脱离 Stylus、替换老旧压缩与搜索插件、引入 `esbuild` 与增量部署后，Hexo 8 的生成与部署速度已经足够快（常规博客构建在秒级完成，增量部署约 5–8 秒）。过去觉得“Hexo 慢、Hexo 老”，很大一部分瓶颈其实来自陈旧的主题与插件组合、全站伪变更以及部署脚本写法，而非 Hexo 本身（实测时间线见[附录二：Hexo 构建与部署耗时实测](#附录二hexo-构建与部署耗时实测)）。
2. **移植工作量巨大且收益难以预估**：主题的视图层（Pug）、各类写作标签外挂（`note`、`tabs`、`encrypt`、`echarts` 等）、数据模型与生命周期钩子都与 Hexo 深度结合，移植到另一套框架几乎等同于重写一个全新项目，而最终能带来多少可感知的体验提升仍是未知数。
3. **开发者熟悉度与维护精力**：开发者目前对 Hexo 生态最熟悉，把有限精力集中在把现有版本做稳、做好，远比分散精力去维护多个半成品框架更有意义。

当然，这并不意味着永远不会改变——**未来如果 Hexo 生态出现难以绕开的长期瓶颈，或者有足够的精力与明确需求，仍然存在向其他现代框架移植的可能**。

---

## 10. 主题开发高度依赖 AI，可靠性如何保证？

正如 [README](../README.md) 顶部提示的那样，Dragonfly 的开发确实深度借助了 AI 编程工具，但并非“生成即合并”：

- 每次架构改动都会同步补充或更新自动化测试，目前主题仓库内置了覆盖配置校验、Markdown 与公式渲染、Shiki/Highlight.js、三套搜索引擎、加密与零泄露、输出压缩及深浅色过渡的单元测试，以及基于真实 Chromium 的 Playwright 端到端集成测试和独立消费包构建测试；
- 尽管如此，个人开发者与 AI 仍无法覆盖所有站点组合与边缘场景，因此在升级或迁移前，**强烈建议先完整备份并在本地/预览环境用自己的文章充分测试**，遇到问题欢迎随时提交 Issue。

---

## 附录一：输出压缩引擎实测对比

在开启 Gzip / Brotli 的真实传输场景下，新型 Rust 压缩引擎的压缩性价比并不必然优于传统或已有工具链，甚至在 HTML 上可能因破坏重复模式而反增传输体积。以下为基于真实博客站点全量产物（62 个 HTML 页面、主样式表 `css/index.css`、Dragonfly 全部 19 份浏览器 JS 产物与静态 JSON/SVG）的实测对照：

### 一、HTML 压缩实测

| 方案 | 原始体积 | 相对未压缩 | Gzip -9 | Brotli -6（真实传输） | 耗时 | 额外依赖 / 磁盘 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 未压缩（Pug 默认单行） | 3673.9 KB | 0.00% | 1105.3 KB | 1036.1 KB | 0 ms | 0 |
| 零依赖内置方案（复用 `esbuild` 压内联 JS/CSS + 去注释/标签换行） | 3443.7 KB | -6.26% | 1067.9 KB (-3.38%) | 1005.7 KB (-2.94%) | 105 ms | 0（复用已有 `esbuild`） |
| `@minify-html/node@0.18.1`（default + js + css） | 3329.0 KB | -9.39% | 1069.5 KB (-3.24%) | 1008.6 KB (-2.66%) | 115 ms | 18 MB 原生二进制 |
| `@minify-html/node@0.18.1`（safe，保标签/不压内联 JS） | 3485.4 KB | -5.13% | 1095.2 KB (-0.92%) | 1031.3 KB (-0.47%) | 89 ms | 18 MB 原生二进制 |
| `hexo-yam` / `html-minifier-terser@7.2.0` | 3405.1 KB | -7.31% | 1058.0 KB (-4.29%) | 992.8 KB (-4.18%) | 1970 ms | 重依赖链（含 `clean-css`/`terser`/`svgo`） |
| `html-minifier-next@9.1.4`（已更名回归 `html-minifier`） | 3400.3 KB | -7.45% | 1057.7 KB (-4.31%) | 992.5 KB (-4.21%) | 509 ms | 需拉 `lightningcss` + `svgo` + `terser` |

- `@minify-html/node` 在默认模式下为把裸文本再抠掉约 2%，会激进删去 `</head>`、`</body>`、`</p>`、`</li>`、剥掉部分属性引号并重排属性，反而破坏了 Brotli/Gzip 的重复模式规律——压缩后在 Brotli 下比 `hexo-yam` 大 16 KB，甚至比零依赖 `esbuild` 方案还大 2.9 KB、耗时多 10 ms；切换到保守模式后，Brotli 仅省 0.47%（每页平均约 77 字节）。
- `html-minifier-next@9.1.4` 在 npm 上已标记 deprecated（原作者拿回 `html-minifier` 包名继续维护），但其内部仍会引入 `lightningcss` + `svgo` + `terser` 整套重依赖。

### 二、CSS 压缩实测（`css/index.css`）

| 方案 | 原始体积 | Gzip | Brotli | 耗时 | 额外依赖 / 许可 |
| --- | ---: | ---: | ---: | ---: | --- |
| 未压缩 | 168.1 KB | — | 23.5 KB | 0 ms | 0 |
| `esbuild@0.28.2`（Dragonfly 已内置） | 142.2 KB | 23.7 KB | 21.8 KB | 11.5 ms | 0（MIT） |
| `hexo-yam` 实际产出（`clean-css` 二次压缩） | 142.3 KB | 23.8 KB | 21.9 KB | 125 ms | `clean-css`（反大 0.1 KB） |
| `lightningcss@1.33.0` | 135.3 KB | 23.4 KB | 21.4 KB | 6.6 ms | 10 MB 原生二进制 + MPL-2.0 |

### 三、JS 压缩实测（Dragonfly 全部 19 份浏览器产物）

| 方案 | 原始体积 | Gzip | Brotli | 耗时 | 额外依赖 / 许可 |
| --- | ---: | ---: | ---: | ---: | --- |
| 未压缩 | 306.1 KB | — | 80.5 KB | 0 ms | 0 |
| `esbuild@0.28.2`（Dragonfly 已内置） | 149.3 KB | 57.1 KB | 54.0 KB | 39.6 ms | 0（MIT） |
| `hexo-yam`（`terser` 二次处理 prod） | 149.3 KB | 59.4 KB | 55.7 KB | — | 0 B 收益 |
| `terser@5.51.2` | 150.3 KB | 57.8 KB | 54.0 KB | 608.8 ms | BSD-2-Clause |
| `oxc-minify@0.163.0` | 145.9 KB | 55.1 KB | 52.0 KB | 13.3 ms | 3.9 MB 原生二进制 |

### 四、SVG 与 JSON

- **JSON**（`owo.json` / `search.json` / `vercel.json`）：本身已是紧凑格式或由原生 `JSON.stringify` 输出，额外压缩收益为 0 B。
- **SVG**（2 个图标共 8.4 KB）：`svgo` 总计仅省约 1.0 KB；静态图标直接预优化一次即可，没有必要在每次构建时重复运行 `svgo`。

### 五、为什么这些差异在工程上不显著

单看表格中的绝对数字，容易产生“`hexo-yam` 压缩率更高”“`lightningcss` 快将近一倍”的直觉，但放到真实网络传输与端到端构建链路中做定量换算，结论完全不同：

1. **单页均摊与 TCP 离散效应**：读者是按单页访问，而非一次拉取全站 62 页。
   - **HTML**（`esbuild` vs `hexo-yam`）：全站 Brotli 差值 `12.9 KB` 均摊到单页仅 **`213 B/页`**；
   - **CSS**（`esbuild` vs `lightningcss`）：全站共享且走浏览器强缓存的 `css/index.css` Brotli 差值仅 **`0.4 KB`（`410 B`）**。
   - 标准以太网单个 TCP 数据包有效载荷 `MSS = 1460 B`（初始拥塞窗口 `IW10 ≈ 14.6 KB`），`213 B` 与 `410 B` 连单个数据包的三分之一都不到，几乎不会减少任何一次 RTT 往返；即便在 `10 Mbps`（`1.25 MB/s`）弱网下，传输时间差也仅 **`0.17 ms` / `0.33 ms`**，远低于普通网络抖动（`~20 ms`）与人眼感知阈值（`~100 ms`），信噪比 `< 0.02`，物理上完全淹没在网络底噪中。
2. **阿姆达尔定律（提升一个系统的一个部分的性能对整个系统有多大影响）**：在整站冷构建约 `3400 ms` 的总耗时里，CSS 压缩仅占 `p = 11.5 / 3400 ≈ 0.34%`。即便把 CSS 压缩加速到 `0 ms`（无限快），端到端最大理论加速比也仅为 `1 / (1 - 0.0034) ≈ 1.0034×`；`lightningcss` 实际仅把总构建从 `3.400 s` 缩短到 `3.395 s`（省 `4.9 ms`，约 `0.14%`）。反观 `hexo-yam`，为换取单页 `213 B`，构建耗时从 `105 ms` 暴涨至 `1970 ms`（多花 `1865 ms`），整站构建反被拖慢 `+55%`。
3. **统计显著 ≠ 工程显著（叠加适配与维护摩擦）**：对 62 个页面做配对检验，稳定的 `~200 B` 差值确实会产生极小的 `p` 值（统计显著），但实际效果量（传输差 `< 0.4 ms`、构建差 `4.9 ms`）在工程上属于不可感知区间；而为此额外引入原生引擎或重型依赖链所带来的平台兼容适配、许可核查、版本升级冲突与激进压缩误伤风险，才是真正高昂且持续的维护成本。

---

## 附录二：Hexo 构建与部署耗时实测

社区里常有“Hexo 构建部署动辄半分钟、太慢了”的印象。我们对本站（Hexo 8 + Dragonfly）逐段实测了真实时间线，发现**绝大多数等待时间并不在 Hexo 生成本身**。

### 一、本地构建各阶段实测

| 环节 | 实测耗时 | 说明 |
| --- | ---: | --- |
| `hexo clean` | `0.62 s` | 清理 `db.json` 与 `public/`，日常写作无需每次执行 |
| `hexo generate`（冷构建，端到端） | `~3.4–4.2 s` | 含进程启动、加载插件、Markdown/Shiki/KaTeX、PBKDF2 600k 次（`0.21 s`）、内置压缩（`~3.4 ms`）与写出全部 130 个文件（写盘 `~0.55 s`） |
| `hexo generate`（热/增量构建，端到端） | `~1.9–2.6 s` | 复用 `db.json` 缓存，单文件变更写盘仅 `~0.57 s` |

### 二、典型“30 秒部署”的时间都去哪了？

| 耗时环节 | 常见旧写法 / 未优化状态 | 优化后（Dragonfly + 单进程增量部署） |
| --- | --- | --- |
| 包管理器外壳与进程冷启 | 串行调用 `pnpm exec` 分别跑 `clean` / `generate` / `deploy`（单次 `pnpm exec` 实测 `~2.45 s`，多次冷启合计 **`6–8 s`**） | 合并为单进程 `pnpm run deploy`（`hexo generate --deploy`），日常不无脑 `clean`（**省 5–8 s**） |
| 生成与压缩 | Stylus 编译 + `hexo-yam` 重压缩（单 HTML 压缩即占 `1.97 s`） | 内置 `esbuild` 编译与压缩（压缩仅 `~3.4 ms`，增量生成 **`~1.9 s`**） |
| 自动部署提交与签名 | `.deploy_git` 继承全局 `commit.gpgsign=true`，每次自动提交触发 GPG 签名/弹窗（**`0.5–10 s`**） | `.deploy_git` 局部关闭 `commit.gpgsign=false`（**`~0.1 s`**） |
| 本地打包与 Git 历史膨胀 | `.deploy_git` 累计百余次提交 / 106 MB / 1,500+ 松散对象，打包与 auto-gc 耗 **`1.5–4.6 s+`** | 定期 `git gc` 压缩为单 pack（106 MB → 62 MB，0 松散对象，**`< 0.3 s`**） |
| 跨境上传增量 Pack（最大头） | 侧栏随机标签云 + 加密随机盐 + `Date.now()` 毫秒戳导致每次构建 **64 个文件全变**，单次增量包高达 **`~940 KB`**，跨境 SSH 上传 + 解包耗 **`8–18 s`** | 改为确定性标签排序 + `encrypt.stable_salt: true` + `last_push_date` 取最新文章时间：连续构建伪变更从 **64 → 1 个文件**，日常仅传几 KB（**`< 1 s`**） |
| GitHub SSH 握手底噪 | 实测 `git ls-remote` 往返 **`~3.5 s`** | 固定网络物理底噪（**`~3.5 s`**） |
| **端到端总耗时** | **`~25–38 s`** | **日常增量约 `5–6 s`**（实测跨版本全量变更 119 文件 / 842 KB 也仅 **`8 s`**） |

由此可见，对于常规个人博客体量，Hexo 8 在清掉历史包袱、全站伪变更和外部工具的拖累后，本地生成与部署已经足够轻快，这正是 Dragonfly 现阶段专注深耕 Hexo、暂不急于跨框架重写的重要依据。
