<#
.SYNOPSIS
  构建后检查 HAP：BIN-only、6 页（FIT 方屏 + GT 圆屏）页面齐全、API10/双形态筛选校验、单页 JS 严格小于 48KB、无字节码、Lite 兼容性。
.DESCRIPTION
  由 tools/build.ps1 在 pack-app 之后调用；也可以手工：
    pwsh -File tools/verify-build.ps1
  默认目标 HAP 版本号从 entry/src/main/config.json 读取。
#>
[CmdletBinding()]
param(
  [string]$Hap = "",
  [switch]$AllowBytecode
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

if ([string]::IsNullOrWhiteSpace($Hap)) {
  $cfgPath = Join-Path $root "entry\src\main\config.json"
  $cfgText = Get-Content -Raw -Encoding UTF8 $cfgPath
  if ($cfgText -match '"name"\s*:\s*"([^"]+)"') { $vn = $Matches[1] } else { $vn = "unknown" }
  $Hap = "dist\unsigned\轻鸿新闻-v$vn-unsigned-final.hap"
}

$hapPath = if ([System.IO.Path]::IsPathRooted($Hap)) { $Hap } else { Join-Path $root $Hap }
if (-not (Test-Path $hapPath)) { throw "找不到 HAP：$hapPath" }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($hapPath)
$fail = 0
try {
  $entries = @{}
  foreach ($e in $zip.Entries) { $entries[$e.FullName] = $e.Length }

  $png = @($entries.Keys | Where-Object { $_ -match '\.(png|jpg|jpeg|bmp)$' })
  Write-Host "HAP 条目数 : $($entries.Count)"
  Write-Host "PNG 条目数 : $($png.Count)"
  if ($png.Count -gt 0) {
    Write-Host "PNG 残留：" -ForegroundColor Red
    $png | ForEach-Object { Write-Host "  $_" }
    $fail += 1
  }

  $required = @(
    'config.json',
    'pack.info',
    'assets/entry/resources.index',
    'assets/js/MainAbility/app.js',
    'assets/js/MainAbility/manifest.json',
    'assets/js/MainAbility/pages/index/index.js',
    'assets/js/MainAbility/pages/index_r/index_r.js',
    'assets/js/MainAbility/pages/detail/detail.js',
    'assets/js/MainAbility/pages/detail_r/detail_r.js',
    'assets/js/MainAbility/pages/about/about.js',
    'assets/js/MainAbility/pages/about_r/about_r.js',
    'assets/js/MainAbility/common/ic_back.png.bin',
    'assets/js/MainAbility/common/ic_refresh.png.bin',
    'assets/js/MainAbility/common/ic_grid.png.bin',
    'assets/js/MainAbility/common/ic_info.png.bin',
    'assets/js/MainAbility/common/shader.png.bin'
  )
  foreach ($r in $required) {
    if (-not $entries.ContainsKey($r)) {
      Write-Host "缺少页面或资源：$r" -ForegroundColor Red
      $fail += 1
    }
  }

  # API10 基线与 FIT/GT 双形态筛选（config.json 在 HAP 中）
  $cfgEntry = $zip.GetEntry('config.json')
  if ($null -ne $cfgEntry) {
    $cfgReader = New-Object System.IO.StreamReader($cfgEntry.Open(), [System.Text.Encoding]::UTF8)
    try { $cfgHap = $cfgReader.ReadToEnd() | ConvertFrom-Json } finally { $cfgReader.Dispose() }
    $apiC = $cfgHap.app.apiVersion.compatible
    $apiT = $cfgHap.app.apiVersion.target
    if ($apiC -ne 40000010 -or $apiT -ne 40000010) {
      Write-Host "API 基线(API20) 应为 40000010，实际 compatible=$apiC target=$apiT" -ForegroundColor Red
      $fail += 1
    }
    $shapes = @($cfgHap.module.distroFilter.screenShape.value)
    $wins = @($cfgHap.module.distroFilter.screenWindow.value)
    foreach ($need in @('rect','circle')) { if ($shapes -notcontains $need) { Write-Host "distroFilter 缺少屏幕形态：$need" -ForegroundColor Red; $fail += 1 } }
    foreach ($need in @('408*480','466*466')) { if ($wins -notcontains $need) { Write-Host "distroFilter 缺少分辨率：$need" -ForegroundColor Red; $fail += 1 } }
    if ($cfgHap.app.version.code -ne 1002) { Write-Host "versionCode 应为 1002，实际 $($cfgHap.app.version.code)" -ForegroundColor Red; $fail += 1 }
    $pagesCfg = @($cfgHap.module.js[0].pages)
    if ($pagesCfg.Count -ne 6) { Write-Host "config pages 应为 6 页，实际 $($pagesCfg.Count)" -ForegroundColor Red; $fail += 1 }
  }
  $indexEntry = $zip.GetEntry('assets/entry/resources.index')
  if ($null -eq $indexEntry) {
    Write-Host "缺少资源索引：assets/entry/resources.index" -ForegroundColor Red
    $fail += 1
  } else {
    $indexReader = New-Object System.IO.StreamReader($indexEntry.Open())
    try {
      $indexBytes = New-Object System.IO.MemoryStream
      $indexReader.BaseStream.CopyTo($indexBytes)
      $indexText = [System.Text.Encoding]::ASCII.GetString($indexBytes.ToArray())
    } finally {
      $indexReader.Dispose()
    }
    foreach ($colorName in @('start_window_background', 'page_bg', 'page_fg')) {
      if (-not $indexText.Contains($colorName)) {
        Write-Host "资源索引缺少颜色：$colorName" -ForegroundColor Red
        $fail += 1
      }
    }
  }

  # 官方错误码 34：单个 js 页面超过 48KB 会导致安装端转换 BC 失败，必须严格小于 48KB。
  $pageJs = @($entries.Keys | Where-Object { $_ -match '^assets/js/MainAbility/pages/.+\.js$' })
  if ($pageJs.Count -ne 6) {
    Write-Host "页面 JS 数量应为 6，实际 $($pageJs.Count)" -ForegroundColor Red
    $fail += 1
  }
  $over = @()
  foreach ($p in $pageJs) {
    if ($entries[$p] -ge 48KB) { $over += $p }
  }
  if ($over.Count -gt 0) {
    Write-Host "页面 JS 超过 48KB：" -ForegroundColor Red
    $over | ForEach-Object { Write-Host "  $_ ($([math]::Round($entries[$_] / 1KB, 1)) KB)" }
    $fail += 1
  }
  $maxPage = ($pageJs | ForEach-Object { $entries[$_] } | Measure-Object -Maximum).Maximum
  Write-Host ("页面 JS    : {0} 页，最大 {1:N1} KB（上限 48 KB）" -f $pageJs.Count, ($maxPage / 1KB))

  # Lite JS 引擎兼容性：最终 HAP 里的页面/公共 JS 不得含正则字面量或 ES6+ 语法
  $compatTmp = Join-Path ([System.IO.Path]::GetTempPath()) ("liteharmony-news-compat-" + [Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Force -Path $compatTmp | Out-Null
  try {
    $jsFiles = @($entries.Keys | Where-Object { $_ -match '^assets/js/MainAbility/.+\.js$' })
    foreach ($j in $jsFiles) {
      $rel = $j -replace '^assets/js/MainAbility/', ''
      $dest = Join-Path $compatTmp ($rel -replace '/', '\')
      $dir = Split-Path -Parent $dest
      if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
      $je = $zip.GetEntry($j)
      $in = $je.Open()
      $out = [System.IO.File]::Create($dest)
      try { $in.CopyTo($out) } finally { $out.Dispose(); $in.Dispose() }
    }
    $nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $nodeExe) {
      $fallbackNode = "C:\Program Files\Huawei\DevEco Studio\tools\node\node.exe"
      if (Test-Path -LiteralPath $fallbackNode) { $nodeExe = $fallbackNode }
    }
    if (-not $nodeExe) {
      Write-Host "找不到 node，无法执行 Lite JS 兼容性检查" -ForegroundColor Red
      $fail += 1
    } else {
      & $nodeExe (Join-Path $PSScriptRoot "check-lite-compat.js") $compatTmp
      if ($LASTEXITCODE -ne 0) {
        Write-Host "Lite JS 兼容性检查失败（正则字面量 / ES6 语法）" -ForegroundColor Red
        $fail += 1
      }
    }
  } finally {
    Remove-Item -LiteralPath $compatTmp -Recurse -Force -ErrorAction SilentlyContinue
  }

  $bc = @($entries.Keys | Where-Object { $_ -match '\.bc$' })
  Write-Host "字节码 .bc : $($bc.Count) 个"
  if ($AllowBytecode) {
    $bcMissing = @($pageJs | Where-Object {
      $bin = $_.Substring(0, $_.Length - 3) + '.bc'
      -not $entries.ContainsKey($bin)
    })
    Write-Host "无 .bc 的页面（信息，-AllowBytecode）：$($bcMissing.Count)"
  } elseif ($bc.Count -gt 0) {
    Write-Host "正式产物不应包含 .bc（运行时统一解析 .js）：" -ForegroundColor Red
    $bc | ForEach-Object { Write-Host "  $_ ($([math]::Round($entries[$_] / 1KB, 1)) KB)" }
    $fail += 1
  }
} finally {
  $zip.Dispose()
}

if ($fail -gt 0) {
  throw "构建检查失败（$fail 项）"
}
Write-Host "构建检查通过：BIN-only / 无字节码 / 6 页齐全 / API10 双形态 / 页面 JS < 48KB / Lite JS 无正则字面量与 ES6 语法" -ForegroundColor Green