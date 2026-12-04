/**
 * dsh-composer-drawer — 输入框插件收纳栏（客户端半边）
 * ============================================================================
 * 要解决的两件事
 *   1) 卡片盖着一层不透明底，把壁纸插件挡死 → 卡片改为完全透明。
 *   2) 第三方插件一多，工具行被挤到换行、芯片被卡片边缘裁半截 →
 *      插件区收起来，只留一个展开按钮；展开后在卡片底部铺成一条**横向滚动条**。
 *
 * 设计红线（这一版就是按这些红线写的）
 *   · 不新建任何悬浮面板 / 弹窗 / 克隆条目。展开的是**对话栏原本那个插件槽**
 *     （data-slot="conversation.input.left"），只是把它挪到工具行正下方、
 *     改成"横着排一行 + 横向滚动"。
 *   · 因此条目就是插件自己的按钮本身：点击走原生事件，不存在"转发不生效"。
 *   · 收纳态把整个槽裁掉（0 尺寸 + overflow:hidden），插件全部隐藏。
 *   · 模型区（.trailing / model 槽）一个字节都不动；模型芯片与发送按钮的层级
 *     压在插件条之上，插件滚过去也只会被它盖住，不会出现文字压字。
 *   · 全透明：插件条与卡片都不加底色、边框、阴影，壁纸照样透出来。
 *
 * ── 官方 DOM 契约（dsh-client-ui-conversation / InputBar，真机实测）──────────
 *   <div data-composer-card>
 *     <div class=row>
 *       <div class=tools>                              ← flex，原插件参与排布
 *         <button class=add>附件 +</button>
 *         <div class=modes> 权限 / plan </div>
 *         <div data-slot="conversation.input.left">    ← 插件槽（宿主 display:contents）
 *       </div>
 *       <div class=trailing> 模型 / 发送               ← 绝不触碰
 *     </div>
 *   </div>
 *
 * 做法：给槽加 data-cpd-slot，改成 position:absolute 的 flex 横排；
 *   收纳态 width/height 0 + overflow:hidden（保留子元素真实尺寸，
 *   插件自己的弹层测量不会拿到 0×0）；
 *   展开态落在工具行正下方（top:100% + gap），左右与工具行内容盒对齐，
 *   高度 --cpd-strip-h，宽度 --cpd-w，超出即横向滚动；
 *   卡片同时补 padding-bottom，让插件条待在卡片里而不是飘在卡片外。
 *
 * 纪律：fail-open（认不出槽就什么都不做）、幂等（flag + 重入锁）、
 *      只动自己造的按钮和自己加的属性。
 * 配置：window.__dshComposerDrawerOptions 或 localStorage['dsh-composer-drawer:options']
 * ============================================================================
 */
window.__ModuleLoader__.load({
  id: 'dsh-composer-drawer',
  factory: function (require) {
    var module = { exports: {} }
    var exports = module.exports
    exports.inject = []
    exports.apply = function () {}

    if (typeof document === 'undefined' || typeof window === 'undefined') return module.exports
    if (window.__dshComposerDrawer) return module.exports

    var STORE_KEY = 'dsh-composer-drawer:options'
    var SLOT_SEL = '[data-slot="conversation.input.left"]'

    var A_CARD = 'data-composer-card'
    var A_ROW = 'data-cpd-row'
    var A_SLOT = 'data-cpd-slot'
    var A_BTN = 'data-cpd-btn'
    var A_OPEN = 'data-cpd-open'
    var A_TRAIL = 'data-cpd-trail'
    var SID = 'dsh-composer-drawer-style'

    var DEFAULTS = {
      /* 插件条与工具行之间的缝隙（px）。 */
      gap: 8,
      /* 条目之间的间距。 */
      itemGap: 6,
      /* 展开后插件条的高度（单行芯片）。 */
      stripHeight: 38,
      /* 展开按钮的悬停提示 / 无障碍名。 */
      triggerTitle: '插件',
      /* 卡片外观：
         'auto'（默认）= 先看壁纸插件给的令牌：已经有半透明玻璃色就直接用它的
                         （改了壁纸插件的透明度，对话栏跟着变）；没有壁纸插件就退回 'glass'。
         'native'     = 完全不碰卡片，原样交给宿主 + 壁纸插件。
         'glass'      = 自己画一层毛玻璃（不装壁纸插件时也有雾透观感）。
         'transparent'= 完全透明，只剩文字浮在壁纸上。 */
      cardStyle: 'auto',
      /* 毛玻璃底色的不透明度 0..1。越小越透。 */
      cardOpacity: 0.48,
      /* 毛玻璃模糊半径（px）。0 = 只留半透明底，不模糊。 */
      cardBlur: 26,
      /* 旧键：true 等价 cardStyle:'transparent'，仅为兼容保留。 */
      transparentCard: false,
      /* 只在 glass 下生效：往底色里再叠一点主题色，用来压暗或提亮。 */
      cardTint: 0,
      /* 右端渐隐，滚到边界不硬切。 */
      fade: true,
      /* 按住插件条左右拖拽来滚动（触屏 / 触控板 / 鼠标都能用）。 */
      dragScroll: true,
      /* 开合快捷键：'Alt+P' 这种写法；false 关闭。 */
      hotkey: 'Alt+P'
    }

    function readStored() {
      try {
        var raw = window.localStorage && window.localStorage.getItem(STORE_KEY)
        var obj = raw ? JSON.parse(raw) : null
        return obj && typeof obj === 'object' ? obj : {}
      } catch (e) { return {} }
    }

    function merge() {
      var out = {}
      for (var i = 0; i < arguments.length; i++) {
        var src = arguments[i]
        if (!src || typeof src !== 'object') continue
        for (var k in src) {
          if (Object.prototype.hasOwnProperty.call(src, k) && src[k] !== undefined) out[k] = src[k]
        }
      }
      return out
    }

    var CFG = merge(DEFAULTS, readStored(), window.__dshComposerDrawerOptions || {})

    /* 主题：色卡声明在 documentElement 的 color-scheme 上。只用来挑描边/文字色，
       竖列本身不加底色。 */
    function isDark() {
      try {
        var cs = (getComputedStyle(document.documentElement).colorScheme || '').toLowerCase()
        if (cs.indexOf('dark') >= 0) return true
        if (cs.indexOf('light') >= 0) return false
      } catch (e) {}
      try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) } catch (e) {}
      return true
    }

    var btn = null
    var row = null
    var slotEl = null
    var count = 0
    var MARKING = false
    var STYLE_TEXT = null
    var THEME = null

    /* ════════════════════════════ 样式 ════════════════════════════ */

    function gapPx() {
      var g = Number(CFG.gap)
      return isFinite(g) && g >= 0 ? g : 8
    }

    /* ── 壁纸令牌探测 ──────────────────────────────────────────────
       壁纸引擎把 `--dsw-specific-input-major` 改写成半透明玻璃色（深色主题下
       还要过一遍可读性下限），宿主正是拿这个令牌画输入卡的底。所以只要该令牌
       已经是半透明，卡片就**一个字节都不用改** —— 用户拉壁纸设置里的透明度滑杆，
       对话栏跟着透，天然同步；反过来自己画一层底色就会把这条联动切断。
       令牌没定义或是不透明色（没装壁纸插件、玻璃关着）才自己补一层玻璃。 */
    var TOKEN_ALPHA = null
    function parseAlpha(c) {
      if (!c) return 1
      var s = String(c).trim()
      if (s === 'transparent') return 0
      var i = s.lastIndexOf('/')
      if (s.indexOf('color(') === 0 && i > 0) {
        var a = parseFloat(s.slice(i + 1))
        return isFinite(a) ? a : 1
      }
      var m = /rgba?\(([^)]+)\)/.exec(s)
      if (!m) return 1
      var parts = m[1].split(',')
      if (parts.length < 4) return 1
      var n = parseFloat(parts[3])
      return isFinite(n) ? n : 1
    }
    /* 令牌随时会被壁纸插件改写（拉滑杆、切主题、开关玻璃），缓存加个短 TTL：
       一秒最多量一次，既不逐帧读样式，又能跟上用户的手。 */
    var TOKEN_AT = 0
    var PROBE = null
    /* 探针元素只建一次并一直挂着：以前每量一次都 appendChild + removeChild，
       一秒两次往 body 里塞删节点，MutationObserver 跟着白跑一遍 mark。 */
    function probeEl() {
      if (PROBE && PROBE.parentNode) return PROBE
      try {
        PROBE = document.createElement('div')
        PROBE.setAttribute('aria-hidden', 'true')
        PROBE.style.cssText = 'position:absolute!important;left:-9999px;top:-9999px;width:1px;' +
          'height:1px;pointer-events:none;opacity:0;' +
          'background:var(--dsw-specific-input-major,rgba(0,0,0,1))'
        document.body.appendChild(PROBE)
      } catch (e) { PROBE = null }
      return PROBE
    }
    function tokenAlpha() {
      var now = Date.now()
      if (TOKEN_ALPHA !== null && now - TOKEN_AT < 800) return TOKEN_ALPHA
      TOKEN_AT = now
      try {
        var d = probeEl()
        var bg = ''
        if (d) { try { bg = getComputedStyle(d).backgroundColor } catch (e) {} }
        TOKEN_ALPHA = parseAlpha(bg)
      } catch (e) { TOKEN_ALPHA = 1 }
      return TOKEN_ALPHA
    }
    function resolveMode() {
      if (CFG.transparentCard) return 'transparent'
      var s = CFG.cardStyle || 'auto'
      if (s === 'auto') return tokenAlpha() < 0.9 ? 'native' : 'glass'
      return s
    }

    function css() {
      var out = []

      /* ── 卡片外观 ────────────────────────────────────────────────
         宿主把真正那层底画在 [data-composer-card]::before 上（inset:0 /
         z-index:-1 / 圆角 28px）。所以：
           · glass        → 把 ::before 关掉，玻璃由卡片自己画（自带圆角与模糊），
                            这样壁纸能透上来，字也压得住，跟原生观感一致；
           · transparent  → 卡片与 ::before 一起清空，只剩文字浮在壁纸上。
         两种模式都保留 position:relative —— 插件槽是卡片的绝对定位后代。 */
      var mode = resolveMode()
      var dark = isDark()
      var baseCol = dark ? '#10141c' : '#ffffff'
      var tint = Math.max(0, Math.min(1, Number(CFG.cardTint) || 0))
      if (tint > 0) baseCol = 'color-mix(in srgb,' + baseCol + ' ' + Math.round((1 - tint) * 100) + '%,var(--dsw-specific-input-major,#2a3040))'

      if (mode === 'native') {
        /* 交给宿主 + 壁纸插件：卡片、::before、::after 一条规则都不写。 */
      } else if (mode === 'transparent') {
        out.push('[' + A_CARD + ']{background:transparent!important;',
          '-webkit-backdrop-filter:none!important;backdrop-filter:none!important;',
          'box-shadow:none!important}',
          '[' + A_CARD + ']::before,[' + A_CARD + ']::after{',
          'background:transparent!important;background-image:none!important;',
          '-webkit-backdrop-filter:none!important;backdrop-filter:none!important;',
          'box-shadow:none!important;border:0!important}')
      } else {
        var op = Math.max(0, Math.min(1, Number(CFG.cardOpacity)))
        if (!isFinite(op)) op = 0.62
        var blurPx = Number(CFG.cardBlur)
        if (!isFinite(blurPx) || blurPx < 0) blurPx = 26
        var glassBg = 'color-mix(in srgb,' + baseCol + ' ' + Math.round(op * 100) + '%,transparent)'
        var hair = dark ? 'rgba(255,255,255,.10)' : 'rgba(15,17,21,.07)'
        var glow = dark ? '0 18px 44px rgba(0,0,0,.34)' : '0 18px 44px rgba(15,17,21,.10)'
        /* 圆角一个字都不写：宿主自己给了 28px，而"继承父级圆角"这种写法会从
           父节点（实测 radius:0）取值，把整块卡片变成直角方框。 */
        out.push('[' + A_CARD + ']{background:' + glassBg + '!important;',
          '-webkit-backdrop-filter:blur(' + blurPx + 'px) saturate(180%)!important;',
          'backdrop-filter:blur(' + blurPx + 'px) saturate(180%)!important;',
          'box-shadow:' + glow + ',inset 0 0 0 1px ' + hair + '!important}',
          /* 关掉宿主自带的那层不透明底，否则玻璃底下面还是实心板。 */
          '[' + A_CARD + ']::before,[' + A_CARD + ']::after{',
          'background:transparent!important;background-image:none!important;',
          '-webkit-backdrop-filter:none!important;backdrop-filter:none!important;',
          'box-shadow:none!important;border:0!important}')
      }
      /* 卡片自己也长高：展开时给底部让出横条的高度，横条落在卡片里，
         不是飘在卡片外的另一个框。 */
      /* 卡片的让位高度**不做过渡**：它挂在带 backdrop-filter 的元素上，逐帧改
         高度会让整块玻璃每帧重新模糊（就是"一卡一卡"的来源）。高度一帧到位，
         开合的观感交给插件条自己的 opacity/transform 过渡（合成层，零重排）。 */
      /* 留位**不用 :has()**：宿主卡片子树每敲一个字就在变，:has 会对每次变动
         重算选择器（Chromium 上是真实开销），展开后整块输入区就开始发涩。
         改成展开时由 JS 给 .row 写一行 padding-bottom，关闭时清掉 —— 零选择器开销。 */
      out.push('[' + A_CARD + ']{position:relative}')

      /* 展开按钮：与宿主芯片同尺寸同语言，纯令牌取色。 */
      out.push('[' + A_BTN + ']{appearance:none;-webkit-appearance:none;box-sizing:border-box;',
        'display:inline-flex;align-items:center;justify-content:center;flex:none;',
        'width:28px;height:28px;padding:0;margin:0;border:0;border-radius:8px;',
        'background:transparent;color:var(--dsw-alias-label-primary,inherit);cursor:pointer;',
        'transition:background .12s ease}',
        '[' + A_BTN + ']:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.18))}',
        '[' + A_BTN + ']:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4d93f8);outline-offset:2px}',
        '[' + A_BTN + '][aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.24))}',
        '[' + A_BTN + '] svg{width:15px;height:15px;display:block;flex:none}')

      /* ── 插件槽：全程是同一个元素，只切换"收纳 / 展开"两套排布 ──
         收纳态：绝对定位 + 0 尺寸 + overflow:hidden。
           不用 display:none，是为了让插件按钮保留真实尺寸 —— 有些插件在挂载时
           量自己的 rect 来定位弹层，量到 0×0 会整块错位。 */
      out.push('[' + A_ROW + ']{position:relative}',
        '[' + A_SLOT + ']{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;',
        'align-items:center;gap:' + (Number(CFG.itemGap) || 0) + 'px;box-sizing:border-box;',
        'position:absolute!important;left:0;bottom:0;width:0;height:0;',
        'margin:0!important;padding:0!important;border:0!important;background:transparent!important;',
        'overflow:hidden;opacity:0;visibility:hidden;pointer-events:none;z-index:6;',
        /* 收起态也带过渡：关闭时先淡出再撤 visibility（0s 的延迟），不做硬切。 */
        'transform:translateY(-4px);',
        'transition:opacity .16s cubic-bezier(.22,.61,.36,1),',
        'transform .16s cubic-bezier(.22,.61,.36,1),visibility 0s linear .16s}',
        '[' + A_SLOT + ']>*{margin:0!important;flex:0 0 auto!important}')

      /* 展开态：贴到 .row 右缘外侧，竖排 + 内部滚动。 */
      /* 展开态：贴着工具行铺开的一条，**完全透明**（不铺任何底色/描边/投影），
         横向滚动。层级低于右侧原生控件组，滚到模型那片时被它自然盖住。 */
      /* 定位用 bottom:0 锚在 .row 的 padding 盒内沿 —— 展开时 .row 的
         padding-bottom 正好让出 (stripHeight + gap)，横条落进这块留白里，
         卡片底边就是横条底边，不会伸到卡片外面去。 */
      out.push('[' + A_ROW + '][' + A_OPEN + '="1"] [' + A_SLOT + ']{',
        'position:absolute!important;top:auto;bottom:0;',
        'left:var(--cpd-pl,0px);right:auto;',
        'width:var(--cpd-w,100%)!important;height:var(--cpd-strip-h,38px)!important;max-height:none;',
        'padding:0!important;',
        'overflow-x:auto!important;overflow-y:hidden!important;',
        'border:0!important;border-radius:0;background:transparent!important;',
        'box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;',
        'opacity:1;visibility:visible;pointer-events:auto;z-index:4;',
        /* 只动 opacity / transform（合成层，不触发布局），并提前声明 will-change，
           开合这段不会去改卡片高度、也不会重算 flex，所以不再一顿一顿。 */
        'transform:translateY(0);will-change:opacity,transform;',
        'transition:opacity .18s cubic-bezier(.22,.61,.36,1),',
        'transform .18s cubic-bezier(.22,.61,.36,1),visibility 0s}',
        'scrollbar-width:none;overscroll-behavior-x:contain;scroll-behavior:auto}',
        '[' + A_ROW + '][' + A_OPEN + '="1"] [' + A_SLOT + ']::-webkit-scrollbar{display:none;width:0;height:0}')

      /* 右端渐隐：滚到尽头时条目淡出，不做硬切。 */
      if (CFG.fade) {
        out.push('[' + A_ROW + '][' + A_OPEN + '="1"] [' + A_SLOT + ']{',
          '-webkit-mask-image:linear-gradient(to right,#000 0,#000 calc(100% - 24px),transparent 100%);',
          'mask-image:linear-gradient(to right,#000 0,#000 calc(100% - 24px),transparent 100%)}')
      }

      /* 右侧原生组里的**控件本体**（模型芯片 / 发送）抬到插件条之上：
         插件横向滚到它们底下会被自然盖住，不出现文字压字。
         只抬子节点、不抬外层容器 —— 抬容器会让它整块矩形吃掉指针事件，
         中间的空隙也点不到插件了。 */
      out.push('[' + A_TRAIL + ']>*{position:relative;z-index:5}')

      /* 尊重系统"减少动态效果"：过渡一律关掉，只留最终状态。 */
      out.push('@media (prefers-reduced-motion:reduce){',
        '[' + A_SLOT + ']{transition:none!important}',
        '[' + A_BTN + ']{transition:none!important}}')

      return out.join('')
    }

    /* 主题翻转后要重建样式（描边/文字色跟着变）。
       样式文本被缓存了 —— 每帧重写会触发 MutationObserver 递归。 */
    function syncTheme() {
      var dark = isDark()
      if (THEME === null) { THEME = dark; return }
      if (THEME === dark) return
      THEME = dark
      STYLE_TEXT = null
      var old = document.getElementById(SID)
      if (old && old.parentNode) old.parentNode.removeChild(old)
    }

    /* 壁纸插件把透明度滑杆一拉，`--dsw-specific-input-major` 就换了个值 ——
       这时候 auto 档的判定结果会从 glass 翻成 native（或反过来），样式表必须重建。
       只比令牌 alpha 的档位，不逐帧读令牌。 */
    var MODE_APPLIED = null
    function syncMode() {
      var want = resolveMode()
      if (MODE_APPLIED === null) { MODE_APPLIED = want; return }
      if (MODE_APPLIED === want) return
      MODE_APPLIED = want
      STYLE_TEXT = null
      var old = document.getElementById(SID)
      if (old && old.parentNode) old.parentNode.removeChild(old)
    }

    function ensureStyle() {
      syncTheme()
      syncMode()
      if (STYLE_TEXT == null) STYLE_TEXT = css()
      var el = document.getElementById(SID)
      if (el) return el
      el = document.createElement('style')
      el.id = SID
      el.textContent = STYLE_TEXT
      document.head.appendChild(el)
      return el
    }

    /* ════════════════════════════ 锚点 ════════════════════════════ */

    function findAnchors() {
      var s = document.querySelector('[' + A_CARD + '] ' + SLOT_SEL)
      if (!s || !s.parentElement) return null
      var tools = s.parentElement
      var r = tools.parentElement
      if (!r) return null
      return { slot: s, tools: tools, row: r }
    }

    function makeIcon() {
      var ns = 'http://www.w3.org/2000/svg'
      var s = document.createElementNS(ns, 'svg')
      s.setAttribute('viewBox', '0 0 24 24')
      s.setAttribute('fill', 'currentColor')
      s.setAttribute('aria-hidden', 'true')
      var spots = [[4, 4], [12, 4], [20, 4], [4, 12], [12, 12], [20, 12], [4, 20], [12, 20]]
      for (var i = 0; i < spots.length; i++) {
        var c = document.createElementNS(ns, 'circle')
        c.setAttribute('cx', String(spots[i][0]))
        c.setAttribute('cy', String(spots[i][1]))
        c.setAttribute('r', '1.9')
        s.appendChild(c)
      }
      return s
    }

    function ensureTrigger() {
      if (btn) return btn
      btn = document.createElement('button')
      btn.type = 'button'
      btn.setAttribute(A_BTN, '')
      btn.setAttribute('aria-expanded', 'false')
      var hint = CFG.hotkey ? ' (' + CFG.hotkey + ')' : ''
      btn.setAttribute('title', CFG.triggerTitle + hint)
      btn.setAttribute('aria-label', CFG.triggerTitle + hint)
      btn.appendChild(makeIcon())
      btn.addEventListener('click', function (e) {
        e.preventDefault()
        e.stopPropagation()
        setOpen(!(row && row.getAttribute(A_OPEN) === '1'))
      })
      return btn
    }

    /* ════════════════════════════ 开合 ════════════════════════════ */

    /* 横条几何：铺在工具行正下方，左右与工具行的内容盒对齐（不吃 padding），
       宽度取内容的整宽，超出就横向滚动。窗口变化时只用重算变量，不碰 DOM。 */
    function place() {
      if (!row || !slotEl) return
      var gapN = Number(CFG.gap)
      var gap = isFinite(gapN) ? Math.max(0, gapN) : 8
      var rect = row.getBoundingClientRect()
      var cs = null
      try { cs = getComputedStyle(row) } catch (e) {}
      var pl = cs ? parseFloat(cs.paddingLeft) || 0 : 0
      var pr = cs ? parseFloat(cs.paddingRight) || 0 : 0
      row.style.setProperty('--cpd-gap', gap + 'px')
      row.style.setProperty('--cpd-strip-h', (Number(CFG.stripHeight) || 38) + 'px')
      row.style.setProperty('--cpd-pl', pl + 'px')
      row.style.setProperty('--cpd-w', Math.max(0, Math.round(rect.width) - pl - pr) + 'px')
      applyReserve()
    }

    /* 给插件条让出的底部留白，只有展开态才该有。集中在一处写，
       避免"改配置 / 插件清零 / 换工具行"各写一遍还漏一处。 */
    function applyReserve() {
      if (!row) return
      if (row.getAttribute(A_OPEN) !== '1' || count === 0) {
        try { row.style.removeProperty('padding-bottom') } catch (e) {}
        return
      }
      try {
        row.style.setProperty('padding-bottom',
          ((Number(CFG.stripHeight) || 38) + gapPx()) + 'px', 'important')
      } catch (e) {}
    }

    function setOpen(on) {
      if (!row) return
      row.setAttribute(A_OPEN, on ? '1' : '0')
      if (btn) btn.setAttribute('aria-expanded', on ? 'true' : 'false')
      if (!on) {
        /* 焦点若还在插件条里，收起后会掉到 body（读屏直接失语），先还给按钮。 */
        try {
          var ae = document.activeElement
          if (ae && slotEl && slotEl.contains(ae) && btn) btn.focus({ preventScroll: true })
        } catch (e) {}
        try { row.style.removeProperty('padding-bottom') } catch (e) {}
        return
      }
      place()
      applyReserve()
      /* 不抢焦点：展开只是"多出一排入口"，光标该留在输入框里继续打字。
         以前这里会把焦点甩给第一个插件，用户正打字时突然断掉，是纯副作用。 */
    }

    /* ════════════════════════════ 计数 ════════════════════════════ */

    var SKIP_TAGS = { STYLE: 1, SCRIPT: 1, LINK: 1, META: 1, TEMPLATE: 1, NOSCRIPT: 1, INPUT: 1, BR: 1, HR: 1 }

    /* 注意：不能拿 visibility: hidden 判隐藏 —— 收纳态就是本插件给整个槽设的
       visibility: hidden，判了会把所有插件都算成"不存在"，收纳按钮直接消失。
       只认插件自己 display: none 或真的没有布局尺寸（0×0）的那种。 */
    function isVisiblePlug(el) {
      if (!el || !el.tagName) return false
      if (SKIP_TAGS[el.tagName]) return false
      try {
        var cs = getComputedStyle(el)
        if (cs.display === 'none') return false
      } catch (e) {}
      return el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0
    }

    function plugins() {
      var out = []
      if (!slotEl) return out
      var kids = slotEl.children
      for (var i = 0; i < kids.length; i++) {
        if (isVisiblePlug(kids[i])) out.push(kids[i])
      }
      return out
    }


    /* ════════════════════════════ 主循环 ════════════════════════════ */

    /* MutationObserver 一次 DOM 变动就回调一次，宿主每帧都在动；直接在里面跑
       markInner 会让一次滚动/打字触发几十遍 getBoundingClientRect + 样式比对，
       主线程被占满就是"一卡一卡"。并到下一帧只跑一次，多的直接丢弃。 */
    var rafFn = (typeof window.requestAnimationFrame === 'function')
      ? function (f) { return window.requestAnimationFrame(f) }
      : function (f) { return setTimeout(f, 16) }
    var MARK_QUEUED = false

    function mark() {
      if (MARKING || MARK_QUEUED) return
      MARK_QUEUED = true
      rafFn(function () {
        MARK_QUEUED = false
        if (MARKING) return
        MARKING = true
        try { markInner() } finally { MARKING = false }
      })
    }

    function markInner() {
      ensureStyle()
      var a = findAnchors()
      if (!a) return

      if (a.row !== row) {
        /* 换了一根工具行：旧行身上还留着展开时写的 padding-bottom，
           不清掉的话它永远高出一截（宿主切会话时就会碰到）。 */
        if (row && row !== a.row) {
          try { row.style.removeProperty('padding-bottom') } catch (e2) {}
          try { row.setAttribute(A_OPEN, '0') } catch (e2) {}
        }
        row = a.row
        if (!row.hasAttribute(A_ROW)) row.setAttribute(A_ROW, '')
        if (!row.hasAttribute(A_OPEN)) row.setAttribute(A_OPEN, '0')
        if (!row.hasAttribute('data-cpd-side')) row.setAttribute('data-cpd-side', 'right')
      }
      if (a.slot !== slotEl) {
        slotEl = a.slot
        if (!slotEl.hasAttribute(A_SLOT)) slotEl.setAttribute(A_SLOT, '')
      }

      /* 按钮挂在插件槽右侧 = 左组末尾、模型区之前。 */
      /* 右侧原生组（模型 / 发送）打标记：只给它抬层级，别的样式一概不动。 */
      var trailing = a.row.lastElementChild
      if (trailing && trailing !== a.tools && !trailing.hasAttribute(A_TRAIL)) {
        trailing.setAttribute(A_TRAIL, '')
      }

      var t = ensureTrigger()
      var after = a.slot.nextSibling
      if (after !== t) a.tools.insertBefore(t, after || null)

      bindWheel()
      bindDrag()
      count = plugins().length
      if (btn) btn.hidden = count === 0
      /* 插件全没了就收起 —— 必须走 setOpen，它会一并撤掉给工具行让出的
         padding-bottom；只改属性会把那 46px 留白永久留在卡片底部。 */
      if (count === 0 && row.getAttribute(A_OPEN) === '1') setOpen(false)
      if (row.getAttribute(A_OPEN) === '1') place()
    }

    /* 鼠标滚轮 → 横向滚动。竖着滚也能把插件条推动，不用去拽滚动条
       （滚动条已隐藏）。按住 Shift 时的横向 delta 一并支持。 */
    var WHEEL_BOUND = false
    function bindWheel() {
      if (WHEEL_BOUND || !slotEl) return
      WHEEL_BOUND = true
      /* 滚轮先写进目标值，再逐帧朝目标逼近（指数缓动）。直接 scrollLeft += 每
         一个 wheel 事件，触控板一秒能发一百多个事件，滚动就跟打嗝一样。 */
      var target = null
      var animating = false
      function stepScroll() {
        if (!slotEl || target === null) { animating = false; return }
        var max = slotEl.scrollWidth - slotEl.clientWidth
        var aim = Math.max(0, Math.min(max, target))
        var cur = slotEl.scrollLeft
        var d = aim - cur
        if (Math.abs(d) < 0.6) { slotEl.scrollLeft = aim; target = null; animating = false; return }
        slotEl.scrollLeft = cur + d * 0.34
        rafFn(stepScroll)
      }
      slotEl.addEventListener('wheel', function (e) {
        if (row && row.getAttribute(A_OPEN) !== '1') return
        var dx = e.deltaX || 0
        var dy = e.deltaY || 0
        if (!dx && !dy) return
        var max = slotEl.scrollWidth - slotEl.clientWidth
        if (max <= 0) return
        e.preventDefault()
        var step = dx || dy
        if (target === null) target = slotEl.scrollLeft
        target = Math.max(0, Math.min(max, target + step))
        if (!animating) { animating = true; rafFn(stepScroll) }
      }, { passive: false })
    }

    /* 按住拖拽滚动：触控板横向手势、鼠标中键、触屏本来就能滚，唯独
       "按住左键把这条拖起来" 缺 —— 插件条藏了滚动条，用户没有可见的抓点。
       这里补上指针拖拽；一旦真的拖动过就把紧随其后的 click 吃掉，
       免得"想拖动却点开了某个插件"。 */
    var DRAG_BOUND = false
    function bindDrag() {
      if (DRAG_BOUND || !slotEl || !CFG.dragScroll) return
      DRAG_BOUND = true
      var dragging = false
      var moved = false
      var startX = 0
      var startLeft = 0
      slotEl.addEventListener('pointerdown', function (e) {
        if (!row || row.getAttribute(A_OPEN) !== '1') return
        if (e.pointerType === 'touch') return
        if (e.button !== 0) return
        if (slotEl.scrollWidth - slotEl.clientWidth <= 0) return
        dragging = true
        moved = false
        startX = e.clientX
        startLeft = slotEl.scrollLeft
      })
      slotEl.addEventListener('pointermove', function (e) {
        if (!dragging) return
        var dx = e.clientX - startX
        if (!moved && Math.abs(dx) < 4) return
        if (!moved) {
          moved = true
          try { slotEl.setPointerCapture(e.pointerId) } catch (err) {}
          slotEl.style.cursor = 'grabbing'
          slotEl.style.userSelect = 'none'
        }
        e.preventDefault()
        slotEl.scrollLeft = startLeft - dx
      })
      function endDrag(e) {
        if (!dragging) return
        dragging = false
        slotEl.style.cursor = ''
        slotEl.style.userSelect = ''
        try { if (e && e.pointerId !== undefined) slotEl.releasePointerCapture(e.pointerId) } catch (err) {}
        if (moved) {
          /* 拖完那一下的 click 不属于任何插件，直接掐掉。 */
          var kill = function (ev) { ev.preventDefault(); ev.stopPropagation(); }
          slotEl.addEventListener('click', kill, true)
          setTimeout(function () { slotEl.removeEventListener('click', kill, true) }, 0)
        }
      }
      slotEl.addEventListener('pointerup', endDrag)
      slotEl.addEventListener('pointercancel', endDrag)
      slotEl.addEventListener('pointerleave', endDrag)
      /* 键盘：聚焦到条目上时，左右方向键推动横条。 */
      slotEl.addEventListener('keydown', function (e) {
        if (!row || row.getAttribute(A_OPEN) !== '1') return
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        var max = slotEl.scrollWidth - slotEl.clientWidth
        if (max <= 0) return
        e.preventDefault()
        slotEl.scrollLeft = Math.max(0, Math.min(max, slotEl.scrollLeft + (e.key === 'ArrowRight' ? 80 : -80)))
      })
    }

    /* 几何重算也并帧：scroll 事件在输入区滚动时非常密集，每次 read 布局
       再 write 会让浏览器反复回流。 */
    var PLACE_QUEUED = false
    function placeSoon() {
      if (!row || row.getAttribute(A_OPEN) !== '1') return
      if (PLACE_QUEUED) return
      PLACE_QUEUED = true
      rafFn(function () { PLACE_QUEUED = false; place() })
    }
    window.addEventListener('resize', placeSoon)
    window.addEventListener('scroll', placeSoon, true)

    /* 点"卡片里的别处"就收起。判定的范围只到卡片为止 ——
       插件自己的弹层挂在 body 上，若按 document 全量判定，用户点插件菜单的
       第一下就会把整条收掉，菜单跟着消失（这是上一版最烦人的副作用）。 */
    document.addEventListener('click', function (e) {
      if (!row || row.getAttribute(A_OPEN) !== '1') return
      var t = e.target
      if (!t) return
      if (slotEl && slotEl.contains(t)) return
      if (btn && btn.contains(t)) return
      var card = null
      try { card = row.closest('[' + A_CARD + ']') } catch (err) {}
      /* 点击落在卡片外（侧栏、壁纸、插件弹层）一律不收，交给 Esc / 按钮。 */
      if (!card || !card.contains(t)) return
      setOpen(false)
    }, true)

    /* 快捷键：默认 Alt+P（mac 上是 Option+P）开合这条插件栏。
       在输入框里也能用 —— 只有 Ctrl/Cmd/Alt 组合才拦，裸字母不受影响。
       设置 hotkey:false 可以关掉，hotkey:'Ctrl+.' 这类字符串可以改键。 */
    function hotkeyMatch(e) {
      var hk = CFG.hotkey
      if (!hk || typeof hk !== 'string') return false
      var parts = hk.toLowerCase().split('+')
      var key = parts.pop()
      var needAlt = parts.indexOf('alt') >= 0 || parts.indexOf('option') >= 0
      var needCtrl = parts.indexOf('ctrl') >= 0 || parts.indexOf('control') >= 0
      var needMeta = parts.indexOf('meta') >= 0 || parts.indexOf('cmd') >= 0 || parts.indexOf('command') >= 0
      var needShift = parts.indexOf('shift') >= 0
      if (!!e.altKey !== needAlt) return false
      if (!!e.ctrlKey !== needCtrl) return false
      if (!!e.metaKey !== needMeta) return false
      if (!!e.shiftKey !== needShift) return false
      var k = (e.key || '').toLowerCase()
      return k === key || (key === 'space' && k === ' ') || (key === 'period' && k === '.')
    }

    document.addEventListener('keydown', function (e) {
      if (hotkeyMatch(e)) {
        if (!row || count === 0) return
        e.preventDefault()
        e.stopPropagation()
        setOpen(row.getAttribute(A_OPEN) !== '1')
        return
      }
      if (e.key === 'Escape' && row && row.getAttribute(A_OPEN) === '1') {
        /* 先让插件自己处理 Esc（有的用它关自己的菜单），处理完再收栏。 */
        setTimeout(function () {
          if (row && row.getAttribute(A_OPEN) === '1') setOpen(false)
        }, 0)
      }
    }, false)

    function mount() {
      try {
        ensureStyle()
        mark()
        try {
          new MutationObserver(mark).observe(document.documentElement, { childList: true, subtree: true })
        } catch (e) {}
        /* 低频兜底扫（宿主有时改了 DOM 却不触发我们关心的那几个节点）。
           窗口在后台时没必要跑，省下这几百次 querySelector。 */
        setInterval(function () {
          if (document.hidden) return
          mark()
        }, 1200)
      } catch (e) {}
    }

    var api = {
      open: function () { setOpen(true) },
      close: function () { setOpen(false) },
      toggle: function () { setOpen(!(row && row.getAttribute(A_OPEN) === '1')) },
      refresh: function () { mark(); return count },
      count: function () { return count },
      items: function () {
        return plugins().map(function (el) {
          return (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').replace(/\s+/g, ' ').trim()
        })
      },
      config: function () { return merge(CFG) },
      /* 运行时改配置：写进 CFG、落 localStorage、立刻重建样式与几何。
         比"改 window.__dshComposerDrawerOptions 再刷新"顺手得多。 */
      setConfig: function (patch) {
        CFG = merge(CFG, patch || {})
        try { window.localStorage.setItem(STORE_KEY, JSON.stringify(CFG)) } catch (e) {}
        STYLE_TEXT = null
        var old = document.getElementById(SID)
        if (old && old.parentNode) old.parentNode.removeChild(old)
        if (btn) {
          var hint = CFG.hotkey ? ' (' + CFG.hotkey + ')' : ''
          btn.setAttribute('title', CFG.triggerTitle + hint)
          btn.setAttribute('aria-label', CFG.triggerTitle + hint)
        }
        ensureStyle()
        if (row) place()
        mark()
        return merge(CFG)
      }
    }
    window.__dshComposerDrawerApi = api

    exports.apply = function () { mount(); return api }
    exports.api = api
    exports.__test = { findAnchors: findAnchors, plugins: plugins, config: CFG }

    window.__dshComposerDrawer = true
    mount()
    return module.exports
  }
})
