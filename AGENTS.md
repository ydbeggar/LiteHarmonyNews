# AGENTS.md — 轻鸿新闻 (LiteHarmonyNews)

## 项目概览
- HarmonyOS `liteWearable` 纯 JS 应用，面向 **HUAWEI WATCH FIT 5 Pro（408×480 rect）** 与 **GT 系列 466×466 circle**，纯深色；API 基线 **10（4.0.0(10)）**。
- 名称 `轻鸿新闻`，bundleName `com.liteharmony.news`，vendor `liteharmony`，versionName `1.0.4` / versionCode `1004`，作者 `豚鼠`。
- 6 页（两套静态目录）：FIT `pages/index/index`、`pages/detail/detail`、`pages/about/about`；圆屏 `pages/index_r/index_r`、`pages/detail_r/detail_r`、`pages/about_r/about_r`。
- 9 栏目：中国新闻网 RSS 8 个（要闻/国内/国际/财经/体育/文化/健康/教育）+ 知乎日报公开 API（知乎）。
- 设计依据 `apple-watchos-litewearable-design` Skill（FIT 令牌）+ 轻鸿股票圆屏适配经验（466 基准、400/300 逻辑列、角落圆钮/底部渐隐）；规格见 `docs/design-spec.md`，当前验收见 `docs/v1.0.4.md`，历史见 `docs/v1.0.0.md` / `docs/v1.0.1.md` / `docs/v1.0.2.md`。

## 构建与测试
```powershell
# 完整流程：smoke → hvigor release → 原始 HAP 校验 → pack-app → verify-build
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1
# 仅冒烟（当前 873/873）
node tools\smoke.js
# 无头抓帧（默认 -Count 2；圆屏 466、FIT 408×480）
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\run-headless.ps1 -Shape circle -W 466 -H 466 -Page pages/index_r/index_r -Inject <state.js> -Out frames\sim-round-home.jpg
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\run-headless.ps1 -Shape rect -W 408 -H 480 -Page pages/index/index -Inject <state.js> -Out frames\sim-home.jpg
```
- 构建依赖 DevEco Studio 自带环境（`tools/deveco-env.ps1` 探测）；`tools/build.cmd` 必须保持纯 ASCII。
- 产物：`dist/unsigned/轻鸿新闻-v1.0.4-unsigned-final.{hap,app}`，当前 HAP 91,382 B / APP 83,626 B（哈希见 README）；6 页 JS 最大 47,628 B（`detail_r.js`，距 48KB 上限余量约 1.5KB，改详情逻辑前先看页包体积！均 <48KB 且 `.bc` 转换通过）。
- 签署/安装见 `docs/install.md`；未签名包不能直接装，需自行签名。

## 架构
- `common/layout.js`：形态判定（纯 ES5 零正则）。窗口宽高优先（`abs(w-h)<=2` 判圆屏，明显长方判方屏）；无宽高依次 `screenShape`、型号含 GT/FIT 兜底；600ms 看门狗回退 FIT；缓存 `globalThis.__nsLayoutProfile`；导出 `init/get/classify/geometry/isRound/_reset`。
- `common/nav.js`：`target/go` 按 `Layout.isRound()` 映射 FIT/圆屏三页，`router.replace`。
- 页面首帧门控：FIT 三页 HML 以 `<stack class="stage" if="{{ready}}">` 包住主体，`data.ready=false`，`onInit` 调 `Layout.init`；FIT `index.js` 若 `profile.round` 则 `Nav.go(Nav.HOME)` 重定向到 `index_r`（本页不 ready）。圆屏页面直接在 `Layout.init` 回调后 `ready=true`。
- 首页/详情/关于逻辑两端同源，圆屏页是独立 CSS 目录与独立 JS（常量/几何按圆屏）：
  - `index_r`：列表 `(63,116,340×240)` 行 112 / 卡片 340×100 r20；标题 f24/29 宽304；来源 f20/26；shader 466×32 top324；顶栏圆钮 68×68@(96,48)/(302,48)，标题居中 f32/44；九宫格 cell 100×80 r22，JS `left=73+110*col, top=116+92*row`，底注 left93 top390 f18/24；state-box `(83,118,300×220)`，toast left97 top338 w272 h44。
  - `detail_r`：nav 同首页；article-list `(83,128,300×280)`；shader 466×32 top376 **仅 `if="{{done}}"` 显示**（错误重试态不显示）；标题 f30/40 宽300 top33；kicker f21/28；meta f21/28；摘要卡宽300 r18；正文 f26/38 宽300；loading f24/32；error f22/32 宽300 橙色；retry-btn 240×64 r32；missing-box `(83,150,300×210)`，按钮 260×68 r34。
  - `about_r`：nav 同上；开关行 label `(83,112)` + 胶囊 78×52 r26（seg-on left222 / seg-off left308）；来源卡 `(83,176,300×112)` r20；版本 f18 top298、作者 top320、声明 f16 top344/366；版本行 `轻鸿新闻 v1.0.4 (1004)`。
- FIT 页面几何保持 1.0.0/1.0.1 设计规范未动（仅加 `.stage` 与 ready 门控）。
- `common/` 其余：`sources.js` 栏目配置；`feed.js` 列表解析；`article.js` 正文/标题提取 + `buildRows`；`util.js` 纯 ES5 文本工具；`net.js` 自适应 `@system.fetch` 封装（慢速档：API<24/圆屏/未知→列表 45s、正文 60s、5s 慢提示、正文 Range 48KB、字符上限 40K/60K；快速档 API≥24→15s/20s、Range 64KB、上限 80K/120K；观测到慢请求后本页后续自动转慢档；`request(url, callbacks, {kind, range, maxChars, timeoutMs})` 并兼容旧数字超时）；`session.js` 内存状态；`store.js` 严格限长 storage；`fsq.js`（`@system.file` 全局串行队列）/ `fcache_feed.js`（首页 12 条分片 + act 写）/ `fcache_body.js`（正文 20 槽环形 + idx + act 读）；`swipe.js/crown.js/screen.js`。
- 存储（双层）：`@system.storage` 保持极轻——首页只写 `ns_home` 栏目 id；跨页交接 `nsA0`（紧凑串 `kindFlag|catId|timeText|link`，每块 <128B）+ `ns_t0`（标题 ≤120B）；`ns_keep_on` 存 `'1'/'0'`；读 600ms / 写 400ms 超时回退。
- `@system.file` 本地缓存（v1.0.4，目录 `internal://app/nc`，纯沙箱无需新增权限）：
  - **首页**：联网成功 `Store.saveHome` 后异步 `FcacheFeed.saveFeed(cat, items)`（只取前 12 条，字段裁剪 title≤64 / link≤180 / summary≤140 / timeText≤20 / source≤12 字；JSON 按 3460B 分片最多 4 片写到 `f<catId>.0..3`，超过 4 片直接拒绝不写；`total<4` 时多写一片 `''` 空串覆盖旧尾片作终止标记，固定文件名永不产生孤儿文件）。冷启动或切栏目时内存 `cache[cat.id]` 为空则 `hydrateFeed` → `loadFeed` 读回，以 `{at:0, loaded:true}` 写入内存缓存并调 `applyHomeState()`（回调守卫只校验当前栏目和 entry 一致，**不要加 `that._active` 条件**，否则 onInit 内同步完成时会漏渲染——本轮已修过此 bug）。网络失败 `fetchFailed` 保留缓存行并 toast `刷新失败 · 显示缓存`。
  - **点击交接**：`onOpen` 在 `Store.saveActive` 成功后调 `FcacheFeed.saveActiveMeta(rec)` 写 `act`（`{l: link≤180, s: summary≤220}`）再 `Nav.go`；带 1000ms `setTimeout` + `navigated` 单次守卫防文件服务卡死。
  - **详情**：`bootContent()` 统一首次正文入口（`_cacheTried` 保证只查一次缓存）：先 `FcacheBody.loadBody(link)`，命中（且 `obj.u === link` 完全一致防哈希碰撞串文）直接用 `paras` 渲染并设 `footText = '来源：' + source + ' · 本地缓存'`、0 次 fetch；未命中调 `startFetch()`；在线成功 `finishRows` 后 `FcacheBody.saveBody` 写正文槽（`paras.join('\n')` 截 ≤15000 UTF-8B）+ `idx`（`{r, m:[[hash8,slot]]}`，DJB2-xor hash，commit-last 先写正文片再写 `idx`，20 槽环形复用旧槽下标，超 20 篇自动覆盖最旧槽）。`onRetry` 仍直走 `startFetch()`。`hydrateSummary()` 通过 `loadActiveMeta` 读 `act` 补全 `summary`（链接须与当前 `rec.link` 一致）。
  - **拆模块原因**：首页与详情分别 import `fcache_feed.js` / `fcache_body.js`（共享 `fsq.js` 只打包一次），避免把两侧逻辑塞进同一文件推高页包到 48KB 线；`about` 两页不 import 缓存模块（smoke 有断言）。
- 图标/资源：`tools/gen_assets.py` 生成应用与线性图标；`common/shader.png` FIT 408×48（圆屏 CSS 拉伸为 466×32 使用）。
- 夹具：`tools/fixtures/` 12 个真实响应，smoke 直接读取。

## 平台硬约束（改动前必读）
- **API 基线 10**：`build-profile.json5` 的 `targetSdkVersion`/`compatibleSdkVersion` = `"4.0.0(10)"`（本地文件被 gitignore；源码 ZIP 直接包含它，Git 仓库另提供无签名模板的 `build-profile.template.json5` 供克隆后复制）；`entry/src/main/config.json` 的 `apiVersion.compatible/target` = `40000010`。编码规律：`4.0.0(10)`→`40000010`、`6.0.0(20)`→`60000020`、`6.1.0(23)`→`60100023`。改动后必须跑 `verify-build.ps1`（校验 HAP 内 `config.json` 为 40000010）。
- **`@system.storage` 单键值必须 <128 字节（UTF-8），key ≤32 字符且禁用 `\/"*+,:;<=>?[]|`**：禁止把完整文章/列表 JSON 写入 storage；`smoke.js` 的 storage mock 严格拒绝非法键值与 ≥128B 值。
- **真机多页不共享 `globalThis` 内存**：端到端测试必须 `freshState()` 模拟详情独立 VM，仅通过 storage 交接。
- **纯 ES5，零正则字面量**：ACELite 遇 `/.../` 会整页 `Eval JS file failed` → 黑屏；`String.prototype.trim` 手写；`check-lite-compat.js` 在 smoke 与 verify-build 中扫描源码和最终 HAP 内 JS。
- **单页 JS < 48KB 且原始 HAP 需有同名 `.bc`**：`build.ps1` 强制校验；`pack-app.ps1` 做 BIN-only（移页面 PNG 与 `.bc`，保留 `.png.bin`）；`verify-build.ps1` 校验 21 条目 / 0 PNG / 0 `.bc` / 6 页 / API10 / rect+circle / 408*480+466*466 / versionCode 1004。
- **文字控件居中**：`<stack>` 背景 + 绝对定位 `<text>`，`top=(容器高−行高)/2`，`text-align:center`；禁止 div flex / 整高 line-height（smoke 有断言）。
- **Lite `<text>` 手写折行**：正文/标题/摘要按宽度 `Util.wrapText` 显式折行并精确计算块高；FIT 正文 30/42 宽 352、摘要 28/38 宽 316；圆屏正文 26/38 宽 300、摘要 24/34 宽 268。修改字号/宽度同步 smoke 与 `detail_r` 常量。
- **双形态过滤**：`distroFilter.screenShape=[rect,circle]`、`screenWindow=[408*480,466*466]`；圆屏只支持 466（不含 454/390）；几何写死在各自页面静态 CSS。
- **`@system.file` 官方数据量门槛（严格遵守，smoke mock 强制校验）**：`readText` 固定 `encoding:'UTF-8', length:4000`（官方默认 4096、>4096 报 `fail code=302`），从不传 `position`（避免分片随机读超限）；`writeText` 固定 `encoding:'UTF-8', append:false` 覆盖写，单文件 UTF-8 ≤3500B（超限本地直接 `cb(false)` 拒绝，绝不发给原生）；URI 必须以 `internal://app/` 开头、长度 ≤128（本项目实测最长 28 字符）且相对路径不含 `\"*+,:;<=>?[]|` 及控制字符；`lastModifiedTime` 在 liteWearable 恒为 0，缓存时间只写在文件内容里。
- **`@system.file` 严格串行（只准串行读写）**：全局唯一 FIFO 队列（`jobs`/`jobBusy` 在 `fsq.js` 模块作用域单例），一个任务（多片文档）未结束绝不允许下一个任务插队（首页/详情/act/idx 共用同一队列），在飞原生调用恒 ≤1；真机异步原生回调返回后必须隔 `GAP_MS=16`ms `setTimeout` 宏任务再续跑下一步，**绝不在原生文件回调栈内重入**（1.0.4 模拟器实测：回调栈内连续 `mkdir→write→read` 第三次回调直接丢失）；每次原生调用带看门狗（读 2000ms / 写 2200ms / mkdir 800ms）+ 任务级总超时（feed 8000ms / body 写 10000ms 读 9000ms / act 写 1400ms 读 3000ms），超时或结束置 `ctx.dead=true` 截断后续步骤。
- **模拟器注意**：工作目录必须 `...\liteWearable\bin`；`run-headless.ps1` 默认 `-Count 2`（首帧 blank；入口重定向也用 `-Count 2`，会得到与 `index_r` 相同的圆屏帧）；脚本固定 `-bn com.liteharmony.news -sd 160 -hs 524288`。覆盖层抓帧需将临时 staging `index_r.js` 的 `showCats:false` 改 `true` 重压临时 HAP，**不改交付 HAP**。``@system.fetch` 在无头模拟器行为依网络而定，且独立无头模式不驱动 `setTimeout`；`requireNative` 只能拿到**当前页面 bundle 已 import 注册的原生模块**（且必须带 `system.` 前缀：实测 `system.storage`/`system.device`/`system.file` 可用，`fetch`/`device` 裸名返回 undefined，`system.fetch` 在模拟器不通过 requireNative 暴露）。测试离线缓存分支可在 staging 中用 `system.storage.get` 原生回调异步投递 mock 结果（不要用同步 cb——同步 cb 在 `onInit`/`applyArticle` 里会因 `_active=false` 被 `bootContent` 守卫跳过），绝不用 `requireNative("fetch")` 包裹桩。

## 已知边界
- 正文仅纯文本，不渲染图片/视频；以图片视频为主的文章可能提示“未提取到更多正文”。
- 来源公开接口若格式/网络变化会导致拉取失败；同页已有内存缓存时保留旧列表并 toast，无缓存显示失败+重试。
- 跨页 `storage` 仍只恢复当前文章链接/栏目/时间与短标题；摘要在 `act` 文件缓存中按链接匹配恢复。
- 1.0.4 已通过 873 项冒烟（含 112 项文件缓存串行/门槛/容量专项）、release 构建（6/6 `.bc` 转换成功）与无头模拟器 15 张抓帧（含离线列表+toast、离线正文+“本地缓存”尾注）；真机（断网冷启动读缓存列表/正文、未缓存正文离线摘要与提示、慢闪存下 IO 串行不卡 UI、`act` 1000ms 兜底、GT 圆屏与 FIT 自签安装）待用户自签后复验。
- 1.0.3 详情页：首次正文请求 `{kind:'article', range:true}`；若响应 `meta.partial||meta.truncated` 且未提取到正文，或 HTTP 400/416，自动回退一次 `startFetch(true)`（`range:false, maxChars:160000`）；加载文案绑定 `loadingNote`，慢速回调切换为“网络较慢，仍在加载…”。
- 版本变更同步：`AppScope/app.json5`、`entry/src/main/config.json`、`pages/about/about.js` 与 `pages/about_r/about_r.js` `versionText`、`tools/smoke.js`、`tools/verify-build.ps1`、README/文档。每次内容变更必须升 versionCode，避免同号覆盖安装异常。