import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const bundle = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");

test("bundle 契约：模块加载器 + 包名 + 交出 exports", () => {
  assert.ok(bundle.includes("__ModuleLoader__.load({"), "必须走模块加载器");
  assert.ok(bundle.includes("id: 'dsh-composer-drawer'"), "id 必须是包名");
  assert.ok(bundle.includes("return module.exports"), "工厂要交出 exports");
  assert.ok(bundle.includes("exports.apply ="), "要导出 apply");
  assert.ok(bundle.includes("exports.inject ="), "要导出 inject（空数组即可）");
});

test("幂等 + fail-open + 重入锁", () => {
  assert.ok(bundle.includes("window.__dshComposerDrawer"), "全局 flag 防重复挂载");
  assert.ok(bundle.includes("if (MARKING) return"), "重入锁，MutationObserver 不能递归");
  assert.ok(bundle.includes("if (!a) return"), "认不出插件槽就什么都不做");
});

test("收纳对象是官方插件槽本身，不克隆、不新建面板", () => {
  assert.ok(bundle.includes('data-slot="conversation.input.left"'), "只认官方插件槽");
  assert.ok(bundle.includes("data-cpd-slot"), "槽被打上收纳标记");
  assert.ok(!bundle.includes("data-cpd-panel"), "不新建悬浮面板");
  assert.ok(!bundle.includes("data-cpd-src"), "不克隆源按钮，也就没有转发环节");
  assert.ok(!bundle.includes("data-cpd-per-item"), "不给单个插件做独立控件");
});

test("展开成横向条：落进工具行让出的留白里 + 横向滚动", () => {
  assert.ok(bundle.includes("top:auto;bottom:0;"), "锚在工具行 padding 盒内沿，不越出卡片");
  assert.ok(bundle.includes("overflow-x:auto!important"), "横向滚动");
  assert.ok(bundle.includes("--cpd-strip-h"), "高度由变量控制");
  assert.ok(bundle.includes("--cpd-pl"), "左缘与工具行内容盒对齐");
  assert.ok(!bundle.includes("position:fixed"), "不做脱离卡片的浮层");
  assert.ok(bundle.includes("setProperty('padding-bottom'"), "展开时由 JS 给工具行让出横条高度");
  assert.ok(!bundle.includes("]:has("), "不用 :has()（宿主每帧变动会重算选择器）");
});

test("多种滚动方式：滚轮 / 拖拽 / 方向键", () => {
  assert.ok(bundle.includes("function bindDrag()"), "支持按住拖拽");
  assert.ok(bundle.includes("slotEl.setPointerCapture"), "拖拽要抓指针，移出条外也不断");
  assert.ok(bundle.includes("e.key !== 'ArrowLeft'"), "方向键推动横条");
  assert.ok(bundle.includes("dragScroll: true"), "可配置开关");
});

test("快捷键与运行时配置", () => {
  assert.ok(bundle.includes("hotkey: 'Alt+P'"), "默认 Alt+P");
  assert.ok(bundle.includes("function hotkeyMatch(e)"), "有按键匹配");
  assert.ok(bundle.includes("setConfig: function (patch)"), "运行时改配置");
  assert.ok(bundle.includes("if (document.hidden) return"), "窗口在后台不扫 DOM");
});

test("让位留白不会漏在工具行上", () => {
  assert.ok(bundle.includes("if (count === 0 && row.getAttribute(A_OPEN) === '1') setOpen(false)"),
    "插件清零时走 setOpen，撤掉 padding-bottom");
  assert.ok(bundle.includes("row.style.removeProperty('padding-bottom')"), "换工具行时清旧留白");
});

test("无障碍与副作用护栏", () => {
  assert.ok(!bundle.includes("first.focus({ preventScroll: true })"), "展开不抢焦点（打字不会被断）");
  assert.ok(bundle.includes("btn.focus({ preventScroll: true })"), "收起时把焦点还给触发按钮");
  assert.ok(bundle.includes("if (!card || !card.contains(t)) return"), "只有点卡片内部才收起（插件弹层在后面点不关）");
  assert.ok(bundle.includes("prefers-reduced-motion"), "尊重减少动态效果");
});

test("滚轮转横向滚动，滚到尽头不越界", () => {
  assert.ok(bundle.includes("addEventListener('wheel'"), "要有 wheel 监听");
  assert.ok(bundle.includes("passive: false"), "必须能 preventDefault");
  assert.ok(bundle.includes("Math.max(0, Math.min(max, target + step))"), "夹在 0..max 之间");
  assert.ok(bundle.includes("d * 0.34"), "缓动逼近目标，不逐事件硬跳");
});

test("模型区只抬层级，不改样式", () => {
  assert.ok(bundle.includes("'[' + A_TRAIL + ']>*{position:relative;z-index:5}'"), "只抬子节点层级");
  assert.ok(!bundle.includes("GRgSLq_trailing"), "不能点名右侧原生组改样式");
  assert.ok(!/A_TRAIL + '\]\{/.test(bundle), "不能给右侧容器本身加规则（会吃掉指针事件）");
});

test("卡片两种外观：毛玻璃雾透 / 完全透明，插件条始终透明", () => {
  // 宿主把底画在 ::before 上，非 native 档都必须把它关掉，否则玻璃下面还是实心板
  assert.ok(bundle.includes("'[' + A_CARD + ']::before,[' + A_CARD + ']::after{"),
    "必须同时处理 ::before / ::after");
  // glass 模式
  assert.ok(bundle.includes("cardStyle: 'auto'"), "默认跟随壁纸令牌（auto）");
  assert.ok(bundle.includes("mode === 'native'"), "auto 判定成立时完全不碰卡片");
  assert.ok(!bundle.includes("border-radius:inherit"), "不能写 border-radius:inherit（父级 0 会把卡片变方）");
  assert.ok(bundle.includes("function resolveMode()"), "有 auto 判定函数");
  assert.ok(bundle.includes("var(--dsw-specific-input-major"), "auto 读壁纸引擎写的那个令牌");

  assert.ok(bundle.includes("backdrop-filter:blur("), "玻璃要真的模糊壁纸");
  assert.ok(bundle.includes("cardOpacity"), "不透明度可调");
  // transparent 模式
  assert.ok(bundle.includes("mode === 'transparent'"), "保留完全透明档");
  assert.ok(bundle.includes("'[' + A_CARD + ']{background:transparent!important;"), "全透明档清背景");
  // 插件条本身永远透明
  assert.ok(bundle.includes("background:transparent!important"), "插件条本身透明");
  assert.ok(!bundle.includes("#000000"), "不出现纯黑底");
});

test("开合只动合成层：不做布局过渡，mark 并帧", () => {
  assert.ok(bundle.includes("will-change:opacity,transform"), "开合走合成层");
  assert.ok(!bundle.includes("transition:padding-bottom"), "卡片高度不做过渡（会逐帧重算玻璃）");
  assert.ok(bundle.includes("MARK_QUEUED"), "MutationObserver 回调并到下一帧");
  assert.ok(bundle.includes("requestAnimationFrame"), "用 rAF 调度");
  assert.ok(bundle.includes("PLACE_QUEUED"), "几何重算也并帧");
  // 滚轮缓动
  assert.ok(bundle.includes("d * 0.34"), "滚轮走指数缓动，不逐个事件跳");
});

test("配置键与全局 API", () => {
  for (const key of ["stripHeight", "itemGap", "gap", "transparentCard", "cardTint", "fade", "triggerTitle"]) {
    assert.ok(bundle.includes(key + ":"), "配置项 " + key);
  }
  assert.ok(bundle.includes("window.__dshComposerDrawerApi"), "对外 API");
  for (const fn of ["open", "close", "toggle", "refresh", "count", "items", "config"]) {
    assert.ok(bundle.includes(fn + ":"), "API 方法 " + fn);
  }
});
