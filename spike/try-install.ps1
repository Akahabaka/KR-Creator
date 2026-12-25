# 真的装一遍、用一遍、再卸掉，看有没有残留。装在带空格的中文文件夹里，完事自己清理。
# 用法：powershell -ExecutionPolicy Bypass -File spike/try-install.ps1
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$root = Split-Path $PSScriptRoot
$setup = Join-Path $root 'dist\KR-Creator-0.1.0-setup.exe'
$home2 = Join-Path $root 'spike\.work\装在这里\KR Creator 作品'
$links = @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'KR Creator.lnk'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'KR Creator.lnk'))
$script:bad = 0
function Test-Step([string]$what, [bool]$good, [string]$more = '') { if (-not $good) { $script:bad++ }; Write-Output ("{0} {1} {2}" -f $(if ($good) { '通过' } else { '不通过' }), $what, $(if ($good) { '' } else { $more })) }
function Get-Entry { Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue | Where-Object { $_.GetValue('DisplayName') -like 'KR Creator*' } }
if ((Get-Entry) -or ($links | Where-Object { Test-Path -LiteralPath $_ })) { throw '这台电脑上已经装过 KR Creator，不拿它做试验' }
if (Test-Path -LiteralPath $home2) { throw "先清掉上次留下的 $home2" }
$mine = Join-Path $home2 '我的作品\剧本.txt'
New-Item -ItemType Directory -Force (Split-Path $mine) | Out-Null
Set-Content -LiteralPath $mine '不能被卸载删掉' -Encoding utf8

$t = Get-Date
Start-Process -FilePath $setup -ArgumentList "/S /D=$home2" -Wait
Write-Output ("安装用了 {0:n0} 秒" -f ((Get-Date) - $t).TotalSeconds)
$exe = Join-Path $home2 'KR Creator.exe'
Test-Step '程序装好了' (Test-Path -LiteralPath $exe)
Test-Step '引擎和模板都在' ((Test-Path -LiteralPath (Join-Path $home2 'resources\engine\krkrz.exe')) -and (Test-Path -LiteralPath (Join-Path $home2 'resources\template\startup.tjs')))
Test-Step '控制面板里能找到' ([bool](Get-Entry))
Test-Step '桌面和开始菜单有图标' (-not ($links | Where-Object { -not (Test-Path -LiteralPath $_) })) ($links -join ' ')
if (Test-Path -LiteralPath $exe) {
  $env:KRC_SLOT = 'inst'
  Write-Output '---- 用装好的软件从新建做到导出'
  & node (Join-Path $root 'spike/try-full.ts') $exe | Where-Object { $_ -match '通过|失败|\.zip' }
  Write-Output '----'
}
# 不卸载直接再装一次，等于升级：要装回原来的位置，作品不动
Start-Process -FilePath $setup -ArgumentList '/S' -Wait
Test-Step '覆盖安装装回原处' ((Test-Path -LiteralPath $exe) -and (@(Get-Entry).Count -eq 1) -and (Test-Path -LiteralPath (Join-Path $home2 'resources\app.asar')))
Test-Step '覆盖安装不动作品' ((Get-Content -LiteralPath $mine -Raw -Encoding utf8).Trim() -eq '不能被卸载删掉')
$t = Get-Date
$un = Get-ChildItem -LiteralPath $home2 -Filter 'Uninstall*.exe' | Select-Object -First 1
Start-Process -FilePath $un.FullName -ArgumentList '/S' -Wait
for ($i = 0; $i -lt 60 -and (Test-Path -LiteralPath $un.FullName); $i++) { Start-Sleep -Milliseconds 500 }
Start-Sleep 1
Write-Output ("卸载用了 {0:n0} 秒" -f ((Get-Date) - $t).TotalSeconds)
$left = @(Get-ChildItem -LiteralPath $home2 -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName.Substring($home2.Length + 1) })
Test-Step '软件的文件删干净，作品还在' (($left.Count -eq 1) -and ($left[0] -eq '我的作品\剧本.txt')) (($left | Select-Object -First 10) -join '；')
Test-Step '控制面板里的条目没了' (-not (Get-Entry))
Test-Step '图标没了' (-not ($links | Where-Object { Test-Path -LiteralPath $_ })) ($links -join ' ')
if ($script:bad -eq 0) { Remove-Item -LiteralPath (Join-Path $root 'spike\.work\装在这里') -Recurse -Force -Confirm:$false; Write-Output '全部通过' } else { Write-Output "有 $($script:bad) 项不通过" }
