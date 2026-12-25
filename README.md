<p align="center">
  <img src="docs/images/icon.png" width="128" alt="轻鸿新闻图标">
</p>

<h1 align="center">轻鸿新闻 · LiteHarmonyNews</h1>

<p align="center">
面向 <b>HUAWEI WATCH FIT 5 Pro</b>（408×480 方屏）与 <b>GT 系列 466×466 圆屏</b>的纯 JS <code>liteWearable</code> 手表新闻应用：<br>
9 个新闻栏目分类、点按查看正文全文、栏目网格与左右滑动切换、轻量本地存储与屏幕常亮。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.3%20(1003)-0091FF" alt="version">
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

> 截图来自无头 LiteWearable 模拟器对 release HAP 的实际抓帧；模拟器独立无头模式不驱动真实网络，列表与正文通过临时 staging 注入工程 `tools/fixtures/` 中保存的真实接口响应样本展示，**不修改交付包**。1.0.3 仅调整网络策略、加载提示与关于页版本号，FIT/圆屏界面布局未变；关于页截图已更新为 1.0.3 抓帧，其余界面沿用 1.0.2 已验证截图（1.0.3 无头回归字节一致）。详见 `docs/v1.0.3.md`。

## 功能特性

- **双形态适配**：FIT 5 Pro `408×480 rect` 与 GT 系列 `466×466 circle`；`distroFilter` 包含 `rect/circle` 与 `408*480、466*466`。圆屏判定吸收轻鸿股票经验：窗口宽高 1:1 判圆屏、明显长方判方屏，其次 `screenShape`，再按型号 GT/FIT 兜底，600ms 看门狗回退 FIT。
- **9 个新闻栏目**：要闻、国内、国际、财经、体育、文化、健康、教育（中国新闻网 RSS 8 个栏目）+ 知乎（知乎日报公开 API）。
- **新闻首页**：两行标题、来源与时间；原生 `list` 滚动与表冠聚焦；顶部圆钮打开栏目网格 / 手动刷新；列表左右滑动循环切换栏目（550ms 去重）。圆屏采用 400 宽逻辑布局、标题居中、双 68×68 底角圆钮、卡片 340×100 r20、列表 `(63,116,340×240)`、底部 `466×32` 渐隐。
- **栏目分类覆盖层**：3×3 网格，当前栏目 `#0091FF` 蓝色高亮；左上返回、右上进入关于页；底部提示“点按选择栏目 · 左右滑动切换”。圆屏格子 100×80 r22，居中排列（列 `x=73+110*col`、行 `y=116+92*row`），底注在圆内 `y=390`。
- **新闻详情**：点击任意卡片进入详情页，按来源提取正文纯文本；标题/meta/正文按宽度显式折行；正文成功后从页面 `<h1>`/`<title>` 或知乎 JSON `title` 提取真实标题覆盖短标题预览；长段落自动分块、尾注“来源：xxx · 全文完”。FIT 正文 30/42 宽 352；圆屏正文 26/38 宽 300，返回圆钮 68×68、导航标题 f28、列表 `(83,128,300×280)`、底部渐隐仅在正文完成后显示（不遮挡错误重试钮）。
- **中文排版避头尾**：`common/util.js` 的 `wrapText` 显式折行：闭合标点不落行首、开启标点不落行尾、英文/数字整词尽量不拆；列表标题超出加省略号。
- **缓存与刷新**：列表缓存保存在当前页面内存会话（`globalThis.__nsState.cache`，60 秒新鲜度）；刷新失败保留旧列表并 toast“刷新失败 · 显示缓存”；无缓存失败显示“加载失败 + 重新加载”。`@system.storage` 只持久化短数据（`ns_home`、`nsA0..`、`ns_t0`、`ns_keep_on`）。
- **跨页交接**：遵守 `@system.storage` 单键值 <128 字节限制；首页将链接与元数据压成紧凑串写入 `nsA0`（超长自动分块 `nsA1..`），标题裁剪 ≤120 字节写入 `ns_t0`；等待写入成功后才跳转。圆屏与方屏共用同一套交接键。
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
- **单页 JS < 48KB 约束**：`tools/build.ps1` 在打包前强制校验 6 页 JS 均 < 48KB 且 hvigor 原始产物生成同名 `.bc`；最大页面 JS 40,886 B（`pages/detail/detail.js` 或圆屏详情）。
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
AppScope/                         应用级配置（包名 com.liteharmony.news、名称“轻鸿新闻”、versionCode 1003、图标）
entry/src/main/
  config.json                     模块配置（1.0.3 / 1003、API 40000010、6 个页面、distroFilter rect+circle / 408*480+466*466）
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
  images/                         README 截图（FIT + 圆屏）与发布图标
frames/                           模拟器最终抓帧（sim-*.jpg / sim-round-*.jpg）与图标预览
tools/
  build.ps1 / build.cmd           构建入口（smoke → hvigor release → 原始 HAP 校验 → pack-app → verify-build）
  smoke.js                        冒烟测试（761 项断言，含 Layout/Nav/圆屏页面/E2E/API10/低性能网络策略）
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

- 冒烟测试：**761/761 项断言通过**（`tools/smoke.js`）；含 Layout 判定、Nav 圆屏映射、圆屏页面静态约束与逻辑/E2E、版本/API/distroFilter/6 页断言、Lite 兼容扫描、严格 storage mock，以及慢速档超时/Range/截断/慢速提示/动态慢档与详情全量回退用例。
- 构建校验：hvigor `BUILD SUCCESSFUL`；6/6 页 JS < 48KB 且 6/6 页 `.bc` 转换成功（最大 40,886 B）；最终 HAP 21 条目 / 0 PNG / 0 `.bc`；Lite 兼容性检查通过（7 个 JS 文件）。
- 当前未签名产物（`dist/unsigned/`）：
  - `轻鸿新闻-v1.0.3-unsigned-final.hap`：**84,347 B**，SHA256 `26521E8478E8455EAF362FA9FC009A9FEFC320A3306FB8BE97C53D2C7B19884F`
  - `轻鸿新闻-v1.0.3-unsigned-final.app`：**74,634 B**，SHA256 `F5C60A45C153397776AA1D2BCBD356013485944FEF74DAB4DBB1060B3627230F`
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
- 1.0.3 无头回归抓帧覆盖：FIT 首页/详情/关于、圆屏首页/详情/关于、圆屏入口重定向；首页/详情字节与 1.0.2 一致，关于页显示 `轻鸿新闻 v1.0.3 (1003)`，全部 `errlines=0`、无 JS 异常/OOM。其余圆屏状态页沿用 1.0.2 已验证抓帧。详见 `docs/v1.0.3.md`。

## 签名与安装

本仓库交付的是**未签名** `.app` / `.hap`。安装前需要使用自己的开发者证书与 profile 签名（bundleName 为 `com.liteharmony.news`），详见 [docs/install.md](docs/install.md)。未签名包不能直接安装；本版 versionCode 为 `1003`，如覆盖安装失败，建议先卸载旧版再安装。

## 已知边界

- 圆屏仅支持 **466×466**（GT 系列），未覆盖 454×454 / 390×390；其它尺寸或非方形屏幕未适配。
- 圆屏列表/详情采用 400px/300px 宽逻辑列，依靠 `466×32` 底部渐隐提示可滚动；圆屏小于 20px 的辅助文字在部分表型上可能偏小。
- 正文只提取纯文本段落，不渲染新闻图片/视频；以图片或视频为主的报道可能提示“未提取到更多正文，可能为图片或视频报道”。
- 中新网与知乎日报为公开接口，接口格式、反爬策略或网络环境变化可能导致列表/正文拉取失败；已有列表缓存时会保留旧列表并提示，无缓存时显示失败与重试。
- 1.0.3 的验证证据为 Node 冒烟（761 项）、无头模拟器 FIT + 466 圆屏回归抓帧与入口重定向实测；**API10 真机低性能网络下的 Range/超时/回退表现、GT 圆屏真机与 FIT 5 Pro 真机安装体验仍待自行签名后复验**。
- 本项目为个人非商用项目；新闻内容版权归原作者及来源所有，应用仅供个人阅读，不构成任何建议。

## 版本与作者

- 版本：`轻鸿新闻 v1.0.3 (1003)`
- 包名：`com.liteharmony.news`
- 作者：豚鼠