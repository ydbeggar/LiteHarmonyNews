# 签名与安装说明：轻鸿新闻 v1.0.4 (1004)

## 1. 交付产物

| 文件 | 大小 | SHA256 | 说明 |
|---|---:|---|---|
| `轻鸿新闻-v1.0.4-unsigned-final.hap` | 91,382 B | `930855599A6F9F3C5DA63B3D21EE452C76CB23128C88FC9983EF1099616B822E` | BIN-only HAP（21 条目、0 PNG、0 `.bc`） |
| `轻鸿新闻-v1.0.4-unsigned-final.app` | 83,626 B | `C1B33DCB06DCFA1C694AEED2BC236AEB44809A4657E8B772A321EF31379BB321` | 组装 `.app`（未签名） |
| `应用图标.png` | 49,578 B | `45237E13B89161D72F6686E1D8015A99FEFC64F2CDDAA62DCBC7F9F87FDD7666` | 1024×1024 RGBA 发布图标（沿用 1.0.0） |

应用标识：

- 显示名：`轻鸿新闻`
- 包名：`com.liteharmony.news`
- vendor：`liteharmony`
- 版本：`1.0.4` / versionCode `1004`
- API 基线：API 10（`4.0.0(10)`，compatible/target `40000010`）
- 设备过滤：`liteWearable`、`rect` + `circle`、`408*480` + `466*466`
- 权限：`ohos.permission.INTERNET`（本地缓存写入应用私有沙箱 `internal://app/nc`，无需额外存储权限）

## 2. 为什么不能直接安装

交付包为 **未签名** 产物，安装前必须使用开发者自己的证书与 profile 签名。签名 profile 中的 `bundle-name` 必须为 `com.liteharmony.news`，且需要包含目标手表的 UDID。

如果之前安装过同包名 `com.liteharmony.news` 的旧版（1.0.0 / 1.0.1 / 1.0.2 / 1.0.3，versionCode 1000/1001/1002/1003），可直接覆盖安装本版（1004）；如覆盖安装失败，请先卸载旧版再安装。包名与轻鸿浏览器（`com.example.litewearbrowser`）、轻鸿股票（`com.liteharmony.stocks`）不同，不会相互覆盖。

## 3. 签名方式

### 方式 A：DevEco Studio 自动签名（推荐）

1. 用 DevEco Studio 打开工程目录 `LiteHarmonyNews`。
2. 进入 **File → Project Structure → Signing Configs**，勾选自动生成签名，登录华为开发者账号并为目标手表生成调试/发布 profile。
3. 选择 release 构建或直接运行到已连接的手表；DevEco 会自动生成签名 HAP。若使用命令行签名，可用下面的 `hap-sign-tool.jar`。

### 方式 B：使用 `hap-sign-tool.jar` 命令行签名

本机 DevEco Studio 自带工具路径：

```text
C:\Program Files\Huawei\DevEco Studio\sdk\default\openharmony\toolchains\lib\hap-sign-tool.jar
```

使用前请把尖括号内容替换为你自己的证书、profile、密钥库与密码（不同版本工具参数可能略有差异，可用 `-h` 查看当前帮助）：

```powershell
$java = 'C:\Program Files\Huawei\DevEco Studio\jbr\bin\java.exe'
$tool = 'C:\Program Files\Huawei\DevEco Studio\sdk\default\openharmony\toolchains\lib\hap-sign-tool.jar'
& $java -jar $tool sign-app `
  -mode localSign `
  -signAlg SHA256withECDSA `
  -keyAlias "<your-key-alias>" `
  -keyPwd "<your-key-password>" `
  -keystoreFile "<your-keystore.p12>" `
  -keystorePwd "<your-keystore-password>" `
  -appCertFile "<your-app-cert.cer>" `
  -profileFile "<your-profile.p7b>" `
  -inFile "dist\unsigned\轻鸿新闻-v1.0.4-unsigned-final.hap" `
  -outFile "轻鸿新闻-v1.0.4-signed.hap"
```

如果使用 `.app` 安装流程，请用同一套证书/profile 在 DevEco 或现有 `.app` 签名工具中完成签名；`.app` 与 `.hap` 二选一安装即可，不要混装版本号相同但内容不同的包。

## 4. 安装与首次验证

1. 通过 DevEco Studio 运行到手表，或将自行签名的 `.app` / `.hap` 按常用方式安装到 FIT 5 Pro（408×480）或 GT 系列圆屏（466×466）。
2. 首次打开应看到（首次全新安装尚无本地缓存，需先联网成功一次）：
   - FIT：顶部标题“要闻”，左上九宫格圆钮、右上刷新圆钮，列表卡片两行标题 + 来源/时间；
   - 圆屏：标题居中、顶部左右各一个 68×68 圆钮，列表卡片居中 340×100，底部有渐隐提示；入口页自动切到圆屏首页。
   - 联网成功后显示新闻卡片列表；无网络时显示加载失败与“重新加载”。
3. 点按左上网格进入“栏目”覆盖层：FIT 为全屏 3×3；圆屏九宫格居中且全部落在圆内，当前“要闻”为蓝色高亮；点选“知乎”等栏目可切换。
4. 点按任意新闻进入详情页：应先看到非空标题与正文加载态，不应出现“文章已失效”；正文加载成功后标题/meta/正文完整显示且无行首标点，标题刷新为页面完整标题；右滑或点左上返回首页。
5. 点右上刷新，观察 toast“正在刷新…”与“已更新 · N 条”；断网刷新应保留缓存并提示“刷新失败 · 显示缓存”。
6. 进入“关于”，可切换屏幕常亮、查看版本 `轻鸿新闻 v1.0.4 (1004)` 与作者“豚鼠”。
7. **离线本地缓存验收（v1.0.4 核心）**：先联网浏览 1–2 个栏目并点开若干篇文章阅读全文 → 断开手表网络（或关闭网络后重启手表）→ **彻底结束后台进程再冷启动应用**：应直接显示上次缓存栏目的本地新闻（最多 12 条）并短暂弹出“刷新失败 · 显示缓存”；点按**已阅读过全文**的文章应离线直接显示全文且尾注为“来源：xxx · 本地缓存”；点按未读过正文的文章应显示标题/本地缓存摘要与“全文加载失败”提示及“重新加载”按钮。

## 5. 常见问题

- **安装失败**：确认 profile 包名为 `com.liteharmony.news`、包含手表 UDID、证书未过期；本版 versionCode 已升到 `1004`（避免同号覆盖不同内容）。如仍覆盖安装失败，请先卸载旧版再装。若设备系统版本过旧或分发工具不识别 `4.0.0(10)` 基线，请确认 HAP 内 `config.json` API 为 `40000010`（构建脚本已校验）。
- **圆屏能否安装**：1.0.2 起的 `distroFilter` 包含 `circle` + `466*466`，GT 466×466 圆屏可匹配；454×454、390×390 未包含在本版过滤范围内。
- **首页一直加载或“加载失败”**：确认手表已联网且能访问 `www.chinanews.com.cn` / `news-at.zhihu.com`；点击“重新加载”重试。若只是刷新失败且有缓存，列表会继续显示旧新闻并弹出 toast。API10 等 fetch 较慢的设备加载超过约 5 秒会显示“网络较慢，仍在加载…”，请继续等待（列表最长 45 秒、正文最长 60 秒）。
- **点击文章显示“文章已失效”**：1.0.0 因 `@system.storage` 单键值超过 128 字节导致真机写入失败；1.0.1 起改为短记录交接并等待写入成功后再跳转。请确认安装的是 `v1.0.4 (1004)`；若依旧出现请卸载旧版后重装并反馈。
- **正文提示“未提取到更多正文”**：该报道可能以图片/视频为主，或来源页面结构变化；属于正文纯文本提取的已知边界。
- **版本与声明**：新闻内容版权归原作者及来源所有；应用仅供个人阅读，不构成任何建议。