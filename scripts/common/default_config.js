// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
// Dragonfly 默认配置，与 _config.yml 的 10 个分组顺序保持一致。
module.exports = {
  // 1. 站点标识与导航
  favicon: '/img/favicon.svg',
  avatar: {
    img: '/img/dragonfly.svg',
    effect: false
  },
  nav: {
    logo: null,
    display_title: true,
    display_post_title: true,
    fixed: false
  },
  menu: null,
  social: null,

  // 2. 主题配色与视觉基础
  display_mode: 'light',
  darkmode: {
    enable: true,
    button: true,
    autoChangeMode: false,
    start: null,
    end: null
  },
  theme_color: {
    enable: false,
    main: '#49b1f5',
    paginator: '#00c4b6',
    button_hover: '#ff7242',
    text_selection: '#00c4b6',
    link_color: '#99a9bf',
    meta_color: '#858585',
    hr_color: '#a4d8fa',
    code_foreground: '#f47466',
    code_background: 'rgba(27, 31, 35, .05)',
    toc_color: '#00c4b6',
    blockquote_padding_color: '#49b1f5',
    blockquote_background_color: '#49b1f5',
    scrollbar_color: '#49b1f5',
    meta_theme_color_light: '#ffffff',
    meta_theme_color_dark: '#0d0d0d'
  },
  background: null,
  font: {
    global_font_size: null,
    code_font_size: null,
    font_family: null,
    code_font_family: null
  },
  blog_title_font: {
    font_link: null,
    font_family: null
  },
  rounded_corners_ui: true,
  text_align_justify: false,
  mask: {
    header: true,
    footer: true
  },
  hr_icon: {
    enable: true,
    icon: null,
    icon_top: null
  },

  // 3. 页面结构：侧栏、页脚与工具栏
  aside: {
    enable: true,
    hide: false,
    button: true,
    mobile: true,
    position: 'right',
    display: {
      archive: true,
      tag: true,
      category: true
    },
    card_author: {
      enable: true,
      description: null,
      button: {
        enable: true,
        icon: 'fab fa-github',
        text: 'Follow Me',
        link: 'https://github.com/xxxxxx'
      }
    },
    card_announcement: {
      enable: true,
      content: 'This is my Blog'
    },
    card_recent_post: {
      enable: true,
      limit: 5,
      sort: 'date',
      sort_order: null
    },
    card_newest_comments: {
      enable: false,
      sort_order: null,
      limit: 6,
      storage: 10,
      avatar: true
    },
    card_categories: {
      enable: true,
      limit: 8,
      expand: 'none',
      sort_order: null
    },
    card_tags: {
      enable: true,
      limit: 40,
      color: false,
      custom_colors: null,
      orderby: 'random',
      order: 1,
      sort_order: null
    },
    card_archives: {
      enable: true,
      type: 'monthly',
      format: 'MMMM YYYY',
      order: -1,
      limit: 8,
      sort_order: null
    },
    card_post_series: {
      enable: true,
      series_title: false,
      orderBy: 'date',
      order: -1
    },
    card_webinfo: {
      enable: true,
      post_count: true,
      last_push_date: true,
      sort_order: null,
      runtime_date: null
    }
  },
  footer: {
    nav: null,
    owner: {
      enable: true,
      since: 2025
    },
    copyright: {
      enable: true,
      version: true
    },
    custom_text: null
  },
  rightside_bottom: null,
  rightside_scroll_percent: false,
  rightside_item_order: {
    enable: false,
    hide: null,
    show: null
  },
  rightside_config_animation: true,

  // 4. 封面、图片与灯箱
  disable_top_img: false,
  default_top_img: null,
  index_img: null,
  archive_img: null,
  tag_img: null,
  tag_per_img: null,
  category_img: null,
  category_per_img: null,
  footer_img: false,
  cover: {
    index_enable: true,
    aside_enable: true,
    archives_enable: true,
    default_cover: null
  },
  error_img: {
    flink: '/img/friend_404.gif',
    post_page: '/img/404.jpg'
  },
  error_404: {
    enable: false,
    subtitle: 'Page Not Found',
    background: '/img/error-page.png'
  },
  photofigcaption: false,
  lazyload: {
    enable: true,
    native: true,
    field: 'post',
    placeholder: null,
    blur: false
  },
  lightbox: null,
  lightbox_options: {},

  // 5. 首页与列表页
  index_site_info_top: null,
  index_top_img_height: null,
  index_layout: 3,
  index_post_content: {
    method: 3,
    length: 500
  },
  subtitle: {
    enable: false,
    effect: true,
    typed_option: null,
    source: false,
    sub: null
  },
  category_ui: null,
  tag_ui: null,

  // 6. 文章阅读与元数据
  post_meta: {
    page: {
      date_type: 'created',
      date_format: 'date',
      categories: true,
      tags: false,
      label: true
    },
    post: {
      position: 'left',
      date_type: 'both',
      date_format: 'date',
      categories: true,
      tags: true,
      label: true
    }
  },
  toc: {
    post: true,
    page: false,
    number: true,
    expand: false,
    style_simple: false,
    scroll_percent: true
  },
  readmode: true,
  anchor: {
    auto_update: false,
    click_to_scroll: false
  },
  wordcount: {
    enable: false,
    post_wordcount: true,
    min2read: true,
    total_wordcount: true
  },
  copy: {
    enable: true,
    copyright: {
      enable: false,
      limit_count: 150
    }
  },
  post_copyright: {
    enable: true,
    decode: false,
    author_href: null,
    license: 'CC BY-NC-SA 4.0',
    license_url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/'
  },
  post_edit: {
    enable: false,
    url: null
  },
  reward: {
    enable: false,
    text: null,
    QR_code: null
  },
  related_post: {
    enable: true,
    limit: 6,
    date_type: 'created'
  },
  post_pagination: 1,
  noticeOutdate: {
    enable: false,
    style: 'flat',
    limit_day: 365,
    position: 'top',
    message_prev: 'It has been',
    message_next: 'days since the last update, the content of the article may be outdated.'
  },
  ai_notice: {
    enable: false,
    style: 'flat',
    policy_url: '/policy/ai/',
    hide_tags: true,
    show_levels: ['A0', 'A1', 'A2', 'A3', 'A4'],
    meta: {
      enable: true,
      producer: null,
      propagator: null
    }
  },

  // 7. Markdown、公式与图表渲染
  markdown: {
    renderer: 'auto',
    html: true,
    xhtmlOut: true,
    breaks: false,
    linkify: true,
    typographer: true,
    quotes: '“”‘’',
    langPrefix: 'language-',
    maxNesting: 100,
    anchor: {
      enable: true,
      level: 1,
      uniqueSlugStartIndex: 2,
      tabIndex: false,
      permalink: false
    },
    tex: {
      enable: true,
      delimiters: 'all',
      mathFence: false,
      allowInlineWithSpace: false
    },
    plugins: {
      abbr: true,
      dl: true,
      footnote: true,
      ins: true,
      mark: true,
      sub: true,
      sup: true,
      spoiler: true,
      tasklist: {
        enable: true,
        disabled: true,
        label: true
      }
    }
  },
  code_blocks: {
    theme: 'light',
    macStyle: false,
    height_limit: false,
    word_wrap: false,
    copy: true,
    language: true,
    shrink: false,
    fullpage: false
  },
  math: {
    use: null,
    per_page: true,
    hide_scrollbar: false,
    mathjax: {
      render: 'server',
      mhchem: false,
      enableMenu: true,
      tags: 'none',
      loader: {},
      output: {},
      tex: {},
      chtml: {
        scale: 1.1
      },
      options: {
        lazyMargin: '200px'
      }
    },
    katex: {
      mhchem: false,
      options: {},
      copy_tex: false
    }
  },
  beautify: {
    enable: false,
    field: 'post',
    title_prefix_icon: null,
    title_prefix_icon_color: null
  },
  series: {
    enable: false,
    orderBy: 'title',
    order: 1,
    number: true
  },
  note: {
    style: 'flat',
    icons: true,
    border_radius: 3,
    light_bg_offset: 0
  },
  mermaid: {
    enable: false,
    code_write: false,
    theme: {
      light: 'default',
      dark: 'dark'
    },
    open_in_new_tab: true,
    zoom_pan: true,
    options: {}
  },
  echarts: {
    enable: true,
    height: 400,
    init_options: {
      renderer: 'canvas'
    },
    theme: {
      light: null,
      dark: 'dark'
    },
    option: {
      animation: false
    }
  },
  chartjs: {
    enable: false,
    options: {},
    fontColor: {
      light: 'rgba(0, 0, 0, 0.8)',
      dark: 'rgba(255, 255, 255, 0.8)'
    },
    borderColor: {
      light: 'rgba(0, 0, 0, 0.1)',
      dark: 'rgba(255, 255, 255, 0.2)'
    },
    scale_ticks_backdropColor: {
      light: 'transparent',
      dark: 'transparent'
    }
  },
  abcjs: {
    enable: false,
    per_page: true
  },

  // 8. 搜索、评论与访问统计
  search: {
    use: null,
    placeholder: null,
    algolia_search: {
      hitsPerPage: 6
    },
    local_search: {
      preload: false,
      top_n_per_article: 1,
      pagination: {
        enable: false,
        hitsPerPage: 8
      },
      CDN: null
    },
    docsearch: {
      appId: null,
      apiKey: null,
      indices: null,
      option: null
    }
  },
  comments: {
    use: null,
    text: true,
    lazyload: false,
    count: false,
    card_post_count: false
  },
  artalk: {
    server: null,
    site: null,
    visitor: false,
    vote: false,
    option: null
  },
  twikoo: {
    envId: null,
    region: null,
    visitor: false,
    option: null
  },
  waline: {
    serverURL: null,
    bg: null,
    pageview: false,
    option: null
  },
  visitor_counter: {
    site_uv: true,
    site_pv: true,
    page_pv: true,
    api_url: 'https://events.vercount.one/api/v2/log',
    timeout: 5000,
    element_id: {
      site_uv: null,
      site_pv: null,
      page_pv: null
    },
    element_class: {
      site_uv: null,
      site_pv: null,
      page_pv: null
    }
  },

  // 9. SEO、PWA 与站长集成
  site_verification: null,
  Open_Graph_meta: {
    enable: true,
    option: null
  },
  structured_data: {
    enable: false,
    alternate_name: null
  },
  pwa: {
    enable: false,
    manifest: null,
    theme_color: null,
    apple_touch_icon: null,
    favicon_32_32: null,
    favicon_16_16: null,
    mask_icon: null
  },

  // 10. 导航性能、资源托管与交互动效
  navigation: {
    enable: false,
    cache: true,
    preload: false,
    timeout: 10000,
    exclude: null
  },
  CDN: {
    internal_provider: 'local',
    third_party_provider: 'npmmirror',
    version: false,
    development: false,
    custom_format: null,
    internal_custom_format: null,
    option: null
  },
  css_prefix: true,
  enter_transitions: true,
  preloader: {
    enable: false,
    source: 1,
    pace_css_url: null
  },
  activate_power_mode: {
    enable: false,
    colorful: true,
    shake: true,
    mobile: false
  },
  canvas_ribbon: {
    enable: false,
    size: 150,
    alpha: 0.6,
    zIndex: -1,
    click_to_change: false,
    mobile: false
  },
  canvas_fluttering_ribbon: {
    enable: false,
    mobile: false
  },
  canvas_nest: {
    enable: false,
    color: '0,0,255',
    opacity: 0.7,
    zIndex: -1,
    count: 99,
    mobile: false
  },
  fireworks: {
    enable: false,
    zIndex: 9999,
    mobile: false
  },
  click_heart: {
    enable: false,
    mobile: false
  },
  clickShowText: {
    enable: false,
    text: null,
    fontSize: '15px',
    random: false,
    mobile: false
  },
  inject: {
    head: null,
    bottom: null
  }
}
