<p align="center">
  <img src="docs/images/icon.png" width="128" alt="轻鸿新闻图标">
</p>

<h1 align="center">轻鸿新闻 · LiteHarmonyNews</h1>

<p align="center">
面向 <b>HUAWEI WATCH FIT 5 Pro</b>（408×480 方屏）的纯 JS <code>liteWearable</code> 手表新闻应用：<br>
9 个新闻栏目分类、点按查看正文全文、栏目网格与左右滑动切换、轻量本地存储与屏幕常亮。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.1%20(1001)-0091FF" alt="version">
  <img src="https://img.shields.io/badge/HarmonyOS-liteWearable-30D158" alt="liteWearable">
  <img src="https://img.shields.io/badge/device-FIT%20408%C3%97480-FF4245" alt="device">
  <img src="https://img.shields.io/badge/license-personal%20project-lightgrey" alt="personal project">
</p>

## 界面预览

| 新闻首页（要闻） | 栏目分类（3×3 网格） | 关于页 | 刷新失败保留缓存提示 |
| :---: | :---: | :---: | :---: |
| ![新闻首页](docs/images/home.jpg) | ![栏目分类](docs/images/cats.jpg) | ![关于页](docs/images/about.jpg) | ![Toast](docs/images/toast.jpg) |
| 两行标题 + 来源时间，底部渐隐 | 9 个栏目，当前栏目蓝色高亮 | 常亮开关、来源、版本与作者 | “刷新失败 · 显示缓存” |

| 中新网详情 | 知乎日报详情 | 空结果状态 | 详情失败/重试 |
| :---: | :---: | :---: | :---: |
| ![中新网详情](docs/images/detail-cn.jpg) | ![知乎详情](docs/images/detail-zhihu.jpg) | ![空结果](docs/images/home-empty.jpg) | ![详情失败](docs/images/detail-error.jpg) |
| 标题/meta/正文按宽度显式折行 | 避头尾：“…脊兽” / “吧。” | “暂无新闻” + 重新加载 | “全文加载失败” + 重新加载 |

> 截图来自无头 LiteWearable 模拟器对 release HAP 的实际抓帧（408×480）；模拟器独立无头模式不驱动真实网络，列表与正文通过临时 staging 注入工程 `tools/fixtures/` 中保存的真实接口响应样本展示，**不修改交付包**。其余状态（栏目覆盖层、toast、空结果、失败态、失效态）使用临时 staging 状态注入验证，见 `docs/v1.0.1.md`（1.0.0 记录见 `docs/v1.0.0.md`）。

## 功能特性

- **9 个新闻栏目**：要闻、国内、国际、财经、体育、文化、健康、教育（中国新闻网 RSS 8 个栏目）+ 知乎（知乎日报公开 API）。
- **新闻首页**：两行标题（28/34）、来源与时间（23/29）；原生 `list` 滚动与表冠聚焦；顶部 70×70 圆钮打开栏目网格 / 手动刷新；列表左右滑动循环切换栏目（550ms 去重）。
- **栏目分类覆盖层**：3×3 网格，112×92 r24 栏目格，当前栏目 `#0091FF` 蓝色高亮；左上返回、右上进入关于页；底部提示“点按选择栏目 · 左右滑动切换”。
- **新闻详情**：点击任意卡片进入详情页，按来源提取正文纯文本（中新网去标签/脚本/广告并按段落整理；知乎日报取 `body` 文本），标题/meta/正文全部按宽度显式折行；正文成功后还会从页面 `<h1>`/`<title>` 或知乎 JSON `title` 提取真实标题覆盖短标题预览；支持 60 字长段落自动分块（每块 ≤106 字）、`来源：xxx · 全文完` 尾注、长列表表冠滚动。
- **中文排版避头尾**：Lite `<text>` 支持 `\\n`，`common/util.js` 的 `wrapText` 在 30px 正文（宽 352，每行 11 汉字）下显式折行：闭合标点不落行首（“哎，说个不一样的脊兽” / “吧。”），开启标点不落行尾，英文/数字整词尽量不拆；列表两行标题超出加省略号。
- **缓存与刷新**：列表缓存保存在当前页面内存会话（`globalThis.__nsState.cache`，60 秒新鲜度）；切栏目先展示内存缓存再后台刷新；刷新失败保留旧列表并 toast“刷新失败 · 显示缓存”；无缓存失败显示“加载失败 + 重新加载”。`@system.storage` 只持久化上次栏目 id（`ns_home`，不超过 16 字符），不再尝试写入会被真机拒绝的大 JSON。
- **跨页交接**：遵守 `@system.storage` 单键值 <128 字节限制；首页点按后将链接与元数据压成紧凑串（`kindFlag|catId|timeText|link`，夹具实测 75 字节）写入 `nsA0`（超长时自动分块 `nsA1..`），标题裁剪为 ≤120 字节的短预览写入 `ns_t0`；**等待两个键都写入成功后才跳转详情**。详情页优先内存、其次从存储恢复；正文请求成功后用页面真实标题覆盖预览。正文段落只保存在内存，不落盘。
- **状态覆盖**：首页加载/空结果/失败/缓存提示/toast；详情加载/失败重试/无正文/文章已失效；关于页屏幕常亮开关。
- **屏幕常亮**：关于页“开启/关闭”开关，调用 `@system.brightness.setKeepScreenOn`，默认开启，`ns_keep_on` 持久化。
- **关于页**：资讯来源卡（中国新闻网 RSS / 知乎日报 API）、`轻鸿新闻 v1.0.1 (1001)`、`作者：豚鼠`、两行版权与免责声明。
- **图标与资源**：蓝色圆形预裁切应用图标（92/80/92）与 4 个 80×80 白色线性图标（返回/刷新/栏目网格/信息），由 `tools/gen_assets.py` 生成；1024 发布图标由 `tools/gen_release_icon.py` 生成。

## 技术要点

- HarmonyOS **liteWearable** 纯 JS 应用（API 23+，仅 `rect 408×480`，仅深色），`distroFilter` 限定 `rect` + `408*480`，不支持圆屏。
- **三页独立页面**：`pages/index/index`（首页 + 栏目覆盖层）、`pages/detail/detail`（文章详情）、`pages/about/about`（关于/常亮设置）；所有几何写成各页面静态 CSS。
- **纯 ES5 且零正则字面量**：FIT 5 Pro 的 ACELite JS 引擎遇到 `/.../` 字面量会导致整页 `Eval JS file failed` → 黑屏；`String.prototype.trim` 也用逐字符实现替代。`tools/check-lite-compat.js` 在 smoke 与构建校验中自动扫描源码及最终 HAP 内 JS。
- **单页 JS < 48KB 约束**：`tools/build.ps1` 在打包前强制校验 3 页 JS 均 < 48KB 且 hvigor 原始产物生成同名 `.bc`；最终页面 JS 最大 35,911 B（`pages/index/index.js`）。
- **BIN-only 打包**：`tools/pack-app.ps1` 从 HAP 中移除页面 PNG 与 `.bc`（保留 `.png.bin`），`tools/verify-build.ps1` 校验 18 条目 / 0 PNG / 0 `.bc` / 3 页齐全 / Lite 兼容性。
- **动态行高列表**：详情页用单个 `list-item` 循环绑定 `blocks`（`head/sum/load/error/retry/para/foot/tail`），`style="height: {{item.h}}px;"` 动态行高，由 `wrapText` 的行数精确计算高度；真实标题到达后同步重算 `titleH/metaTop/headH` 并重建列表。
- **控件文字居中**：所有可点击文字控件统一 `<stack>` 背景 + 绝对定位 `<text>`，`top = (容器高 − 行高) / 2`，`text-align: center`；不使用 `div` flex 或整高 `line-height` 居中。
- **资讯源**：
  - 中国新闻网 RSS：`https://www.chinanews.com.cn/rss/{scroll-news,china,world,finance,sports,culture,health,edu}.xml`
  - 知乎日报：`https://news-at.zhihu.com/api/4/news/latest`，正文 `https://news-at.zhihu.com/api/4/news/{id}`
  - 文章正文：中新网文章链接（`http://` / `https://www.chinanews.com.cn/...`）抓取 HTML 并提取正文段落；解析器只用字符串扫描与手写标签状态机，不使用正则。
- **构建工具链**：DevEco Studio 26.0.1.450 / SDK 26.0.1.130 / hvigor 6.26.22；产物为未签名 `.app` / `.hap`。

## 项目结构

```text
AppScope/                         应用级配置（包名 com.liteharmony.news、名称“轻鸿新闻”、versionCode 1001、图标）
entry/src/main/
  config.json                     模块配置（1.0.1 / 1001、3 个页面、distroFilter rect / 408*480、INTERNET 权限）
  resources/                      字符串、颜色、图标资源
  js/MainAbility/
    app.js
    common/
      sources.js                  9 个栏目配置（URL/来源/解析类型）
      util.js                     纯 ES5 文本工具：trim/collapse/decodeEntities/stripTags/wrapText/shortTitle 等
      feed.js                     RSS 与知乎日报 JSON 列表解析
      article.js                  中新网 HTML 正文提取、知乎 body 提取、标题提取（h1/title/JSON title）、cleanLines、buildRows（调用 wrapText）
      net.js                      @system.fetch 封装（超时/取消/HTTP 状态）
      store.js                    @system.storage 严格限长读写（<128B；ns_home / nsA0.. / ns_t0 / ns_keep_on）与超时兜底
      session.js                  同一 VM 内存状态 globalThis.__nsState
      nav.js / swipe.js / crown.js / screen.js  路由、手势、表冠焦点、屏幕常亮
      ic_back.png / ic_refresh.png / ic_grid.png / ic_info.png / shader.png
    pages/index/                  FIT 首页 + 栏目覆盖层（HML/CSS/JS）
    pages/detail/                 FIT 文章详情（HML/CSS/JS）
    pages/about/                  FIT 关于页（HML/CSS/JS）
docs/
  design-spec.md                  设计规格（FIT 5 Pro 几何、字阶、颜色、逐屏规格、排版规则）
  install.md                      签名/安装说明
  v1.0.0.md                       1.0.0 开发、测试与模拟器验收记录（历史）
  v1.0.1.md                       1.0.1 真机文章失效根因、修复与验收记录
  images/                         README 截图与发布图标
frames/                           模拟器最终抓帧（sim-*.jpg）与图标预览（app-icon-preview.png）
tools/
  build.ps1 / build.cmd           构建入口（smoke → hvigor release → 原始 HAP 校验 → pack-app → verify-build）
  smoke.js                        冒烟测试（563 项断言，覆盖静态约束、解析、排版、严格 128B 存储 mock、三页逻辑与独立 VM 端到端）
  pack-app.ps1 / verify-build.ps1 组装未签名 .app 与产物校验
  check-lite-compat.js            Lite JS 兼容性扫描（零正则 / 纯 ES5）
  run-headless.ps1 / capture-frame.js  无头模拟器抓帧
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

- 冒烟测试：**563/563 项断言通过**（`tools/smoke.js`）；storage mock 按官方限制拒绝 key >32 字符/非法字符/值 ≥128 字节。
- 构建校验：hvigor `BUILD SUCCESSFUL`；3/3 页 JS < 48KB 且 3/3 页 `.bc` 转换成功；最终 HAP 18 条目 / 0 PNG / 0 `.bc`；Lite 兼容性扫描通过。
- 当前未签名产物（`dist/unsigned/`）：
  - `轻鸿新闻-v1.0.1-unsigned-final.hap`：**45,865 B**，SHA256 `DD7ECDC483F26722BE51FAF8F35C1F4C8AA9EC09802AF63352F7629080D21090`
  - `轻鸿新闻-v1.0.1-unsigned-final.app`：**39,288 B**，SHA256 `C8D4CDB8240854CFB8E976AEE03BC1E845E17A69813E0FBF14B8F2037A9AADB2`
  - `应用图标.png`：1024×1024，**49,578 B**，SHA256 `45237E13B89161D72F6686E1D8015A99FEFC64F2CDDAA62DCBC7F9F87FDD7666`

### 无头模拟器抓帧

```powershell
# 首页列表（注入真实要闻夹具，-Count 1）
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\run-headless.ps1 -Count 1 -Page pages/index/index -Inject <state.js> -Out frames\sim-home.jpg

# 详情页（注入真实文章正文段落）
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\run-headless.ps1 -Count 1 -Page pages/detail/detail -Inject <state.js> -Out frames\sim-detail-cn.jpg

# 关于页（默认数据）
pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File tools\run-headless.ps1 -Count 1 -Page pages/about/about -Out frames\sim-about.jpg
```

- 模拟器：`C:\Program Files\Huawei\DevEco Studio\sdk\default\hms\previewer\liteWearable\bin\Simulator.exe`（工作目录必须是 `bin`），固定 `-bn com.liteharmony.news -shape rect -sd 160 -or 408 480 -cr 408 480 -hs 524288`。
- 独立无头模式需 `-Count 1` 抓首帧；`tools/run-headless.ps1` 会把 HAP 解包到 `%TEMP%\news-stage-<Tag>`，将 `-Inject` 前置到 staging `app.js` 后启动模拟器并记录 errlines。
- 1.0.1 复抓了关于页与“紧凑交接详情”抓帧（无摘要卡），均无 JS 异常/OOM；其余界面自 1.0.0 未变。截图与状态说明见 `frames/`、`docs/v1.0.0.md` 与 `docs/v1.0.1.md`。

## 签名与安装

本仓库交付的是**未签名** `.app` / `.hap`。安装到 FIT 5 Pro 前需要使用自己的开发者证书与 profile 签名（bundleName 为 `com.liteharmony.news`），详见 [docs/install.md](docs/install.md)。未签名包不能直接安装；如果之前装过同包名的测试包，建议先卸载再安装。

## 已知边界

- 只支持 FIT 5 Pro 408×480 方屏，不包含圆屏布局。
- 正文只提取纯文本段落，不渲染新闻图片/视频；部分以图片为主的报道可能提示“未提取到更多正文，可能为图片或视频报道”。
- 中新网与知乎日报为公开接口，接口格式、反爬策略或网络环境变化可能导致列表/正文拉取失败；已有列表缓存时会保留旧列表并提示，无缓存时显示失败与重试。
- 1.0.1 的回归验证在 Node 冒烟（含严格 storage mock 与独立页面 VM 交接流程）及无头模拟器抓帧完成；**1.0.1 真机点击文章→详情→返回与真实联网仍待自行签名安装后复验**。
- 本项目为个人非商用项目；新闻内容版权归原作者及来源所有，应用仅供个人阅读，不构成任何建议。

## 版本与作者

- 版本：`轻鸿新闻 v1.0.1 (1001)`
- 包名：`com.liteharmony.news`
- 作者：豚鼠