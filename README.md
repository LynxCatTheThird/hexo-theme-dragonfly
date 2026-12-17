<!-- SPDX-License-Identifier: Apache-2.0；Dragonfly 项目修改，来源与署名见 NOTICE。 -->
<p align="center"><img src="source/img/dragonfly.svg" width="128" height="128" alt="Dragonfly 蜻蜓标志"></p>

# Dragonfly

基于 Hexo 的静态博客主题，提供卡片布局、深色模式、搜索、数学公式与图表，并通过按需加载和页面生命周期管理控制浏览器资源。

[![版本](https://img.shields.io/github/package-json/v/LynxCatTheThird/hexo-theme-dragonfly/dev)](package.json)
[![测试](https://github.com/LynxCatTheThird/hexo-theme-dragonfly/actions/workflows/test.yml/badge.svg?branch=dev)](https://github.com/LynxCatTheThird/hexo-theme-dragonfly/actions/workflows/test.yml)
[![许可证](https://img.shields.io/github/license/LynxCatTheThird/hexo-theme-dragonfly)](LICENSE)
[![星标](https://img.shields.io/github/stars/LynxCatTheThird/hexo-theme-dragonfly?style=social)](https://github.com/LynxCatTheThird/hexo-theme-dragonfly)

[配置指南](docs/configuration.md) · [文章写作](docs/writing.md) · [常见问题](docs/faq.md) · [开发与分发](docs/development.md) · [迁移说明](docs/migration.md) · [鸣谢](docs/acknowledgments.md) · [报告问题](https://github.com/LynxCatTheThird/hexo-theme-dragonfly/issues)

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

## 鸣谢与许可证

Dragonfly 受益于 Butterfly、Melody、NexT 等上游基础以及众多开源项目与设计实践，完整名单见[鸣谢](docs/acknowledgments.md)。

主题采用 [Apache License 2.0](LICENSE)，原始来源、保留署名和第三方许可见 [NOTICE](NOTICE) 与 [LICENSES](LICENSES)。站点文章的版权设置独立于主题代码许可。

## 星标历史

[![Dragonfly 星标历史](https://api.star-history.com/svg?repos=LynxCatTheThird/hexo-theme-dragonfly&type=Date)](https://star-history.com/#LynxCatTheThird/hexo-theme-dragonfly&Date)
