<!-- SPDX-License-Identifier: Apache-2.0；Dragonfly 项目文件，来源与署名见 NOTICE。 -->

# 迁移到 Dragonfly

先保存现有配置和自定义改动，再更新主题代码。本文用于已有站点；新站点直接按 [README](../README.md#安装) 安装。

## 名称对应

| 旧名称                    | 新名称                  |
| ------------------------- | ----------------------- |
| `themes/butterfly`        | `themes/dragonfly`      |
| `_config.butterfly.yml`   | `_config.dragonfly.yml` |
| `theme: butterfly`        | `theme: dragonfly`      |
| 浏览器接口 `btf`          | `dragonfly`             |
| `/img/butterfly-icon.png` | `/img/dragonfly.svg`    |

主题目录、站点的 `theme` 与根目录配置文件名要对应。保留已有 `_config.butterfly.yml` 的内容并重命名，可以沿用头像、封面、评论和文章许可设置；主题默认配置用于逐项核对新增字段。

## 普通目录安装

以下命令在站点根目录执行，目标名称应尚未使用：

```sh
mv themes/butterfly themes/dragonfly
mv _config.butterfly.yml _config.dragonfly.yml
```

在站点 `_config.yml` 中改为 `theme: dragonfly`。同步更新 `package.json` 脚本和自定义工具中的主题路径。若主题目录本身是 Git 仓库，核对其远端后获取 Dragonfly 代码，并保留本地自定义改动。

## Git 子模块安装

本项目站点已经包含迁移提交，更新站点仓库后执行：

```sh
git submodule sync --recursive
git submodule update --init --recursive
```

自行迁移、且原子模块注册名为 `themes/butterfly` 时，在工作区清理完待提交改动后执行：

```sh
git submodule update --init themes/butterfly
git mv themes/butterfly themes/dragonfly
git config -f .gitmodules --rename-section submodule.themes/butterfly submodule.themes/dragonfly
git config --rename-section submodule.themes/butterfly submodule.themes/dragonfly
git submodule set-url themes/dragonfly https://github.com/LynxCatTheThird/hexo-theme-dragonfly.git
git -C themes/dragonfly fetch origin dev
git -C themes/dragonfly checkout --detach origin/dev
git mv _config.butterfly.yml _config.dragonfly.yml
```

`git mv` 会处理工作目录和子模块路径；内部 `.git/modules/` 存储名可能保留旧名称，由 Git 管理。核对 `.gitmodules`、`git submodule status`、站点 `theme` 与脚本路径后再提交。主题提交应先能从 Dragonfly 远端获取，站点再提交对应 gitlink。

## 渲染器与依赖

Git 安装的主题具有自己的依赖目录：

```sh
pnpm --dir themes/dragonfly install --prod --config.lockfile=false
# 或使用 npm：npm install --prefix themes/dragonfly --omit=dev --no-package-lock
pnpm exec hexo clean
pnpm exec hexo generate
```

本项目站点的 `postinstall` 会自动优先使用 `pnpm`（缺失时回退 `npm`）安装上述生产依赖；修改主题并运行测试时，在主题目录执行 `pnpm install --config.lockfile=false`（或 `npm install --no-package-lock`）安装开发依赖。

从站点私有渲染器迁移时，先选择 `markdown.renderer`。`theme` 使用内置 Markdown 与公式处理，`external` 保留站点渲染器。确认自定义 Markdown 扩展与文章输出后，再清理重复的私有 renderer 和依赖。数学引擎及组件组合见[配置指南](configuration.md)。

## 自定义脚本

主题浏览器公共接口已统一为 `window.dragonfly`（旧的 `window.btf` 兼容别名已移除）。已有自定义脚本需同步改用 `dragonfly`。

旧脚本若只监听首次加载，需要补充页面挂载逻辑。页面初始化通过 `pageLoad` 注册，监听器用 `addPageEventListener`，异步任务捕获 `pageSignal`，图表和观察器在 `pageCleanup` 中释放。完整示例见[开发文档](development.md#一个可重复挂载的组件)。

逐页脚本添加 `data-swup-reload-script`；注册全局挂载回调的脚本保持一次初始化。同一模块 URL 的顶层代码会被浏览器缓存，重复插入模块脚本应配合显式挂载。

## 配置破坏性变更

自 Butterfly 或早期版本升级到当前版本时，需同步检查以下已移除或替换的配置项：

- **配置结构重组与全量小写 `snake_case`**：6.0 alpha 将原有 80 个分散顶层键重组为 7 大类、36 个分组块（不保留旧平铺键兼容），并将主题自有与封装键全部统一为小写 `snake_case`：
  - 分组收拢：`CDN` → `cdn`；顶部封面 → `banner`；首页与副标题 → `home`；外观细节与进度条 → `appearance`；右侧工具栏 → `rightside`；文章阅读功能 → `post`；时效与 AI 提示 → `notice.outdate` / `notice.ai`；正文样式 → `article_style`；图表 → `charts`；图片与灯箱 → `media`；评论服务参数 → `comments`；SEO 与内置外链 `nofollow` → `seo`。
  - 命名统一：`appearance.hr_icon.icon_top` → `offset_top`；`aside.card_tags.orderby` / `aside.card_post_series.orderBy` / `series.orderBy` → `order_by`；`rightside.item_order` 中的 `hideAside` → `hide_aside`；`code_blocks.macStyle` → `mac_style`；`search.*.pagination.hitsPerPage` → `hits_per_page`；`comments.twikoo.envId` → `env_id`；`comments.waline.serverURL` → `server_url`；`math.mathjax.enableMenu` → `enable_menu`；`math.mathjax.options.lazyMargin` → `math.mathjax.lazy_margin`；`charts.chartjs` 下的 `fontColor` / `borderColor` / `scale_ticks_backdropColor` → `font_color` / `border_color` / `scale_ticks_backdrop_color`；`markdown` 下的 `xhtmlOut` / `langPrefix` / `maxNesting` / `anchor.uniqueSlugStartIndex` / `anchor.tabIndex` / `tex.mathFence` / `tex.allowInlineWithSpace` 均改为对应 `snake_case`；文章 Front matter 推荐使用 `outdate: false`（仍兼容旧 `noticeOutdate: false`）。请以 [\_config.yml](../_config.yml) 重新核对站点 `_config.dragonfly.yml`。
- **依赖精简**：移除 `moment-timezone`（改用原生 `Intl.DateTimeFormat`）、`typed.js`（改用内置零依赖打字机 `home.subtitle`）、`vanilla-lazyload`（统一使用原生 `<img loading="lazy">`）；内置外链 `seo.nofollow` 替代 `hexo-filter-nofollow`，排版层使用原生 CSS `text-autospace: normal` 替代 `hexo-pangu`。
- **本地搜索替换**：`search.use: local_search`、`search.local_search` 及对 `hexo-generator-searchdb` / 站点 `search.path` 的依赖已移除；改用内置的 `search.use: minisearch`（默认生成 `search.json`，支持中文词典回溯模糊）、`search.use: fuse`（Fuse.js 字符级模糊与扩展语法）或 `search.use: pagefind`（内置分片 WASM 索引），三套引擎选型取舍与参数见[配置指南](configuration.md#搜索与导航)。
- **文章时效提示文案迁移**：旧 `noticeOutdate.message_prev` 与 `message_next` 已移除，改由 `languages/*.yml` 中的 `post.outdate_notice` 统一管理，并与 `notice.ai` 共用 `.post-notice` 样式。
- **加载提示重构**：已移除全屏遮罩预加载与第三方 `pace-js`，替换为零外部依赖的内置顶部细进度条（`appearance.preloader`）。
- **图片灯箱替换为 PhotoSwipe v5（MIT）**：移除自 v4 起采用 GPLv3 / 商业双许可、与本主题 Apache-2.0 分发不便兼容的 `@fancyapps/ui`（`media.lightbox.use: fancybox` 及 `cdn.option` 中的 `fancybox` / `fancybox_css`），替换为 MIT 许可的 **PhotoSwipe v5**（`media.lightbox.use: photoswipe`，含 `cdn.option` 中的 `photoswipe` / `photoswipe_core` / `photoswipe_css`），保留轻量的 `medium_zoom`。
- **代码高亮升级与 Prism.js 移除**：已移除 Prism.js 运行时与样式适配（含 `cdn.option` 中的 `prismjs_*` 项），将 `code_blocks` 整理为通用外观/工具栏项 + `code_blocks.highlight`（原 `code_blocks.theme` 迁入 `code_blocks.highlight.theme`）+ 内置 **Shiki** 构建期双主题高亮（`code_blocks.shiki`），可在站点 `_config.yml` 中按需在 `syntax_highlighter: highlight.js` 与 `syntax_highlighter: shiki` 间自由切换。
- **样式管线脱离 Stylus 与 `normalize.css`**：主题已移除 `hexo-renderer-stylus` 与 `normalize.css`，全部样式迁为 `styles/` 下的标准现代 CSS，在构建期由内置 `esbuild` 直接编译输出 `css/index.css`。若站点自行在 `source/css/` 中编写了私有 `.styl` 文件，需在站点自行安装 `hexo-renderer-stylus` 或改用 `.css`。同时，代码块工具栏的 Mac 装饰节点类名由 `.macStyle` 统一改为 `.mac-style`，`GLOBAL_CONFIG.highlight` 精简为 `{ plugin, copy, language, height_limit, fullpage, mac_style }`，`GLOBAL_CONFIG_SITE.isHighlightShrink` 改为 `code_shrink`。
- **内置加密引擎替换 `hexo-blog-encrypt`**：主题已移除对第三方 `hexo-blog-encrypt` 插件及其样式/事件的兼容，内置基于 Web Crypto（PBKDF2-SHA256 + AES-256-GCM）的整篇与局部 `{% encrypt %}` 加密引擎。请从站点 `package.json` 卸载 `hexo-blog-encrypt`，将站点 `_config.yml` 中的旧 `encrypt` 配置迁至 `_config.dragonfly.yml` 的 `encrypt` 段（支持 `cache_ttl`、`lock_button`、`stable_salt`、`kdf_iterations`），文章 Front matter 中的 `password` 字段可直接沿用（旧 `autoSave` 改用 `cache_ttl`）。
- **内置零依赖输出压缩替代 `hexo-yam`**：主题新增 `minify` 配置（默认 `enable: false`），直接复用内置 `esbuild` 压缩 HTML 内联脚本/样式与站点自定义 CSS/JS/JSON，并自动跳过主题预构建产物与 `hexo server` 预览。站点可卸载 `hexo-yam` / `hexo-all-minifier` 并在 `_config.dragonfly.yml` 中开启 `minify.enable: true`。
- **Mermaid 升级至 v13 并默认启用构建期 SSR**：`charts.mermaid.render` 默认为 `server`，构建期直接输出浅色/深色双套内联 SVG（仍保留拖拽缩放与新标签页打开，浏览器零下载 `mermaid.min.js`），可按需切回 `client`。注意 Mermaid 13 已移除 `mermaidAPI` 且默认不再渲染节点中的任意原始 HTML 块级标签（如 `<table>`/`<div>`），若旧图表依赖原始 HTML 标签需改用标准 Mermaid 语法或 `<br>`/`<b>`/`<i>` 等行内标记。
- **已精简的旧项**：已移除 `window.btf` 兼容别名、`snackbar` 弹窗通知、`pwa` 图标与清单模板、`css_prefix`、依赖 `butterfly-extsrc` 的装饰动效、乐谱组件 `abcjs`（含 `{% score %}` 标签）以及外部搜索服务 `algolia_search` 与 `docsearch`；评论系统仅保留 `Artalk`、`Twikoo` 与 `Waline`。

## 迁移后的检查

1. 运行 `pnpm exec hexo clean` 和 `pnpm exec hexo generate`（兼容 `npx hexo ...`），确认构建成功。
2. 分别直达和切页打开文章，检查公式、目录、搜索、图片与评论。
3. 有加密文章时，检查解密后的图表和图片；有子路径时，检查脚本、图片和搜索索引地址。
4. 在浏览器网络面板确认内部 JS 来自当前构建，包含所引用的共享 chunk。
5. 核对主题目录与根配置的新名称，保留文章许可及上游、第三方来源说明。

其余公开配置键按使用场景重新分组并保持原义；外部包名、版权出处和用于识别旧配置的名称保留真实标识。
