<!-- SPDX-License-Identifier: Apache-2.0；Dragonfly 项目文件，来源与署名见 NOTICE。 -->

# 配置指南

本文说明配置位置、常用组合和生效条件。完整字段见 [\_config.yml](../_config.yml)；文章格式与图表、标签示例见[文章写作](writing.md)。

## 配置放在哪里

| 位置                                 | 职责                          | 示例                                  |
| ------------------------------------ | ----------------------------- | ------------------------------------- |
| 站点 `_config.yml`                   | Hexo 地址、目录、生成器和插件 | `url`、`root`、`theme`、`permalink`   |
| 站点 `_config.dragonfly.yml`         | 日常主题设置                  | 菜单、侧栏、公式、评论、CDN           |
| 站点 `_config.yml` 的 `theme_config` | 对主题设置的进一步覆盖        | 临时验证或多环境配置                  |
| 主题目录 `_config.yml`               | 随版本维护的主题默认设置      | 新字段的默认值与说明                  |
| 文章 front matter                    | 当前文章的局部设置            | `math`、`toc`、`aside`、`comments`    |

在当前支持的 Hexo 加载流程中，优先级为：站点 `theme_config` → 站点 `_config.dragonfly.yml` → 主题配置与程序默认值。嵌套对象逐层合并；数组可能合并而非整体替换，因此菜单、评论服务和图片列表等设置宜集中写在同一处。

字段名统一采用小写 `snake_case`（如 `cdn`、`seo.open_graph`、`code_blocks.mac_style`、`notice.outdate`、`notice.ai`）。`false` 是布尔值，`'false'` 是字符串；包含 `#` 的颜色值保留单引号，空对象改写多行配置时删去原有的 `{}` 或 `null`。

修改配置后运行 `pnpm exec hexo generate`（兼容 `npx hexo generate`）。切换高亮引擎、渲染器或路径设置时，先运行 `pnpm exec hexo clean` 清理旧输出与数据库缓存。

## 推荐生产配置（最佳实践）

以下组合覆盖多数现代个人博客的常见需求，不依赖外部搜索或压缩服务，浏览器端脚本负担较轻：

站点 `_config.yml`：

```yaml
theme: dragonfly
syntax_highlighter: shiki # 构建期双主题高亮，无需客户端 JS
external_link:
  enable: true
  field: site
```

站点 `_config.dragonfly.yml`（只需写入需要覆盖的项，未写项自动继承主题默认配置）：

```yaml
darkmode:
  enable: true
  auto_change: 1 # 跟随系统深浅色

appearance:
  preloader: true # 内置顶部细进度条

markdown:
  renderer: theme # 使用主题内置 Markdown 扩展与公式预处理

code_blocks:
  mac_style: true
  height_limit: 200
  fullpage: true
  shiki:
    themes:
      light: material-theme-lighter
      dark: material-theme-darker

math:
  use: katex # 或 mathjax（默认 server 模式构建期输出 SVG）
  per_page: true
  katex:
    mhchem: true
    copy_tex: true

article_style:
  link:
    enable: true
    external_icon: true

media:
  lazyload:
    enable: true
    field: post
  lightbox:
    use: photoswipe # 或 medium_zoom

search:
  use: minisearch # 300 篇以上建议改用 pagefind

seo:
  open_graph:
    enable: true
  structured_data:
    enable: true
  nofollow:
    enable: true
    field: site

navigation:
  enable: true
  cache: true
  preload: true

minify:
  enable: true # 复用内置 esbuild 压缩 HTML/CSS/JS/JSON

cdn:
  internal_provider: local
  third_party_provider: npmmirror # 海外站点可选 jsdelivr / unpkg
```

> [!TIP]
> 使用 Dragonfly 时，站点**无需**安装 `hexo-generator-searchdb`、`hexo-filter-nofollow`、`hexo-wordcount`、`hexo-pangu`、`hexo-blog-encrypt`、`hexo-yam`、`hexo-renderer-markdown-it-plus` 或独立代码高亮插件；上述能力均已内置并集成到主题构建与页面生命周期中。
> 使用 `pnpm` 安装主题依赖并配合子模块时，按 [README](../README.md#安装) 执行即可。

## 站点标识、菜单与外观

以下示例写入 `_config.dragonfly.yml`：

```yaml
nav:
  display_title: true
  fixed: true
menu:
  首页: / || fas fa-home
  内容 || fas fa-list:
    归档: /archives/ || fas fa-archive
    标签: /tags/ || fas fa-tags
social:
  fab fa-github: https://github.com/你的账号 || GitHub
  fas fa-envelope: mailto:hello@example.com || 联系邮箱
```

菜单项使用 `路径 || 图标`。子菜单由一层嵌套对象组成，分组名称也可附加图标；菜单只生成链接，目标页面由站点创建。社交项使用 `链接 || 描述 || 颜色`，颜色可省略。

`font` 设置字体名称和字号，`font.title_link` 与 `font.title_family` 可加载并指定站点标题专用字体。正文自定义字体可通过 `inject.head` 引入自己的 CSS，并在 `font.font_family` 中填写对应名称。

`icons.mode` 控制 Font Awesome 图标渲染方式：默认 `svg` 在构建期按需从本地 `@fortawesome/fontawesome-free` 提取页面实际使用的免费图标并内联为 SVG（CSS 伪元素图标转为 SVG `mask`），省去外部字体与样式表下载，同时兼容现有 `fas fa-*` / `fab fa-*` / `far fa-*` 类名与 `\f101` 等 Unicode 转义写法；若站点需使用自定义字体表或 Pro 字体，可设为 `font` 回退至传统 CDN 样式表。

自定义配色的完整 `theme_color` 示例位于配置文件的“外观与布局”部分。需要时取消整个配置块的注释，设置 `enable: true`；十六进制颜色保留引号，并同时填写浅色和深色的浏览器栏颜色。

`darkmode.default` 指定初始配色（`light` / `dark`）。`darkmode.auto_change: 1` 跟随系统，`2` 根据页面初始化时的浏览器本地时间判断日夜。`start`、`end` 表示日间起止小时，默认 6 与 18，`0` 表示午夜 0 点。手动选择的配色会优先使用。`darkmode.transition` 控制深浅色切换动效，可选 `fade`（默认，基于 View Transitions API 的 220ms 整屏柔和淡入淡出）、`ripple`（基于 View Transitions API 与 `clip-path` 的 380ms 按钮坐标圆形扩散）或 `none`（无过渡瞬间硬切）；不支持 View Transitions 或系统开启减少动态效果时自动回退为无过渡硬切。

`layout.max_width` 控制页面主容器的最大宽度（默认 `1200px`，隐藏侧栏时仍保持 `1000px`）。`article_style.link.enable` 可选开启正文与版权区链接增强样式（双层底线左向右划过、柔和背景与亮暗色自适应，不引起行高抖动也不遮挡相邻文字），`article_style.link.external_icon` 仅为 `http://`/`https://` 外链渲染前置纯 CSS SVG 外链图标并在悬停时微推，同时自动排除图片、锚点、按钮、脚注、文章提示块、黑幕、相册与友链卡片。

`appearance.preloader` 开启内置顶部细进度条，自带防闪烁延迟阈值（快速切页或首屏不闪现），在 Swup 切页与慢速首屏时均自动生效。

侧栏卡片通过各自的 `enable` 开关控制。`aside.card_categories.expand` 为 `none` 时显示完整层级，为 `true` 或 `false` 时提供默认展开或折叠的分组。`sort_order` 对应侧栏粘性容器内的 CSS flex `order` 整数，数值越小越靠前，留空则按模板默认顺序排列。

标签总览页（`type: tags`）的外观由 `home.tags_page` 控制：`style` 支持 `pill`（默认，统一胶囊徽章 + 篇数角标）、`cloud`（透明背景排版文字云，通过字号与字重/透明度体现篇数权重）与 `classic`（经典色块词云，使用确定性色板）；`order_by`（`length` / `name` / `random`）、`order` 与 `show_count` 均可全局设置或在单页 Front matter 中覆盖，且 `random` 与色板均为确定性映射，不会在重复构建时引入随机伪变更。

右下角工具栏 `rightside.item_order` 可通过逗号分隔的键名（`readmode, darkmode, hide_aside, toc, comment`）自定义折叠在齿轮内（`hide`）与常驻显示（`show`）的按钮顺序。`appearance.hr_icon` 控制水平分割线图标，其中 `icon` 为 Font Awesome Unicode（默认 `\f0c4`），`offset_top` 为图标垂直偏移（默认 `-10px`，更换图标后可用于微调居中）。

页脚导航采用分组列表：

```yaml
footer:
  nav:
    - width: 1
      content:
        - title: 内容
          item:
            - title: 归档
              url: /archives/
            - title: 关于
              url: /about/
```

`width` 是该组的伸展权重；条目可使用 `title` 与 `url`，也可通过 `html` 提供自定义内容。

## 多语言站点（i18n）

Hexo 默认只维护单一语言的首页、归档、分类、标签与搜索索引。Dragonfly 内置可选的 `i18n` 模块（默认 `i18n.enable: false`，关闭时不改变单语言站点的路由、模板缓存或构建行为），开启后按语言拆分路由与列表，并在各页输出 `<html lang>`、`<link rel="alternate" hreflang>` 与语言切换器：

```yaml
i18n:
  enable: true
  default_lang: zh-CN
  prefix_default_locale: false # true 时默认语言也带前缀，例如 /zh-cn/
  missing_translation: home # home / hide / fallback_notice
  switcher: true
  locales:
    zh-CN:
      label: 简体中文
      title: 我的博客
      subtitle: 记录与分享
    en:
      label: English
      prefix: en
      title: My Blog
      subtitle: Notes and Essays
      fallback_posts: false # true 时首页附带尚未翻译的默认语言文章
      menu:
        Home: / || fas fa-home
        Archives: /archives/ || fas fa-archive
        Tags: /tags/ || fas fa-tags
        Categories: /categories/ || fas fa-folder-open
      aside:
        card_announcement:
          content: Welcome to my blog.
      # 仅在需要微调内置界面文案时填写 ui，其余键沿用主题 languages/*.yml
      ui:
        aside:
          articles: Posts
```

开启后各语言的行为说明：

- **部分覆写**：`i18n.locales.<lang>` 下只需填写与默认配置不同的字段（如 `title`、`subtitle`、`menu`、`aside`、`footer`、`notice`、`search.placeholder` 等），其余字段自动继承站点与主题配置；界面内置翻译默认沿用 `languages/*.yml`，仅在需要调整个别词条时写入 `ui`。
- **列表与统计隔离**：首页、归档、分类、标签、侧栏文章数/最新文章/系列文章、上下篇与相关推荐均按当前语言隔离；MiniSearch 与 Fuse.js 会为带前缀的语言额外生成 `search.<prefix>.json`，Pagefind 会按各文档自身的 `<html lang>` 自动分片索引。
- **缺译处理**：`missing_translation` 支持三种策略：`home`（默认，切换至无译文语言时跳转该语言首页）、`hide`（在当前文章的语言切换器中隐藏无译文的语言）和 `fallback_notice`（为未翻译文章生成带原文提示横幅与 `canonical` 指向原文的回退页面）。
- **跨语言切换**：语言切换器链接附带 `data-no-swup`，切换语言时执行完整页面加载，以便同步更新 `<html lang>`、搜索索引地址与界面语言配置。

文章语言识别与多语言配对规则见[文章写作](writing.md#多语言文章)。

## 封面、正文图片与灯箱

| 位置             | 图片选择顺序                                                                         |
| ---------------- | ------------------------------------------------------------------------------------ |
| 文章顶部         | 文章 `top_img` → 文章 `cover` → `banner.default`                                     |
| 独立页面顶部     | 页面 `top_img` → `banner.default`                                                    |
| 首页、归档页     | `banner.index` / `banner.archive` → `banner.default`                                 |
| 标签、分类详情页 | `banner.tag_per` / `banner.category_per` 中的对应名称 → 通用详情页封面 → `banner.default` |

`banner.enable: false` 全局关闭顶部封面，文章或页面的 `top_img: false` 单独关闭当前页。当当前页横幅解析为图片地址时，主题会自动在 `<head>` 输出高优先级 `<link rel="preload" as="image" fetchpriority="high">` 帮助浏览器提前发现首屏主图。`cover` 下的三个开关分别控制首页、侧栏和归档中的文章封面显示。

普通文章图保留真实 `src`、`srcset` 与作者手写的尺寸，并补充浏览器原生懒加载属性；对于未手写宽高的本地静态图片（PNG/JPEG/GIF/WebP/SVG），构建期自动读取文件头补全 `width` 与 `height` 以降低页面布局抖动（CLS）。`media.lazyload.field: post` 处理正文，`site` 处理完整页面；专用图库保留自己的布局和加载流程。首屏关键图可写为：

```html
<img
  src="/img/cover.jpg"
  width="1200"
  height="675"
  loading="eager"
  fetchpriority="high"
  alt="文章封面"
/>
```

`no-lazyload` 类保留立即加载，`no-lightbox` 类让图片使用普通点击行为。`media.figcaption` 开启后，图注优先使用图片的 `title`，其次使用 `alt`。

`media.lightbox.use` 选择 `photoswipe`（MIT 全功能画廊，支持手势捏合缩放、滚轮缩放、图注与自动自然宽高探测，点击图片时再按需加载核心）或 `medium_zoom`（轻量原位放大）；`media.lightbox.options` 传给所选查看器。已有图片链接保持原链接，主题会为未链接的图片添加查看器入口。

## Markdown、代码高亮与公式

| `markdown.renderer` | 行为                                                 |
| ------------------- | ---------------------------------------------------- |
| `auto`              | 站点已注册 Markdown 渲染器时保留它，否则使用内置实现 |
| `theme`             | 由主题处理 `.md` 和 `.markdown`                      |
| `external`          | 使用站点渲染器，由站点负责 Markdown 扩展和公式解析   |

内置实现提供脚注、任务列表、上下标等扩展，并在文章渲染阶段处理公式；可通过 `markdown` 下的 `html`、`breaks`、`linkify`、`typographer`、`anchor`、`tex` 与 `plugins` 细粒度定制或单独开关。以下组合适合需要公式的站点：

```yaml
markdown:
  renderer: theme
  breaks: false
  tex:
    delimiters: all
math:
  use: katex
  per_page: true
  katex:
    mhchem: true
    copy_tex: true
```

`math.per_page: true` 将默认引擎用于文章和页面；为 `false` 时，由文章 front matter 的 `math: katex` 或 `math: mathjax` 选择。`math: false` 始终关闭该文章的公式处理。同一篇文章选择一个引擎。

KaTeX 在构建时生成 HTML；MathJax 的 `server` 模式在构建时生成 SVG。这两种方式的公开文章公式均可在关闭 JavaScript 后阅读。MathJax 的 `client` 模式在浏览器渲染，适合需要其客户端扩展的场景。

KaTeX 的 `options` 是构建参数。MathJax 的 `tex` 与 `tags` 用于 TeX 处理，`loader`、`output`、`chtml`、`enable_menu`、`lazy_margin` 及 `options` 用于客户端模式。两种引擎的 `mhchem` 分别启用化学公式支持。TeX 复制功能还需要 `post.copy.enable: true`。

### 代码高亮（Highlight.js 与 Shiki）

主题支持 Hexo 内置的 `highlight.js` 与主题内置的 `shiki` 两种构建期高亮引擎，均无需浏览器端高亮运行时，可在站点 `_config.yml` 中按需切换：

```yaml
# 站点 _config.yml
syntax_highlighter: shiki # 可选：highlight.js / shiki
```

- **`highlight.js`**：Hexo 默认高亮引擎，配色在主题配置 `code_blocks.highlight.theme`（`darker` / `pale night` / `light` / `ocean` / `false`）中调整，高亮选项位于站点 `_config.yml` 的 `highlight` 段。
- **`shiki`**（推荐）：基于 VS Code TextMate 语法的构建期双主题高亮，使用 CSS 变量自动跟随站点亮/暗模式切换，无需客户端高亮 JS。在主题配置 `code_blocks.shiki` 下设置亮色/暗色主题与行号行为（站点 `_config.yml` 同名 `shiki` 段可覆盖）；`code_blocks` 顶层的 `mac_style`、`height_limit`、`word_wrap`、`copy`、`language`、`shrink`、`fullpage` 为两种引擎共用：

```yaml
# 站点 _config.dragonfly.yml
code_blocks:
  mac_style: true
  height_limit: 200
  copy: true
  language: true
  fullpage: true
  shiki:
    themes:
      light: material-theme-lighter
      dark: material-theme-darker
    background:
      light: '#f6f8fa' # 留空则沿用所选 Shiki 主题默认底色
      dark: '#171717'
    line_number: true
    line_threshold: 0
    tab_replace: ''
    exclude_languages: []
```

`code_blocks.shiki.themes.light` 与 `dark` 支持全部 Shiki 内置主题名（见 [Shiki 主题列表](https://shiki.style/themes)），也支持指向本地 VS Code TextMate 主题 JSON 文件的路径；如需让代码块底色与页面卡片更融合，可通过 `code_blocks.shiki.background.light / dark` 覆写底色而不改动语法配色规则。开启 `charts.mermaid.enable` 与 `charts.mermaid.code_write` 时，Shiki 会自动跳过 `mermaid` 围栏代码块，无需手动加入 `exclude_languages`。切换高亮引擎或配色后，运行 `pnpm exec hexo clean && pnpm exec hexo generate` 重新构建页面与样式。

## 标签排序、AI 标识与文章时效提示

主题默认保持文章 Front matter 中 `tags` 的书写顺序渲染文章底部标签、首页卡片标签和本地搜索索引标签，不受全局标签集合插入顺序影响。

开启 `notice.ai` 后，可在文章正文顶部显示 AI 参与等级提示块，并在 `<head>` 输出语义化标签及符合 GB 45438-2025 附录 E 结构的隐式元数据（仅 `A1`–`A4` 输出 `AIGC` JSON，`A0` 不输出）：

```yaml
notice:
  outdate:
    enable: true
    style: flat
    limit_day: 365
    position: top
  ai:
    enable: true
    style: flat
    policy_url: /policy/ai/
    hide_tags: true
    show_levels: [A0, A1, A2, A3, A4]
    meta:
      enable: true
```

主题会优先读取文章 Front matter 的 `ai` 字段；未填写时自动回退读取文章标签中的 `A0`–`A4`。开启 `hide_tags: true` 可避免将 `A0`–`A4` 等级标签渲染进文章标签列表、标签云、标签计数、搜索索引和相关推荐匹配。`notice.outdate`（文章时效提示）与 `notice.ai` 共用统一的 `.post-notice` 提示块外观（`style: flat` / `simple`）及语言包配置，默认提示文案在 `languages/*.yml` 的 `post.outdate_notice` 中设置。

### 相关文章推荐与上下篇导航

- **相关文章（`post.related`）**：默认启用 `algorithm: hybrid`（内置确定性多信号混合算法），综合同 `series`、多级 `categories` 公共前缀、可见 `tags` 的 IDF 加权以及标题与正文（基于 Node 原生 `Intl.Segmenter` 分词）的 TF-IDF 余弦相似度打分，并按「得分 → 发布时间 → 路径」确定性排序（结果稳定可复现），自动排除隐藏 AI 标签与默认 `noindex` 整篇加密文章；也可设为 `taxonomy` 仅按系列与分类标签打分。
- **上下篇导航（`post.pagination` / `post.pagination_scope`）**：`pagination` 控制方向（`1` 较旧在左、`2` 较新在左、`false` 关闭），`pagination_scope` 可选 `all`（全站）或 `category`（同最深层分类）；带有 `series` 字段的系列文章始终优先按 `series` 配置顺序串联，且自动跳过隐身与默认 `noindex` 加密文章。

## 内置文章与局部内容加密

主题内置内容加密引擎（Node 原生 `node:crypto` 构建期加密 + 浏览器原生 `Web Crypto API` 按需解密），采用 **PBKDF2-SHA256**（默认 600,000 次迭代）与 **AES-256-GCM** 认证加密，支持整篇文章加密与文章内局部 `{% encrypt %}` 块加密；不再依赖或兼容 `hexo-blog-encrypt`。

```yaml
encrypt:
  enable: true
  abstract: null            # 留空使用语言包默认文案
  message: null
  wrong_pass_message: null
  cache_ttl: 0              # 0 不缓存 / session 仅当前标签页有效 / 正整数为分钟数
  lock_button: true         # 解锁后顶部显示「重新锁定」操作栏
  stable_salt: false        # 开启后按路径与密文派生确定性盐值，减少 Git 差异
  kdf_iterations: 600000    # 单篇或局部块可通过 kdf_iterations 单独覆盖
  noindex: true             # 禁止整篇加密文章进入搜索引擎、Sitemap、RSS/Atom、JSON-LD、站内搜索与相关推荐
  unlisted: false           # 开启后整篇加密文章默认不出现在首页、归档、分类、标签与侧栏列表，仅可直链访问
```

- **防止明文泄露与意外索引**：整篇加密时正文与目录（TOC）一并封装在 AES-256-GCM 密文中，同步清空 Hexo `excerpt`/`more`（防止 `<!-- more -->` 明文泄露）；默认开启 `noindex: true` 时自动输出 `<meta name="robots" content="noindex, nofollow">`、移除 Sitemap 与 RSS/Atom 条目、跳过 `BlogPosting` JSON-LD、剥离链接预览 `article:tag`、排除出站内搜索与相关文章推荐（单篇可按需以 `indexing: true` / `sitemap: true` / `feed: true` / `robots: false` 单独放行）；公开文章内的局部 `{% encrypt %}` 块会自动从搜索、摘要、链接预览与 RSS 中剥离，仅保留公开段落。
- **隐身直链与口令体检**：任意文章（不限于加密文章）均可在 Front matter 中设置 `hidden: true`，使其从首页、归档、分类/标签列表与计数、侧栏最新文章、上下篇分页、订阅源、Sitemap 与搜索中隐藏，仅保留直链页面（自动附带 `noindex, nofollow`）；开启 `encrypt.unlisted: true` 可令所有整篇加密文章默认隐身（单篇可用 `hidden: false` 覆盖）。构建期若检测到纯数字、单一重复字符或不足 12 位的弱口令，会输出非阻塞 `WARN` 提醒（不会打印密码本身）；高敏文章可在 Front matter 或 `{% encrypt %}` 标签中单独覆盖 `kdf_iterations`（如 `1000000`）。
- **可控缓存期限**：`cache_ttl` 设为 `session`（存入 `sessionStorage`）或正整数分钟数（存入 `localStorage` 并记录 `expires_at`）时，浏览器**仅**缓存该篇/该块对应的 32 字节派生密钥与盐值绑定，不会存储明文密码；到期、换盐改密码或点击「重新锁定」时自动失效。
- **按需加载**：仅在页面存在加密块时动态加载 `encrypt_runtime`，未加密文章不加载解密脚本；解锁后自动触发代码高亮工具栏、目录、公式、ECharts / Chart.js / Mermaid 图表与灯箱初始化。
- 整篇与局部块写作语法见[文章写作](writing.md#局部内容加密)。

## 搜索与导航

主题内置三套本地搜索引擎，无需注册 Algolia 账号、维护爬虫或安装 `hexo-generator-searchdb`，在本地 `hexo server` 与静态托管环境下均可直接使用，不受外部 API 额度、审核或跨境延迟影响。三套引擎共用同一套命令面板交互：支持 `Ctrl/Cmd+K` 或 `/` 唤起、分类/标签快筛、最近搜索历史、小节 `#` 标题锚点直达、键盘 `↑`/`↓`/`Enter` 导览与结果页关键词高亮。

### 三套本地搜索引擎选型与取舍

对于长期习惯 Algolia / DocSearch 的站长，选择本地搜索时最核心的权衡在于**中文模糊容错度**、**索引下载体积**与**长文扩展性**：

| 维度 | `minisearch`（推荐默认） | `fuse`（Fuse.js） | `pagefind` |
| --- | --- | --- | --- |
| 底层机制 | 倒排索引 + BM25+ 加权 + 浏览器原生 `Intl.Segmenter` 词典回溯级联 | Bitap 字符级模糊匹配 + 220 字滑动分块 | Rust 构建的分片 WASM 倒排索引 |
| 适用规模 | 1–300 篇文章（`search.json` 约 < 1 MB） | 1–150 篇文章（短文/笔记、高容错检索） | 300+ 篇文章或百万字大型长文库 |
| 索引与网络 | 单次拉取 `search.json`，命中后全本地毫秒级响应 | 与 `minisearch` 共享 `search.json`，仅引擎脚本按需加载 | 按查询词按需拉取几十 KB 分片，总流量随文章数增长较慢 |
| 中文模糊与容错 | **均衡精准**：6 级级联（精确词 → 前缀联想 → 跨词连续子串 → 语义词编辑距离 → 单字跳错/多词丢词），可搜中错字（如「搜素引擎」「编缉器」）同时保持较好相关度 | **宽松模糊**：字符级编辑距离与打散字符召回能力较强，适合记忆模糊或大量非规范缩写；噪音相对略高 | **精确高效**：词项切分与多语言分片速度较好，但对中文错别字与跨词子串的容错弱于前两者 |
| 高级查询语法 | 多词空格组合（自动去停用词与丢词降级） | 支持扩展语法：`'精确词`、`!排除词`、`^开头`、`a \| b` | 多词短语与双引号精确短语 |
| 小节锚点子结果 | 支持（匹配文章内带 `id` 的标题，直达 `#anchor`） | 支持（匹配文章内带 `id` 的标题，直达 `#anchor`） | 支持（每个命中锚点附带独立正文摘录） |
| 运维与构建成本 | 低，纯 JSON 生成，无原生二进制依赖 | 低，与 `minisearch` 相同的纯 JSON | 低，通过 Node API 内存构建（内置 `minify` 已默认排除 `**/pagefind/**`） |

**快速决策建议：**

* **绝大多数个人博客（几十到两三百篇）优先选 `minisearch`**：中文错字、前缀、跨词子串和标题/标签权重排序表现最均衡，单次请求即可获得较快的本地检索体验。
* **偏好宽容模糊或布尔筛选语法选 `fuse`**：当你经常使用 `'精确短语`、`!排除词`、`A | B` 或希望即使拼写偏差较大也能尽量召回候选文章时，可切换到 `fuse` 并按需微调 `threshold`（`0` 最严格、`1` 最宽松，建议 `0.3`–`0.4`）。
* **文章数量超过 300 篇或单篇体量较大时切到 `pagefind`**：`minisearch` 与 `fuse` 为了在开启 `cdn.internal_provider: custom` 跨域托管脚本时仍可直接运行，默认在主线程解析 `search.json`（不依赖受同源策略限制的 Web Worker）。当站点 `search.json` 原始体积逼近或超过 1 MB、首次搜索出现明显传输或解析耗时时，改用 `pagefind` 走分片 WASM 按需加载是更合适的扩展路径。

### 搜索配置示例

站点 `_config.dragonfly.yml`：

```yaml
search:
  use: minisearch # 可选：minisearch / fuse / pagefind
  minisearch:
    path: search.json
    field: post
    preload: false
    top_n_per_article: 2
    sub_results: 3
    fuzzy_distance: 1
    pagination:
      enable: true
      hits_per_page: 8
    cdn: null
  fuse:
    path: search.json
    field: post
    preload: false
    top_n_per_article: 2
    sub_results: 3
    threshold: 0.35
    min_match_char_length: 1
    use_extended_search: true
    pagination:
      enable: true
      hits_per_page: 8
    cdn: null
  pagefind:
    bundle_path: pagefind
    field: post
    sub_results: 3
    preload: false
    pagination:
      enable: true
      hits_per_page: 8
```

三套内置引擎均会在构建期自动清洗代码块行号 `.gutter`、KaTeX/MathJax 渲染层、`svg`/`mermaid` 与隐藏数据，自动移除已识别加密文章的正文并保留标题与可见分类标签，且搜索结果卡片均展示所属分类层级与标签（支持关键词高亮、点击分类/标签即时过滤，并保持 Front matter 标签顺序）；也可在文章 Front matter 设置 `indexing: false` 将单篇排除出索引。主题内置 `minify` 已默认排除 `**/pagefind/**` 与 `search.json`；若改用第三方压缩插件（如 `hexo-yam`），请同步在对应配置中排除 `**/pagefind/**`。

```yaml
navigation:
  enable: true
  cache: true
  preload: true
  timeout: 10000
  exclude:
    - /policy/
```

预加载同时要求 `cache` 和 `preload` 为 `true`。`exclude` 精确比较 URL 的 `pathname`（填写站点内路径如 `/policy/`，子路径部署时会自动拼接 `root`，已含 `root` 也不会重复拼接），查询参数和片段不参与匹配。单个链接或其父元素可添加 `data-no-swup`，让链接走普通整页导航。

### 内置输出压缩

开启 `minify.enable: true` 可复用主题内置的 `esbuild` 与原生 `JSON.stringify` 压缩构建产物，不额外引入新的压缩依赖：

```yaml
minify:
  enable: true
  skip_server: true # hexo server 本地预览跳过压缩
  html: true        # 压缩内联脚本/样式/JSON-LD、去除注释与跨标签换行，保留 <pre>/<code>/加密载荷与行内间距
  css: true         # 自动跳过主题已预压缩的 css/index.css，仅处理站点自定义 CSS
  js: true          # 自动跳过主题已预压缩的 js/build/production/**，仅处理站点自定义 JS
  json: true
  exclude:
    - '*.min.css'
    - '*.min.js'
    - '**/pagefind/**'
    - search.json
```

HTML 压缩对重复出现的内联脚本与样式做内存缓存，不删除合法闭合标签或改写属性引号，可安全配合 Swup 无刷新导航与加密载荷使用；整站构建增量耗时通常在百毫秒级。

## 评论、字数与访问统计

```yaml
comments:
  use:
    - Waline
  lazyload: true
  waline:
    server_url: https://comments.example.com
```

先部署对应评论服务，再填写 `comments.artalk.server`、`comments.twikoo.env_id` 或 `comments.waline.server_url`。`comments.use` 最多保留两个服务，第一个默认显示。各服务的 `option` 用于传递其组件参数。文章可通过 `comments: false` 隐藏评论区。

`comments.count` 与 `card_post_count` 分别控制文章页和首页的评论数。默认开启 `comments.lazyload: true`，滚动至距离评论区约 `300px` 时并行拉取评论脚本与样式表并初始化；若希望首屏立即拉取文章页评论数/阅读量，可设为 `lazyload: false`。访问量通常由 Vercount 提供，默认评论服务启用自己的 `visitor` 或 `pageview` 时，文章阅读量优先使用该服务。

`post.wordcount.enable` 使用主题内置统计（无需额外安装 `hexo-wordcount`）。Vercount 的 `api_url` 接受兼容接口：POST JSON `{"url":"https://example.com/post/","isNewUv":true}`，成功响应形如 `{"status":"success","data":{"site_uv":1,"site_pv":1,"page_pv":1}}`。请求失败时显示 `—`，`timeout` 单位为毫秒。

## CDN、子路径与开发模式

主题在构建时解析资源 URL：`plugins.yml` 提供第三方包名、版本与文件路径，构建清单提供主题入口和 chunk，`cdn` 配置决定最终地址。生成器仍会输出本地主题资源；远程资源的上传和 CDN 服务由部署端管理。

自定义 URL 有三种入口，都位于主题配置的 `cdn` 段：

| 配置                     | 用途                            | 生效条件                               |
| ------------------------ | ------------------------------- | -------------------------------------- |
| `custom_format`          | 批量生成第三方资源的完整 URL    | `third_party_provider: custom`         |
| `internal_custom_format` | 为主题内部 JS 使用独立 URL 模板 | `internal_provider: custom`            |
| `option.<资源键>`        | 直接指定单个文件的完整 URL      | 对应项填写非空地址；开发模式忽略内部项 |

内部 provider 为 `custom` 且独立模板为空时，会回退到 `custom_format`。主题代码通常与 npm 镜像采用不同的目录布局，自建 CDN 时宜明确填写独立模板。完整逐项覆盖清单已列在 [\_config.yml](../_config.yml) 的 `cdn.option` 下，取消所需行的注释即可填写。

构建时，主题按每页引用的外部脚本、样式表、预加载资源和组件配置生成 `preconnect`。更换 CDN、单项资源地址或通过 `inject.head` 注入远程样式时，重新构建即可，无需另填域名。普通文章外链不会触发预连接。

内部资源支持 `local`、`custom`；第三方支持 `local`、`jsdelivr`、`unpkg`、`cdnjs`、`npmmirror`、`zstatic`、`custom`。本地第三方文件放在站点 `source/pluginsSrc/<包名>/<文件路径>`，版本和路径见 [plugins.yml](../plugins.yml)。仅选择 `local` 不会下载这些组件。

npmmirror 与 zstatic 已内置地址模板，可直接选择：

```yaml
cdn:
  internal_provider: local
  third_party_provider: npmmirror # 也可选 zstatic
```

| provider    | 内置地址规则                                                                  |
| ----------- | ----------------------------------------------------------------------------- |
| `npmmirror` | `https://registry.npmmirror.com/${name}/${version}/files/${file}`             |
| `zstatic`   | `https://s4.zstatic.net/ajax/libs/${cdnjs_name}/${version}/${min_cdnjs_file}` |

这两个 provider 的主地址固定包含版本；`custom_format` 仅在选用 `custom` 时读取，原有自定义模板继续有效。zstatic 使用 cdnjs 的名称、路径和压缩文件映射；标记 `cdnjs: false` 的组件与 cdnjs provider 一样回退到 unpkg。

浏览器回归使用本地发行文件验证 URL 规则与组件运行；实际 CDN 可达性由对应服务端策略与网络环境决定（zstatic 部分路径在某些网络环境下可能返回 403/1010，建议上线前抽检）。内置回退依据资源清单，在构建时确定最终 URL。

```yaml
cdn:
  internal_provider: local
  third_party_provider: custom
  version: true
  custom_format: https://registry.npmmirror.com/${name}/${version}/files/${file}
```

下面是自建主题 CDN、并为一个第三方组件单独指定地址的片段。示例域名需替换为实际托管地址：

```yaml
cdn:
  internal_provider: custom
  internal_custom_format: https://cdn.example.com/dragonfly/${version}/${file}
  third_party_provider: jsdelivr
  option:
    fontawesome: https://cdn.example.com/fontawesome/css/all.min.css
```

主题内部脚本需要连同其引用的全部 chunk 一起上传；字体样式表还需要能访问相对路径下的字体文件。页面、文章图片及 `inject` 中手写的 URL 不经过这套资源映射，按各自配置设置地址。

单项 `cdn.option` 优先于 provider；开发模式强制内部资源使用本地构建，并忽略其单项覆盖。生产模式下，站点生成的 CSS 默认使用本地地址，显式的 `cdn.option.main_css` 可指定其他地址。`cdnjs` 和 `zstatic` 对 `plugins.yml` 中标记 `cdnjs: false` 的资源回退到 unpkg。

| 占位符                                | 内容                                     |
| ------------------------------------- | ---------------------------------------- |
| `${name}`                             | 包名，包含作用域                         |
| `${version}`                          | 第三方声明版本；内部 JS 使用源码摘要前缀 |
| `${file}` / `${min_file}`             | 包内原始路径 / 对应的压缩文件路径        |
| `${cdnjs_name}`                       | cdnjs 上的名称或别名                     |
| `${cdnjs_file}` / `${min_cdnjs_file}` | cdnjs 文件路径 / 对应的压缩路径          |

`cdn.internal_custom_format` 为内部资源单独设置模板。内部 JS 的 `${file}` 形如 `dist/source/js/build/production/main-….js`；上传时保留资源包的目录层级。`${version}` 对内部 JS 是源码摘要，不等同于 npm 版本号。`version` 开关控制内置 provider 的版本标记，自定义模板按自身内容展开。

子路径部署要同时设置站点 `url` 与 `root`，例如 `https://example.com/blog` 与 `/blog/`。导航排除路径、手写脚本地址和自定义注入资源都要按实际部署路径填写。

## 部署缓存与响应头建议

Dragonfly 构建输出的 `/js/build/*` 均带有内容哈希，可直接长期不可变缓存（`immutable`）；`/css/*`、`/img/*` 与 `/pagefind/*` 适合使用 `stale-while-revalidate` 兼顾二次访问速度与版本更新。由于不同托管平台的配置文件属于站点基础设施、易与自定义路由冲突，主题不自动生成平台文件，可按所用平台将下列片段放入站点 `source/`：

### Vercel（`source/vercel.json`）

```json
{
  "routes": [
    {
      "src": "/js/build/(.*)",
      "headers": { "Cache-Control": "public, max-age=31536000, immutable" },
      "continue": true
    },
    {
      "src": "/css/(.*)",
      "headers": { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" },
      "continue": true
    },
    {
      "src": "/(img|font|pagefind)/(.*)",
      "headers": { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" },
      "continue": true
    },
    {
      "src": "/(.*)",
      "headers": {
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "X-Frame-Options": "SAMEORIGIN"
      },
      "continue": true
    },
    { "handle": "filesystem" },
    { "src": "/(.*)", "status": 404, "dest": "/404.html" }
  ]
}
```

> 若站点未开启 `error_404.enable: true` 或采用子路径部署，可删除末行 `404.html` 规则或调整路径前缀。

### Cloudflare Pages / Netlify（`source/_headers`）

Hexo 默认忽略以下划线开头的文件，需同步在站点 `_config.yml` 中配置 `include: [_headers]`（Cloudflare Pages 会自动将不存在路径指向 `/404.html`，无需额外路由规则）：

```text
/js/build/*
  Cache-Control: public, max-age=31536000, immutable

/css/*
  Cache-Control: public, max-age=3600, stale-while-revalidate=86400

/img/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/font/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/pagefind/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
```

### Nginx

```nginx
location ^~ /js/build/ {
  add_header Cache-Control "public, max-age=31536000, immutable";
}
location ^~ /css/ {
  add_header Cache-Control "public, max-age=3600, stale-while-revalidate=86400";
}
location ~* ^/(img|font|pagefind)/ {
  add_header Cache-Control "public, max-age=86400, stale-while-revalidate=604800";
}
```

## 扩展与常见排查

`seo.nofollow` 可内置为站外链接自动补充 `external nofollow noreferrer`（无需额外安装 `hexo-filter-nofollow`）。`inject.head`、`inject.bottom` 接受 HTML 字符串列表；跨页面脚本的挂载方式见[开发文档](development.md)。

| 现象                 | 先检查                                                                 |
| -------------------- | ---------------------------------------------------------------------- |
| 配置修改后无变化     | 是否写在主题配置中；站点 `theme_config` 是否覆盖了同名项；是否重新生成 |
| 公式仍显示源码       | Markdown 渲染职责、`math.use`、文章的 `math` 与 `per_page`             |
| 搜索索引返回 404     | `search.use` 是否正确、`minisearch`/`fuse` 的 `path` 与 `cdn` 或 `pagefind.bundle_path` 与子路径 `root` 是否匹配 |
| 图表显示为普通代码   | 对应组件是否开启；ECharts JSON 是否有效；Mermaid 围栏需开启 `code_write`（使用 `highlight.js` 时还需将其加入 `highlight.exclude_languages`） |
| 切页后自定义按钮失效 | 初始化是否只在首次加载运行；是否注册页面挂载与清理                     |
| 本地组件返回 404     | `source/pluginsSrc` 下是否具有实际文件及其关联字体、样式               |

文章许可由 `post.copyright` 设置，复制附注由 `post.copy.copyright` 设置。站点署名使用 `footer.owner`，框架与主题信息使用 `footer.copyright`；主题代码许可及第三方来源见 [NOTICE](../NOTICE)。
