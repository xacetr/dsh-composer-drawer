/**
 * dsh-composer-drawer — 宿主半边（零依赖、空逻辑）
 *
 * 全部功能在客户端 ./client.js。宿主半边存在的唯一理由，是让这个包成为 cordis
 * 树上的一行：dsh.client 的产物靠「宿主 Loader 条目里存在这个包」被
 * dsh-client-modules 扫出来，编进 __DSH_BOOT__。没有宿主条目，客户端产物永远
 * 不会被加载。
 *
 * 纪律：apply() 绝不抛错；不声明任何服务（声明一个没人 provide 的服务会让 fiber
 * 停在 PENDING，拖累整棵插件树）；只在产物缺失/损坏时告警一次。
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PACKAGE_ID = "dsh-composer-drawer";
const TIP = "输入框不会出现九宫格与抽屉";

function auditClientBundle(log) {
  try {
    const bundle = readFileSync(fileURLToPath(new URL("./client.js", import.meta.url)), "utf8");
    const problems = [];
    const has = (s) => bundle.includes(s);
    if (!has('id: "' + PACKAGE_ID + '"') && !has("id: '" + PACKAGE_ID + "'")) problems.push("bundle id 不匹配");
    if (!has("__ModuleLoader__.load")) problems.push("不是模块加载器 bundle");
    if (!has("return module.exports")) problems.push("工厂没有交出 exports");
    if (!has("data-cpd-panel")) problems.push("没有抽屉 DOM 标记");
    if (!/exports\.apply\s*=/.test(bundle)) problems.push("没有导出 apply");
    if (problems.length > 0) {
      log("客户端产物 client.js 检查未通过（" + TIP + "）：" + problems.join("；"));
      return;
    }
    log("客户端产物 client.js 就绪（" + Buffer.byteLength(bundle, "utf8") + " 字节，静态检查通过）");
  } catch (error) {
    log("客户端产物 client.js 不可读（" + TIP + "）：" + String(error));
  }
}

export function apply(ctx) {
  try {
    const candidate = ctx?.logger;
    const sink = typeof candidate === "function" ? candidate(PACKAGE_ID) : candidate;
    const log = (message) => {
      try {
        if (sink && typeof sink.info === "function") sink.info("[" + PACKAGE_ID + "] " + message);
        else console.info("[" + PACKAGE_ID + "] " + message);
      } catch {
        /* 连日志都不能抛 */
      }
    };
    auditClientBundle(log);
  } catch {
    /* 审计本身失败也必须让 apply 静默成功 */
  }
}

export default { apply };
