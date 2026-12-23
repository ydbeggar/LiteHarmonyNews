# AGENTS.md — 轻鸿新闻 (LiteHarmonyNews)

## 项目概览
- HarmonyOS `liteWearable` 纯 JS 应用，仅面向 **HUAWEI WATCH FIT 5 Pro（408×480 rect，API 23）**，纯深色。
- 名称 `轻鸿新闻`，bundleName `com.liteharmony.news`，vendor `liteharmony`，versionName `1.0.0` / versionCode `1000`，作者 `豚鼠`。
- 三页：`pages/index/index`（首页 + 栏目覆盖层）、`pages/detail/detail`（正文详情）、`pages/about/about`（常亮开关/关于）。
- 9 栏目：中国新闻网 RSS 8 个（要闻/国内/国际/财经/体育/文化/健康/教育）+ 知乎日报公开 API（知乎）。
- 设计依据 `apple-watchos-litewearable-design` Skill；规格见 `docs/design-spec.md`，验收见 `docs/v1.0.0.md`，使用说明 `使用说明.txt`。

## 构建与测试
```powershell
# 完整流程：smoke → hvigor release → 原始 HAP 校验 → pack-app → verify-build
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1
# 仅冒烟（当前 524/524）
node tools\smoke.js
# 无头模拟器抓帧（必须 -Count 1 才能拿到单帧）
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\run-headless.ps1 -Count 1 -Page pages/index/index -Inject <state.js> -Out frames\sim-home.jpg
```
- 构建依赖 DevEco Studio 自带环境，由 `tools/deveco-env.ps1` 探测；`tools/build.cmd` 必须保持纯 ASCII。
- 产物：`dist/unsigned/轻鸿新闻-v1.0.0-unsigned-final.{hap,app}`，当前 HAP 42,179 B / APP 33,375 B（哈希见 README）。
- 签署/安装见 `docs/install.md`；未签名包不能直接装，需自行签名。

## 架构
- `entry/src/main/js/MainAbility/common/`：
  - `sources.js` 栏目配置；`feed.js` RSS / 知乎列表解析；`article.js` 正文提取 + `buildRows`（调用 `Util.wrapText`）。
  - `util.js` 纯 ES5 文本工具（trim/collapse/entities/stripTags/date/wrapText 等）。
  - `net.js` `@system.fetch` 封装（15s 超时/取消）；`store.js` `@system.storage`（`ns_home`/`ns_active`/`ns_keep_on`，读写均有超时回退）；`session.js` `globalThis.__nsState`。
  - `nav.js` 路由、`swipe.js` 滑动、`crown.js` 表冠焦点、`screen.js` 常亮。
- 跨页：`globalThis.__nsState` 内存状态 + storage 兜底；首页 `onOpen` 先写 active 再 `router.replace` 到详情；无 `getParams`。
- 详情页：单个 `blocks` 数组驱动 `list-item` 动态行高（`style="height: {{item.h}}px;"`），块类型 `head/sum/load/error/retry/para/foot/tail`。
- 图标/预览：`tools/gen_assets.py` 生成应用与线性图标；`tools/gen_release_icon.py` 生成 `应用图标.png`；`common/shader.png` 408×48 底部渐隐。
- 夹具：`tools/fixtures/` 12 个真实响应（feed_*.xml/json、article_cn_long/short.html、article_zhihu.json），smoke 直接读取。

## 平台硬约束（改动前必读）
- **纯 ES5，零正则字面量**：FIT 5 Pro ACELite 引擎遇 `/.../` 会整页 `Eval JS file failed` → 黑屏；`String.prototype.trim` 也手写 `Util.trim`；`check-lite-compat.js` 会在 smoke 与 verify-build 中扫描源码和最终 HAP 内 JS。
- **单页 JS < 48KB 且原始 HAP 需有同名 `.bc`**：`build.ps1` 强制校验；最终 `pack-app.ps1` 做 BIN-only（移页面 PNG 与 `.bc`，保留 `.png.bin`），`verify-build.ps1` 校验 18 条目 / 0 PNG / 0 `.bc`。
- **文字控件居中**：可点击文字控件必须 `<stack>` 背景 + 绝对定位 `<text>`，`top=(容器高−行高)/2`，`text-align:center`；禁止依赖 `div` flex 或整高 line-height 居中（smoke 有静态断言）。
- **Lite `<text>` 手写折行**：实测支持 `\n`。正文 30/42 宽 352 使用 `Util.wrapText(text, 30, 352, 0)`，摘要 28/38 **宽 316**（卡内 `left:18, width:316`）；标题 34/44 宽 352；列表标题 28/34 宽 312 两行截断。各行宽度预算 `width-4`，避头尾与英文整词；行高按显式行数精确计算。修改字号/宽度时同步 smoke 高度断言（中新网总高 3348、知乎 3882）。
- **FIT-only**：不要添加圆屏或其它分辨率；`entry/src/main/config.json` 的 `distroFilter` 必须保持 `rect` + `408*480`；几何写死在页面静态 CSS。
- **不要复用过时的模拟器设置**：Simulator 工作目录必须是 `...\liteWearable\bin`；`run-headless.ps1` 已固定 `-bn com.liteharmony.news -shape rect -sd 160 -or 408 480 -cr 408 480 -hs 524288`；默认 `-Count 2` 但首轮只发一帧，抓帧请显式 `-Count 1`。
- 模拟器 `@system.fetch` 会立即失败；状态截图可通过临时 staging 注入 `globalThis.__nsState` 或替换 staging 页面 bundle 初始字段复现，**不得改动交付 HAP**。

## 已知边界
- 正文仅纯文本，不渲染图片/视频；以图片视频为主的文章可能提示“未提取到更多正文”。
- 来源公开接口若格式/网络变化会导致拉取失败；有缓存时保留旧列表并 toast，无缓存显示失败+重试。
- 真机签名安装、真实公网拉取、长文表冠滚动与常亮开关待用户自签后复验。
- 版本变更时同步：`AppScope/app.json5`、`entry/src/main/config.json`、`pages/about/about.js` `versionText`、`tools/smoke.js` 断言、README/文档。当前 `versionCode 1000`。