# 签名与安装说明：轻鸿新闻 v1.0.0 (1000)

## 1. 交付产物

| 文件 | 大小 | SHA256 | 说明 |
|---|---:|---|---|
| `轻鸿新闻-v1.0.0-unsigned-final.hap` | 42,179 B | `B49E10285BA1121A87E7DA1DB6B3D4B1B9ABC7EC887259C8F50536CC70085EEA` | BIN-only HAP（18 条目、0 PNG、0 `.bc`） |
| `轻鸿新闻-v1.0.0-unsigned-final.app` | 33,375 B | `93CFD8AA0A5DCA52BE2361FB199AFF10CD4B42FFFA7097C612F1FA46BF38A39B` | 组装 `.app`（未签名） |
| `应用图标.png` | 49,578 B | `45237E13B89161D72F6686E1D8015A99FEFC64F2CDDAA62DCBC7F9F87FDD7666` | 1024×1024 RGBA 发布图标 |

应用标识：

- 显示名：`轻鸿新闻`
- 包名：`com.liteharmony.news`
- vendor：`liteharmony`
- 版本：`1.0.0` / versionCode `1000`
- 设备过滤：仅 `liteWearable`、`rect`、`408*480`
- 权限：`ohos.permission.INTERNET`

## 2. 为什么不能直接安装

交付包为 **未签名** 产物，FIT 5 Pro 安装前必须使用开发者自己的证书与 profile 签名。签名 profile 中的 `bundle-name` 必须为 `com.liteharmony.news`，且需要包含目标手表的 UDID。

如果之前安装过同包名 `com.liteharmony.news` 的测试包，建议先卸载旧版再安装；包名与轻鸿浏览器（`com.example.litewearbrowser`）、轻鸿股票（`com.liteharmony.stocks`）不同，不会相互覆盖。

## 3. 签名方式

### 方式 A：DevEco Studio 自动签名（推荐）

1. 用 DevEco Studio 打开工程目录 `LiteHarmonyNews`。
2. 进入 **File → Project Structure → Signing Configs**，勾选自动生成签名，登录华为开发者账号并为 FIT 5 Pro 生成调试/发布 profile。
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
  -inFile "dist\unsigned\轻鸿新闻-v1.0.0-unsigned-final.hap" `
  -outFile "轻鸿新闻-v1.0.0-signed.hap"
```

如果使用 `.app` 安装流程，请用同一套证书/profile 在 DevEco 或现有 `.app` 签名工具中完成签名；`.app` 与 `.hap` 二选一安装即可，不要混装不同版本号相同但内容不同的包。

## 4. 安装与首次验证

1. 通过 DevEco Studio 运行到手表，或将自行签名的 `.app` / `.hap` 按你常用的 FIT 5 Pro 安装方式安装。
2. 首次打开应看到：
   - 顶部标题“要闻”；
   - 左上九宫格圆钮（栏目）、右上刷新圆钮；
   - 加载态“正在加载 / 要闻 · 中国新闻网”；联网成功后显示新闻卡片列表。
3. 点按左上网格进入“栏目”覆盖层，应显示 9 个栏目，当前“要闻”为蓝色高亮；点选“知乎”等栏目可切换。
4. 点按任意新闻进入详情页，标题、meta 与正文段落应显示且无行首标点；右滑或点左上返回首页。
5. 点右上刷新，观察 toast“正在刷新…”与“已更新 · N 条”；断网刷新应保留缓存并提示“刷新失败 · 显示缓存”。
6. 在栏目覆盖层点右上信息按钮进入“关于”，可切换屏幕常亮、查看版本 `轻鸿新闻 v1.0.0 (1000)` 与作者“豚鼠”。

## 5. 常见问题

- **安装失败**：确认 profile 包名为 `com.liteharmony.news`、包含手表 UDID、证书未过期；更新版本后请使用新的 versionCode（当前 1000）。覆盖同包名不同内容包时建议先卸载旧版。
- **首页一直加载或“加载失败”**：确认手表已联网且能访问 `www.chinanews.com.cn` / `news-at.zhihu.com`；点击“重新加载”重试。若只是刷新失败且有缓存，列表会继续显示旧新闻并弹出 toast。
- **正文提示“未提取到更多正文”**：该报道可能以图片/视频为主，或来源页面结构变化；属于正文纯文本提取的已知边界。
- **栏目为什么没有圆屏布局**：本应用按设计规格只支持 FIT 5 Pro 408×480 方屏，`distroFilter` 限定 `rect` + `408*480`，圆屏设备不会匹配安装。
- **版本与声明**：新闻内容版权归原作者及来源所有；应用仅供个人阅读，不构成任何建议。