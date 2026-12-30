<p align="center">
  <img src="docs/images/icon.png" width="128" alt="轻鸿新闻图标">
</p>

<h1 align="center">轻鸿新闻 · LiteHarmonyNews</h1>

<p align="center">
面向 <b>HUAWEI WATCH FIT 5 Pro</b>（408×480 方屏）与 <b>GT 系列 466×466 圆屏</b>的纯 JS <code>liteWearable</code> 手表新闻应用：<br>
9 个新闻栏目分类、点按查看正文全文、栏目网格与左右滑动切换、`@system.file` 离线本地缓存与屏幕常亮。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.4%20(1004)-0091FF" alt="version">
  <img src="https://img.shields.io/badge/HarmonyOS-liteWearable%20API%2010-30D158" alt="liteWearable">
  <img src="https://img.shields.io/badge/device-FIT%20408%C3%97480%20%2B%20GT%20466%C3%97466-FF4245" alt="device">
  <img src="https://img.shields.io/badge/license-personal%20project-lightgrey" alt="personal project">
</p>

## 界面预览

**FIT 5 Pro 408×480 方屏**

| 新闻首页（要闻） | 栏目分类（3×3 网格） | 关于页 | 刷新失败保留缓存提示 |
| :---: | :---: | :---: | :---: |
| ![新闻首页](docs/images/home.jpg) | ![栏目分类](docs/images/cats.jpg) | ![关于页](docs/images/about.jpg) | ![Toast](docs/images/toast.jpg) |
| 两行标题 + 来源时间，底部渐隐 | 9 个栏目，当前栏目蓝色高亮 | 常亮开关、来源、版本与作者 | “刷新失败 · 显示缓存” |

| 中新网详情 | 知乎日报详情 | 空结果状态 | 详情失败/重试 |
| :---: | :---: | :---: | :---: |
| ![中新网详情](docs/images/detail-cn.jpg) | ![知乎详情](docs/images/detail-zhihu.jpg) | ![空结果](docs/images/home-empty.jpg) | ![详情失败](docs/images/detail-error.jpg) |
| 标题/meta/正文按宽度显式折行 | 避头尾：“…脊兽” / “吧。” | “暂无新闻” + 重新加载 | “全文加载失败” + 重新加载 |

**GT 系列 466×466 圆屏（新增）**

| 圆屏首页 | 圆屏栏目分类 | 圆屏新闻详情 |
| :---: | :---: | :---: |
| ![圆屏首页](docs/images/round-home.jpg) | ![圆屏栏目](docs/images/round-cats.jpg) | ![圆屏详情](docs/images/round-detail.jpg) |
| 标题居中、双圆钮、两张卡片与底部渐隐 | 3×3 居中九宫格，全部落在圆内 | 300px 正文列、底部渐隐，仅正文完成后出现 |

| 圆屏关于页 | 圆屏加载失败 | 圆屏详情失败 | 圆屏文章失效 |
| :---: | :---: | :---: | :---: |
| ![圆屏关于](docs/images/round-about.jpg) | ![圆屏失败](docs/images/round-home-error.jpg) | ![圆屏详情失败](docs/images/round-error.jpg) | ![圆屏缺失](docs/images/round-missing.jpg) |
| 常亮开关、来源卡、版本与作者 | 居中原生重试胶囊 | 错误态隐藏渐隐层，重试钮完整可见 | “文章已失效” + 返回首页 |

> 截图来自无头 LiteWearable 模拟器对 v1.0.4 release HAP 的抓帧。独立无头模式不驱动真实网络与部分定时器，列表/正文通过临时 staging 注入真实响应样本（夹具来自工程 `tools/fixtures/`）展示；离线缓存场景在 staging 中仅替换缓存读取调用的投递方式（以原生异步回调驱动页面原始缓存回调分支），**不修改交付包**。详情/首页布局与 v1.0.2/v1.0.3 保持一致，关于页、离线缓存与刷新提示截图均为 v1.0.4 新抓帧；未变化的空态/错误态沿用已验证抓帧。详见 `docs/v1.0.4.md`。

**离线本地缓存（v1.0.4 新增，@system.file 自动落盘）**

| FIT 离线缓存列表 | FIT 离线缓存正文 | 圆屏离线缓存列表 | 圆屏离线缓存正文 |
| :---: | :---: | :---: | :---: |
| ![FIT离线缓存列表](docs/images/cache-home-fit.jpg) | ![FIT离线缓存正文](docs/images/cache-body-fit.jpg) | ![圆屏离线缓存列表](docs/images/cache-home-round.jpg) | ![圆屏离线缓存正文](docs/images/cache-body-round.jpg) |
| 断网恢复 12 条 + “刷新失败 · 显示缓存” | 正文缓存直读，尾注“本地缓存”，0 次 fetch | 圆屏离线列表与底部缓存提示 | 圆屏离线正文与“本地缓存”尾注 |

## 功能特性

- **双形态适配**：FIT 5 Pro `408×480 rect` 与 GT 系列 `466×466 circle`；`distroFilter` 包含 `rect/circle` 与 `408*480、466*466`。圆屏判定吸收轻鸿股票经验：窗口宽高 1:1 判圆屏、明显长方判方屏，其次 `screenShape`，再按型号 GT/FIT 兜底，600ms 看门狗回退 FIT。
- **9 个新闻栏目**：要闻、国内、国际、财经、体育、文化、健康、教育（中国新闻网 RSS 8 个栏目）+ 知乎（知乎日报公开 API）。
- **新闻首页**：两行标题、来源与时间；原生 `list` 滚动与表冠聚焦；顶部圆钮打开栏目网格 / 手动刷新；列表左右滑动循环切换栏目（550ms 去重）。圆屏采用 400 宽逻辑布局、标题居中、双 68×68 底角圆钮、卡片 340×100 r20、列表 `(63,116,340×240)`、底部 `466×32` 渐隐。
- **栏目分类覆盖层**：3×3 网格，当前栏目 `#0091FF` 蓝色高亮；左上返回、右上进入关于页；底部提示“点按选择栏目 · 左右滑动切换”。圆屏格子 100×80 r22，居中排列（列 `x=73+110*col`、行 `y=116+92*row`），底注在圆内 `y=390`。
- **新闻详情**：点击任意卡片进入详情页，按来源提取正文纯文本；标题/meta/正文按宽度显式折行；正文成功后从页面 `<h1>`/`<title>` 或知乎 JSON `title` 提取真实标题覆盖短标题预览；长段落自动分块、尾注“来源：xxx · 全文完”。FIT 正文 30/42 宽 352；圆屏正文 26/38 宽 300，返回圆钮 68×68、导航标题 f28、列表 `(83,128,300×280)`、底部渐隐仅在正文完成后显示（不遮挡错误重试钮）。
- **中文排版避头尾**：`common/util.js` 的 `wrapText` 显式折行：闭合标点不落行首、开启标点不落行尾、英文/数字整词尽量不拆；列表标题超出加省略号。
- **缓存与刷新（双层缓存）**：内存会话缓存 `globalThis.__nsState.cache`（60 秒新鲜度）+ **`@system.file` 磁盘持久缓存（`internal://app/nc`）**。
  - **首页列表自动落盘**：每次联网拉取成功即后台自动把**当前栏目最新前 12 条**（标题 ≤64 字、链接 ≤180 字符、摘要 ≤140 字、时间 ≤20 字、来源 ≤12 字）写入 `f<catId>.0..3`（每栏目最多 4 片）；冷启动内存为空时先从 `@system.file` 恢复这 12 条立即显示，同时照常后台联网刷新（磁盘缓存时间戳以 `at:0` 入内存，不阻止联网更新）；断网刷新失败保留缓存列表并 toast“刷新失败 · 显示缓存”。
  - **正文 20 槽环形缓存**：在线成功阅读全文后自动保存正文（合并段落裁剪到 ≤15,000 UTF-8 字节，约 5,000 汉字）到 20 个固定环形槽位 `b0..b19`（每槽最多 5 片），超出 20 篇自动覆盖最旧槽位、永不产生孤儿文件；下次打开**先看本地缓存，命中则直接离线显示全文（尾注“来源：xxx · 本地缓存”、0 次网络请求）**，未命中才走网络；未缓存正文离线打开时显示标题、本地缓存摘要（经 `act` 文件交接补全）与加载失败提示和“重新加载”按钮。
  - **严格串行与官方 4KB 门槛（`common/fsq.js`）**：`readText` 固定 `length:4000`（<4096B，永不使用 `position`）；`writeText` 固定 `encoding:"UTF-8", append:false` 且单文件 ≤3,500B（分片载荷 ≤3,460B）；URI 全部位于 `internal://app/nc` 下纯 ASCII、长度 ≤28 字符（官方上限 128，无禁用字符）；全局 FIFO 单飞队列保证**同一时刻至多 1 个原生文件调用在飞、整个多片文档任务读完/写完才轮到下一任务**；每次原生异步回调后隔 **16ms 宏任务**再发下一步，绝不在文件服务回调栈内重入；每次调用带看门狗（读 2.0s / 写 2.2s / mkdir 0.8s）和任务级总超时（防挂起）。
  - **数量与容量硬上限**：文件名集合固定（9 栏目 × 4 片 = 36 个列表分片 + 1 个 `act` 摘要交接文件 + 20 槽 × 5 片 = 100 个正文分片 + 1 个 `idx` 索引文件，**理论总文件数硬上限 138 个，其中空终止片为 0 字节，实际非空文件更少**）；单片 ≤3,460B，理论绝对上限 <478KB，常态全满（9 栏目 + 20 篇正文）实测约 **169,511 B（≈165.5 KB）**。`@system.storage` 用法完全不变（仍仅短键值 `ns_home` / `nsA0..` / `ns_t0` / `ns_keep_on`），`config.json` 权限仍仅 `INTERNET`（应用私有沙箱 `internal://app` 无需额外权限）。
- **跨页交接**：遵守 `@system.storage` 单键值 <128 字节限制；首页将链接与元数据压成紧凑串写入 `nsA0`（超长自动分块 `nsA1..`），标题裁剪 ≤120 字节写入 `ns_t0`；同时在 `Store.saveActive` 成功后先把摘要写入 `@system.file` 的 `act` 文件（`{l,s}`，链接 ≤180 字、摘要 ≤220 字，供跨页独立 VM 离线恢复摘要并校验链接匹配防串文），再跳转详情；`act` 写入带 **1000ms 兜底 `setTimeout` + 单次跳转守卫**，文件服务卡死也会在 1 秒内跳转且只跳一次。圆屏与方屏共用同一套交接键。
- **极低 fetch 性能优化（1.0.3）**：针对 API10 及 fetch 较慢的手表，网络层按设备档位自适应：API<24、圆屏 GT 或未知档位进入慢速档，列表/正文超时由 15 秒放宽至 45/60 秒，等待约 5 秒后加载文案切换为“网络较慢，仍在加载…”，但不提前中止；正文请求优先携带 `Range: bytes=0-49151` 只取前 48KB，若响应被截断或缺少正文则自动回退一次全量 GET（`Range: 4xx/416` 同样回退）；响应超过字符上限立即截断并释放原始对象，降低小堆内存压力。解析侧去掉重复全量 `toLowerCase`、将正文标签扫描与实体解码改为按块扫描。API10 仍是最低 API 基线。
- **屏幕常亮**：关于页“开启/关闭”开关，调用 `@system.brightness.setKeepScreenOn`，默认开启，`ns_keep_on` 持久化；关于页显示来源、版本、作者与声明。
- **图标与资源**：蓝色圆形预裁切应用图标（92/80/92）与线性图标（返回/刷新/栏目网格/信息）；1024 发布图标沿用 1.0.0。

## 技术要点

- HarmonyOS **liteWearable** 纯 JS 应用，**API 基线 10（`4.0.0(10)`，`compatible/target=40000010`）**，仅深色；`distroFilter` 支持 `rect 408×480` 与 `circle 466×466`（不包含 454/390 圆屏，与轻鸿股票最终版一致）。
- **静态双套页面目录 + 运行时路由**：
  - FIT：`pages/index/index`、`pages/detail/detail`、`pages/about/about`；
  - 圆屏：`pages/index_r/index_r`、`pages/detail_r/detail_r`、`pages/about_r/about_r`；
  - `common/layout.js` 判定形态；`common/nav.js` 按形态映射页目录；应用入口 `pages/index/index` 检测到圆屏时首帧 `router.replace` 到 `index_r`（模拟器实测与 `index_r` 抓帧字节一致）；页面主体用 `<stack class="stage" if="{{ready}}">` 首帧门控，避免圆屏设备先按 FIT 几何渲染列表导致行高缓存错误（吸收轻鸿股票经验）。
- **纯 ES5 且零正则字面量**：ACELite JS 引擎遇到 `/.../` 字面量会导致整页 `Eval JS file failed` → 黑屏；`String.prototype.trim` 也用逐字符实现替代。`tools/check-lite-compat.js` 在 smoke 与构建校验中自动扫描 7 个 JS 源码及最终 HAP 内 JS。
- **单页 JS < 48KB 约束**：`tools/build.ps1` 在打包前强制校验 6 页 JS 均 < 48KB 且 hvigor 原始产物生成同名 `.bc`；缓存拆成首页侧（`fcache_feed.js`）与详情侧（`fcache_body.js`）按需引入，共享串行核心 `fsq.js` 由 webpack 去重只打包一次，`about` 两页不引入缓存模块；v1.0.4 最终 HAP 内最大页面 JS 为 **47,628 B**（`detail_r.js`；`index.js` 46,358 B、`index_r.js` 46,304 B、`detail.js` 47,374 B、`about.js` 24,972 B、`about_r.js` 24,674 B），6/6 页 `.bc` 转换全部成功。
- **BIN-only 打包**：`tools/pack-app.ps1` 从 HAP 中移除页面 PNG 与 `.bc`（保留 `.png.bin`），`tools/verify-build.ps1` 校验 21 条目 / 0 PNG / 0 `.bc` / 6 页齐全 / API10 / 双形态 / Lite 兼容性。
- **动态行高列表**：详情页用单个 `list-item` 循环绑定 `blocks`（`head/sum/load/error/retry/para/foot/tail`），`style="height: {{item.h}}px;"` 动态行高，由 `wrapText` 的行数精确计算；圆屏 `detail_r` 使用独立 300px 正文列常量重新构建行。
- **控件文字居中**：所有可点击文字控件统一 `<stack>` 背景 + 绝对定位 `<text>`，`top = (容器高 − 行高) / 2`，`text-align: center`（遵循 apple-watchos-litewearable-design 经验）。
- **资讯源**：
  - 中国新闻网 RSS：`https://www.chinanews.com.cn/rss/{scroll-news,china,world,finance,sports,culture,health,edu}.xml`
  - 知乎日报：`https://news-at.zhihu.com/api/4/news/latest`，正文 `https://news-at.zhihu.com/api/4/news/{id}`
  - 文章正文：中新网文章链接抓取 HTML 并提取正文段落；解析器只用字符串扫描与手写标签状态机，不使用正则。
- **构建工具链**：DevEco Studio 26.0.1.450 / SDK 26.0.1.130 / hvigor 6.26.22；产物为未签名 `.app` / `.hap`。

## 项目结构

```text
AppScope/                         应用级配置（包名 com.liteharmony.news、名称“轻鸿新闻”、versionCode 1004、图标）
entry/src/main/
  config.json                     模块配置（1.0.4 / 1004、API 40000010、6 个页面、distroFilter rect+circle / 408*480+466*466）
  resources/                      字符串、颜色、图标资源
  js/MainAbility/
    app.js
    common/
      layout.js                   形态判定（方屏/圆屏、600ms 看门狗、globalThis 缓存）
      nav.js                      按形态映射 FIT / 圆屏页面目录
      sources.js                  9 个栏目配置（URL/来源/解析类型）
      util.js                     纯 ES5 文本工具：trim/collapse/decodeEntities/stripTags/wrapText/shortTitle 等
      feed.js                     RSS 与知乎日报 JSON 列表解析
      article.js                  正文提取、标题提取、cleanLines、buildRows
      net.js                      @system.fetch 封装（慢速档自适应超时/Range/截断/慢速提示/取消/HTTP 状态）
      store.js                    @system.storage 严格限长读写（<128B）与超时兜底
      fsq.js                      @system.file 严格串行队列核心（FIFO 单飞/4KB 读门槛/3500B 写门槛/16ms 宏任务间隔/看门狗/分片覆盖与空终止片）
      fcache_feed.js              首页缓存（每栏目 12 条/≤4 片读写）+ act 摘要写
      fcache_body.js              详情缓存（20 槽环形/每槽 ≤5 片/正文 ≤15000B/commit-last 索引）+ act 摘要读
      session.js                  同一 VM 内存状态 globalThis.__nsState
      swipe.js / crown.js / screen.js  手势、表冠焦点、屏幕常亮
      shader.png / ic_*.png       渐隐与线性图标
    pages/index/                  FIT 首页 + 栏目覆盖层（含 ready 门控与圆屏重定向）
    pages/detail/                 FIT 文章详情
    pages/about/                  FIT 关于页
    pages/index_r/                466 圆屏首页 + 栏目覆盖层
    pages/detail_r/               466 圆屏文章详情
    pages/about_r/                466 圆屏关于页
docs/
  design-spec.md                  FIT + 圆屏设计规格、字阶、颜色、逐屏规格、存储约束
  install.md                      签名/安装说明
  v1.0.0.md / v1.0.1.md           历史版本记录
  v1.0.2.md                       1.0.2 圆屏适配 + API10 开发与验收记录
  v1.0.3.md                       1.0.3 API10 极低 fetch 性能设备优化记录
  v1.0.4.md                       1.0.4 @system.file 离线本地缓存与严格串行优化记录
  images/                         README 截图（FIT + 圆屏）与发布图标
frames/                           模拟器最终抓帧（sim-*.jpg / sim-round-*.jpg）与图标预览
tools/
  build.ps1 / build.cmd           构建入口（smoke → hvigor release → 原始 HAP 校验 → pack-app → verify-build）
  smoke.js                        冒烟测试（873 项断言，含 Layout/Nav/圆屏页面/E2E/API10/低性能网络/文件缓存严格串行与 4KB 门槛）
  pack-app.ps1 / verify-build.ps1 组装未签名 .app 与产物校验
  check-lite-compat.js            Lite JS 兼容性扫描（零正则 / 纯 ES5）
  run-headless.ps1 / capture-frame.js  无头模拟器抓帧（支持 -Shape/-W/-H）
  gen_assets.py / gen_release_icon.py  图标生成
  fixtures/                       12 个真实接口/文章响应夹具
  deveco-env.ps1 / build.cmd      DevEco 环境探测与 ASCII 构建入口
应用图标.png                       1024×1024 发布图标
使用说明.txt                       用户使用说明
```

## 构建与测试

环境：Windows + DevEco Studio（`tools/deveco-env.ps1` 自动探测 IDE 自带 hvigor / node / jbr / SDK）。

```powershell
# 一条命令：冒烟测试 → release hvigor 构建 → 原始 HAP 校验 → 打包 .app → verify-build
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1

# 仅冒烟测试
node tools\smoke.js

# 跳过冒烟只构建
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1 -SkipSmoke
```

- 冒烟测试：**873/873 项断言通过**（`tools/smoke.js`，较 1.0.3 新增 112 项文件缓存专项测试）；除原有全部断言外，新增覆盖：4KB 读 `302` 门槛自检、慢速异步回调严格串行（`maxInFlight=1`、零回调栈重入）、mkdir 失败容错、commit-last 索引、看门狗超时恢复与迟到回调丢弃、20 槽环形淘汰回绕（写 25 篇仅 20 槽且游标正确回绕）、哈希碰撞链接校验防串文、FIT 与圆屏冷启动离线恢复 12 条与断网 toast、`act` 链接匹配/不匹配与 1000ms 兜底跳转只跳一次、正文离线 0 次 fetch 直读全文及手动重试、全量极限容量有界。
- 构建校验：hvigor `BUILD SUCCESSFUL`（26 tasks）；6/6 页 JS < 48KB 且 6/6 页 `.bc` 转换成功（最大 47,628 B）；最终 HAP 21 条目 / 0 PNG / 0 `.bc`；Lite 兼容性检查通过；`verify-build.ps1` 全部通过（versionCode 1004、API 40000010、rect+circle、双尺寸）。
- 当前未签名产物（`dist/unsigned/`）：
  - `轻鸿新闻-v1.0.4-unsigned-final.hap`：**91,382 B**，SHA256 `930855599A6F9F3C5DA63B3D21EE452C76CB23128C88FC9983EF1099616B822E`
  - `轻鸿新闻-v1.0.4-unsigned-final.app`：**83,626 B**，SHA256 `C1B33DCB06DCFA1C694AEED2BC236AEB44809A4657E8B772A321EF31379BB321`
  - `应用图标.png`：1024×1024，**49,578 B**，SHA256 `45237E13B89161D72F6686E1D8015A99FEFC64F2CDDAA62DCBC7F9F87FDD7666`

### 无头模拟器抓帧

```powershell
# 圆屏页面（GT 466×466）
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\run-headless.ps1 -Shape circle -W 466 -H 466 -Count 2 -Page pages/index_r/index_r -Inject <state.js> -Out frames\sim-round-home.jpg

# FIT 页面（408×480）
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\run-headless.ps1 -Shape rect -W 408 -H 480 -Count 2 -Page pages/detail/detail -Inject <state.js> -Out frames\sim-detail-cn.jpg

# 圆屏入口重定向验证（实际启动页 pages/index/index）
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\run-headless.ps1 -Shape circle -W 466 -H 466 -Count 2 -Page pages/index/index -Inject <state.js> -Out frames\sim-round-entry.jpg
```

- 模拟器：`C:\Program Files\Huawei\DevEco Studio\sdk\default\hms\previewer\liteWearable\bin\Simulator.exe`（工作目录必须是 `bin`），固定 `-bn com.liteharmony.news -sd 160 -hs 524288`；`run-headless.ps1` 默认 `-Count 2`（首帧 blank，第二帧为渲染结果）。
- 独立无头模式不驱动真实网络/定时器；`@system.fetch` 会立即失败，错误/空态/加载态通过临时 staging 注入 `globalThis.__nsState` 复现，**不修改交付包**。
- **无头模拟器环境补充事实（1.0.4 实测确认）**：独立无头模式下 JS `setTimeout` 回调不驱动，而 `@system.file` 原生回调只在 WS 抓帧连入唤醒事件循环后到达；若原生文件回调栈内同步重入下一次 `readText` 会丢回调（并伴随 `LocalSocket WriteData` 报错）——这印证了 `fsq.js`“回调后隔 16ms 宏任务续跑 + 看门狗超时”在真机上的必要性。因此模拟器验收离线缓存分支时，在临时 staging 中把 `loadFeed`/`loadBody` 调用的投递改为原生 `system.storage.get` 异步回调（仅 staging 副本），驱动页面**原始未改动的缓存命中/未命中分支**渲染。
- 1.0.4 无头抓帧覆盖：FIT 首页/栏目/离线缓存列表（带 toast）/离线缓存正文（带“本地缓存”尾注）/中新网详情/知乎详情/详情失败/关于（`v1.0.4 (1004)`），圆屏首页/栏目/离线缓存列表（带 toast）/离线缓存正文（带“本地缓存”尾注）/中新网详情/详情失败/关于（`v1.0.4 (1004)`），共 15 张全部 `errlines=0`、无 JS 异常。详见 `docs/v1.0.4.md`。

## 签名与安装

本仓库交付的是**未签名** `.app` / `.hap`。安装前需要使用自己的开发者证书与 profile 签名（bundleName 为 `com.liteharmony.news`），详见 [docs/install.md](docs/install.md)。未签名包不能直接安装；本版 versionCode 为 `1004`，如覆盖安装失败，建议先卸载旧版再安装。

> 从 GitHub 克隆源码后如需命令行构建：仓库出于安全忽略含本机签名配置的 `build-profile.json5`，已提供无签名配置、含 API10 编译基线的模板 `build-profile.template.json5`，先执行 `Copy-Item build-profile.template.json5 build-profile.json5` 即可构建（或在 DevEco Studio 中配置自动签名）。

## 已知边界

- 圆屏仅支持 **466×466**（GT 系列），未覆盖 454×454 / 390×390；其它尺寸或非方形屏幕未适配。
- 圆屏列表/详情采用 400px/300px 宽逻辑列，依靠 `466×32` 底部渐隐提示可滚动；圆屏小于 20px 的辅助文字在部分表型上可能偏小。
- 正文只提取纯文本段落，不渲染新闻图片/视频；以图片或视频为主的报道可能提示“未提取到更多正文，可能为图片或视频报道”。
- 中新网与知乎日报为公开接口，接口格式、反爬策略或网络环境变化可能导致列表/正文拉取失败；已有列表缓存时会保留旧列表并提示，无缓存时显示失败与重试。
- 本地文件缓存只在联网成功拉取到新闻后才开始积累：从未联网读取过的栏目/文章离线无缓存可看；列表离线恢复固定为每栏目最多 12 条，正文离线保存为最近 20 篇（单篇 ≤15,000 UTF-8 字节正文）且只含纯文本。
- 1.0.4 的验证证据为 Node 冒烟（873 项，含严格串行/4KB 门槛 mock）、release 构建与 `.bc` 字节码转换通过、无头模拟器 15 张抓帧（含离线列表、离线缓存全文与“本地缓存”尾注、断网缓存提示）；**真机签名安装、真机断网冷启动缓存恢复、慢闪存下串行 IO 与看门狗表现、低性能 fetch 下的缓存优先体验仍待自行签名后在 FIT 5 Pro 与 GT 466 圆屏上复验**。
- 本项目为个人非商用项目；新闻内容版权归原作者及来源所有，应用仅供个人阅读，不构成任何建议。

## 版本与作者

- 版本：`轻鸿新闻 v1.0.4 (1004)`
- 包名：`com.liteharmony.news`
- 作者：豚鼠