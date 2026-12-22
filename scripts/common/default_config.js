// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
// Dragonfly 默认配置，与 _config.yml 的 7 个分组顺序保持一致。
module.exports = {
  // 1. 站点与导航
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
  error_404: {
    enable: false,
    subtitle: 'Page Not Found',
    background: '/img/error-page.png'
  },
  i18n: {
    enable: false,
    default_lang: null,
    prefix_default_locale: false,
    missing_translation: 'home',
    switcher: true,
    locales: {}
  },

  // 2. 外观与布局
  darkmode: {
    default: 'light',
    enable: true,
    button: true,
    auto_change: false,
    start: null,
    end: null,
    transition: 'fade'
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
  font: {
    global_font_size: null,
    code_font_size: null,
    font_family: null,
    code_font_family: null,
    title_link: null,
    title_family: null
  },
  icons: {
    mode: 'svg'
  },
  appearance: {
    background: null,
    rounded_corners: true,
    text_align_justify: false,
    enter_transitions: true,
    preloader: false,
    mask: {
      header: true,
      footer: true
    },
    hr_icon: {
      enable: true,
      icon: null,
      offset_top: null
    }
  },
  layout: {
    max_width: null
  },

  // 3. 页面框架与封面
  banner: {
    enable: true,
    default: null,
    index: null,
    archive: null,
    tag: null,
    tag_per: null,
    category: null,
    category_per: null
  },
  cover: {
    index_enable: true,
    aside_enable: true,
    archives_enable: true,
    default_cover: null
  },
  home: {
    site_info_top: null,
    top_img_height: null,
    layout: 3,
    excerpt: {
      method: 3,
      length: 500
    },
    subtitle: {
      enable: false,
      effect: true,
      option: null,
      source: false,
      sub: null
    },
    category_ui: null,
    tag_ui: null,
    tags_page: {
      style: 'pill',
      order_by: 'length',
      order: -1,
      show_count: true
    }
  },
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
      order_by: 'name',
      order: 1,
      sort_order: null
    },
    card_tags: {
      enable: true,
      limit: 40,
      color: false,
      custom_colors: null,
      order_by: 'random',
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
      order_by: 'date',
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
    bg: false,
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
  rightside: {
    bottom: null,
    scroll_percent: false,
    config_animation: true,
    item_order: {
      enable: false,
      hide: null,
      show: null
    }
  },

  // 4. 文章阅读与互动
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
  post: {
    readmode: true,
    pagination: 1,
    pagination_scope: 'all',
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
    copyright: {
      enable: true,
      decode: false,
      author_href: null,
      license: 'CC BY-NC-SA 4.0',
      license_url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/'
    },
    edit: {
      enable: false,
      url: null
    },
    reward: {
      enable: false,
      text: null,
      qr_code: null
    },
    related: {
      enable: true,
      algorithm: 'hybrid',
      limit: 6,
      date_type: 'created'
    }
  },
  notice: {
    outdate: {
      enable: false,
      style: 'flat',
      limit_day: 365,
      position: 'top'
    },
    ai: {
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
    }
  },
  series: {
    enable: false,
    order_by: 'title',
    order: 1,
    number: true
  },
  encrypt: {
    enable: true,
    abstract: null,
    message: null,
    wrong_pass_message: null,
    cache_ttl: 0,
    lock_button: true,
    stable_salt: false,
    kdf_iterations: 600000,
    noindex: true,
    unlisted: false
  },

  // 5. 内容渲染、图表与媒体
  markdown: {
    renderer: 'auto',
    html: true,
    xhtml_out: true,
    breaks: false,
    linkify: true,
    typographer: true,
    quotes: '“”‘’',
    lang_prefix: 'language-',
    max_nesting: 100,
    anchor: {
      enable: true,
      level: 1,
      unique_slug_start_index: 2,
      tab_index: false,
      permalink: false
    },
    tex: {
      enable: true,
      delimiters: 'all',
      math_fence: false,
      allow_inline_with_space: false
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
    mac_style: false,
    height_limit: false,
    word_wrap: false,
    copy: true,
    language: true,
    shrink: false,
    fullpage: false,
    highlight: {
      theme: 'light'
    },
    shiki: {
      themes: {
        light: 'material-theme-lighter',
        dark: 'material-theme-darker'
      },
      background: {
        light: null,
        dark: null
      },
      line_number: true,
      line_threshold: 0,
      tab_replace: '',
      exclude_languages: []
    }
  },
  math: {
    use: null,
    per_page: true,
    hide_scrollbar: false,
    mathjax: {
      render: 'server',
      mhchem: false,
      enable_menu: true,
      lazy_margin: '200px',
      tags: 'none',
      loader: {},
      output: {},
      tex: {},
      chtml: {
        scale: 1.1
      },
      options: {}
    },
    katex: {
      mhchem: false,
      options: {},
      copy_tex: false
    }
  },
  article_style: {
    beautify: {
      enable: false,
      field: 'post',
      title_prefix_icon: null,
      title_prefix_icon_color: null
    },
    link: {
      enable: false,
      external_icon: true
    },
    note: {
      style: 'flat',
      icons: true,
      border_radius: 3,
      light_bg_offset: 0
    }
  },
  charts: {
    mermaid: {
      enable: false,
      render: 'server',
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
        dark: 'dragonfly-dark'
      },
      legend_position: 'bottom',
      option: {
        animation: false
      }
    },
    chartjs: {
      enable: false,
      options: {},
      font_color: {
        light: 'rgba(0, 0, 0, 0.8)',
        dark: 'rgba(255, 255, 255, 0.8)'
      },
      border_color: {
        light: 'rgba(0, 0, 0, 0.1)',
        dark: 'rgba(255, 255, 255, 0.1)'
      },
      scale_ticks_backdrop_color: {
        light: 'transparent',
        dark: 'transparent'
      }
    }
  },
  media: {
    figcaption: false,
    lazyload: {
      enable: true,
      field: 'post'
    },
    lightbox: {
      use: null,
      options: {}
    },
    error_img: {
      flink: '/img/friend_404.gif',
      post_page: '/img/404.jpg'
    }
  },

  // 6. 搜索、评论与访问统计
  search: {
    use: null,
    placeholder: null,
    minisearch: {
      path: 'search.json',
      field: 'post',
      preload: false,
      top_n_per_article: 1,
      sub_results: 3,
      fuzzy_distance: 1,
      pagination: {
        enable: false,
        hits_per_page: 8
      },
      cdn: null
    },
    fuse: {
      path: 'search.json',
      field: 'post',
      preload: false,
      top_n_per_article: 1,
      sub_results: 3,
      threshold: 0.35,
      min_match_char_length: 1,
      use_extended_search: true,
      pagination: {
        enable: false,
        hits_per_page: 8
      },
      cdn: null
    },
    pagefind: {
      bundle_path: 'pagefind',
      field: 'post',
      sub_results: 3,
      preload: false,
      pagination: {
        enable: false,
        hits_per_page: 8
      }
    }
  },
  comments: {
    use: null,
    text: true,
    lazyload: true,
    count: false,
    card_post_count: false,
    artalk: {
      server: null,
      site: null,
      visitor: false,
      vote: false,
      option: null
    },
    twikoo: {
      env_id: null,
      region: null,
      visitor: false,
      option: null
    },
    waline: {
      server_url: null,
      bg: null,
      pageview: false,
      option: null
    }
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

  // 7. SEO、导航与资源托管
  seo: {
    site_verification: null,
    open_graph: {
      enable: true,
      option: null
    },
    structured_data: {
      enable: false,
      alternate_name: null
    },
    nofollow: {
      enable: false,
      field: 'site',
      exclude: null
    }
  },
  navigation: {
    enable: false,
    cache: true,
    preload: false,
    timeout: 10000,
    exclude: null
  },
  minify: {
    enable: false,
    skip_server: true,
    html: true,
    css: true,
    js: true,
    json: true,
    exclude: [
      '*.min.css',
      '*.min.js',
      '**/pagefind/**',
      'search.json'
    ]
  },
  cdn: {
    internal_provider: 'local',
    third_party_provider: 'npmmirror',
    version: false,
    development: false,
    custom_format: null,
    internal_custom_format: null,
    option: null
  },
  inject: {
    head: null,
    bottom: null
  }
}
