<p align="center">
  <img src="assets/icon-180.png" alt="dsh-composer-drawer" width="96">
</p>

# dsh-composer-drawer

**插件装到十个，输入框也还是一行。**

DeepSeek Harness 的输入框里，每装一个插件就往工具行塞一个芯片。装到六七个就换行、被卡片边缘切掉、输入区被撑成一大块。
这个插件把它们全收进一个 28×28 的九宫格按钮：要用的时候点开，芯片在输入行下方铺成一条横向滚动条；
不用的时候收起，输入框回到一行的高度。模型选择、权限、发送按钮——一个像素都不动。

<p align="center">
  <img src="docs/toggle.gif" alt="toggle demo" width="806">
</p>

<p align="center">
  <em>点一下九宫格：芯片铺开 / 收起，输入框跟着长高 / 回落</em>
</p>

<p align="center">
  <img src="docs/before-after-crop.png" alt="before / after" width="880">
</p>

<p align="center">
  <em>上：不开收纳，插件芯片全挤在工具行里，输入框被撑高 · 下：开收纳，芯片收进一个 9 点按钮，输入框回落</em>
</p>

**一行装得上**：

```bash
dsh plugin add "git+https://github.com/xacetr/dsh-composer-drawer.git"
```

## 解决什么

| 现象 | 处理 |
| --- | --- |
| 卡片有不透明底，把壁纸插件整块盖住 | `cardStyle: 'auto'` 跟随壁纸令牌：壁纸插件已把输入卡令牌调成半透明就直接用它的（拉壁纸透明度滑杆，对话栏跟着透）；令牌不透明才自己补一层毛玻璃。宿主把底画在 `::before` 上，插件连伪元素一起处理，否则只清 background 会留一块深色板 |
| 插件一多，工具行换行、芯片被卡片边缘裁掉 | 插件默认收起，展开后在卡片底部独立成一条横向滚动栏，右端渐隐 |
| 面板克隆条目后点不动、模型被摊平 | 不克隆、不新建面板：直接把官方插件槽本身挪到工具行下方，条目就是插件自己的按钮 |
| 展开后横条跑出卡片 | 插件条锚在工具行 padding 盒内沿（`bottom:0`），留白由 `padding-bottom` 让出，收起时精确还原 |

## 行为

- **默认收起**：插件全部隐藏，工具行只多一个 28×28 的九宫格按钮；一个插件都没有时不显示按钮。
- **展开**：插件槽从工具行移到卡片底部，单行、横向滚动，右端 24px 渐隐；卡片同步补 `padding-bottom`。
- **点击**：条目就是插件自己的按钮，没有转发层，原生事件直接生效。
- **关闭**：再点按钮、按 `Esc`、点卡片内别的地方（点卡片外或插件自己的弹层不会收）。
- **模型区不动**：`.trailing` 里的模型芯片、发送按钮不改变任何样式，只把它们的层级抬到插件条之上。
- **不抢焦点**：展开时光标留在输入框继续打字；收起时焦点若在条内会还给触发按钮。

## 安装

（pnpm 会把它当普通依赖拉下来，`cordis.patch.yml` 由 `dsh.bundle.patch` 自动接上）

要钉版本就把 `#` 后面换成 commit / tag：

```bash
dsh plugin add "git+https://github.com/xacetr/dsh-composer-drawer.git#v1.6.0" --profile <profile>
```

手动装（离线 / 想改源码时）：

```bash
# 1) 放进 profile 的 node_modules
cp -r dsh-composer-drawer "<profile>/node_modules/"

# 2) 在 profile 的 package.json 里登记
#    "dependencies": { "dsh-composer-drawer": "file:<绝对路径>" }
#    "dsh": { "profile": { "bundles": [ ..., "dsh-composer-drawer" ] } }

# 3) 在 profile 的 cordis.patch.yml 末尾追加
#    - insert:
#        id: dsh-composer-drawer
#        name: dsh-composer-drawer
```

改完重启 DSH 桌面端（客户端产物在启动时编进 `__DSH_BOOT__`）。
卸载：`dsh plugin remove dsh-composer-drawer --profile <profile>`；手动装的按上面三步倒着来。

## 配置

运行时改 `window.__dshComposerDrawerOptions`，或写 `localStorage['dsh-composer-drawer:options']`，
也可以用 `__dshComposerDrawerApi.setConfig` 当场生效并落盘。

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `stripHeight` | `38` | 展开后插件条的高度（px），单行芯片够用 |
| `itemGap` | `6` | 条目间距（px） |
| `gap` | `8` | 插件条与工具行的间距（px） |
| `triggerTitle` | `'插件'` | 九宫格按钮的 title / aria-label |
| `cardStyle` | `'auto'` | `'auto'` 跟随壁纸插件（令牌半透明就用它的，不透明才自己补玻璃）、`'native'` 完全不碰卡片、`'glass'` 自己画毛玻璃、`'transparent'` 完全透明只剩文字 |
| `cardOpacity` | `0.48` | 毛玻璃底的不透明度 `0..1`，越小越透 |
| `cardBlur` | `26` | 毛玻璃模糊半径（px），`0` = 只半透明不模糊 |
| `transparentCard` | `false` | 旧键，`true` 等价 `cardStyle:'transparent'` |
| `cardTint` | `0` | 只在 glass 下生效，往底色里叠主题色的比例 |
| `fade` | `true` | 插件条右端渐隐 |
| `dragScroll` | `true` | 按住条目左右拖拽滚动（拖过 4px 就吃掉那一下 click，不会误开插件） |
| `hotkey` | `'Alt+P'` | 开合快捷键；`false` 关闭，也可写 `'Ctrl+.'` |

## 对外 API

```js
window.__dshComposerDrawerApi.open()
window.__dshComposerDrawerApi.close()
window.__dshComposerDrawerApi.toggle()
window.__dshComposerDrawerApi.refresh()   // 重扫插件槽，返回条目数
window.__dshComposerDrawerApi.count()     // 当前条目数
window.__dshComposerDrawerApi.items()     // 条目名称
window.__dshComposerDrawerApi.config()    // 当前生效配置
window.__dshComposerDrawerApi.setConfig({ stripHeight: 46 })  // 改配置并立刻生效 + 落盘
```

## 交互

| 操作 | 效果 |
| --- | --- |
| 点九宫格按钮 / `Alt+P` | 展开 · 收起 |
| 点卡片里别的地方 | 收起（点卡片外或插件自己的弹层不会收） |
| `Esc` | 收起 |
| 滚轮 / 触控板横滑 | 横向滚动（指数缓动，不逐事件硬跳） |
| 按住条目左右拖 | 横向滚动（拖过 4px 那一下 click 被吃掉） |
| 条目聚焦后 `←` `→` | 横向推动 80px |

系统开启「减少动态效果」时，过渡整体关掉。

## DOM 约定

| 标记 | 加在谁身上 | 用途 |
| --- | --- | --- |
| `data-cpd-row` | 工具行（`.row`） | 定位锚点 + `--cpd-w` / `--cpd-strip-h` / `--cpd-pl` 的宿主 |
| `data-cpd-open` | 同上 | `0` 收纳 / `1` 展开 |
| `data-cpd-slot` | 官方插件槽 `[data-slot="conversation.input.left"]` | 被收纳的那一条 |
| `data-cpd-btn` | 本插件插入的九宫格按钮 | 展开 / 收起 |
| `data-cpd-trail` | 工具行的最后一个子元素（原生控件组） | 只用来给它的子节点抬层级 |

宿主侧零依赖：`lib/index.js` 只在启动时做一次静态自检（有没有 `__ModuleLoader__`、`id`、
`exports.apply`、`data-cpd-slot`），不抛错、不声明服务。

## 兼容性

- 只动自己造的按钮、自己加的属性，以及卡片与插件槽的排布；不改任何插件的 DOM 内部结构。
- 收纳态用 `width/height: 0 + overflow: hidden` 而非 `display: none`：插件挂载时量到的
  `getBoundingClientRect` 仍是真实尺寸，弹层定位不会跑到左上角。
- 认不出插件槽就整段退出（fail-open），不影响宿主正常渲染。
- 性能：`mark()` 与 `place()` 都并到 `requestAnimationFrame`，一次 DOM 变动只排一帧；展开态只用
  `opacity` / `transform` 合成层过渡，不去改带 `backdrop-filter` 元素的高度。1440x900 实测开合平均
  17ms/帧，无长帧。

## 测试

```bash
node --test test/smoke.test.mjs
```

## English

**dsh-composer-drawer** folds every third-party plugin of the DeepSeek Harness composer into one
scrollable strip, so the input toolbar stays a single row and the native controls (model picker,
permission chip, send button) are never restyled.

- One 28x28 grid button in the tool row; the strip opens inside the card and scrolls horizontally
  (wheel, trackpad, drag, arrow keys, `Alt+P`).
- Install through the DSH profile: copy the folder into `<profile>/node_modules`, add the package to
  `dsh.profile.bundles` and an `insert` entry to `cordis.patch.yml`, then restart DSH.
- `cardStyle: 'auto'` follows the wallpaper plugin: when the input-card token is already translucent the
  card is left alone (moving the wallpaper opacity slider moves the card); otherwise the plugin paints its
  own glass layer. Both the card and its `::before` are handled, because the host paints the real
  background on the pseudo element.
- Runtime API: `window.__dshComposerDrawerApi` with `open / close / toggle / refresh / count / items /
  config / setConfig`.

MIT.

## License

MIT