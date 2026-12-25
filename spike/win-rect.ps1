# 开一个导出的游戏，报告窗口落在哪、有没有露在屏幕外，然后关掉它。用法：powershell -File spike/win-rect.ps1 游戏.exe [次数] [启动参数]
param([string]$exe, [int]$times = 1, [string]$more = '')
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public class KrcWin {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out R r, int n);
  public struct R { public int L, T, Rt, B; }
}
'@
[void][KrcWin]::SetProcessDPIAware()
for ($k = 0; $k -lt $times; $k++) {
  $p = if ($more) { Start-Process -FilePath $exe -ArgumentList $more -PassThru } else { Start-Process -FilePath $exe -PassThru }
  $last = ''
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    $p.Refresh()
    if ($p.HasExited) { break }
    if ($p.MainWindowHandle -eq 0) { continue }
    $r = New-Object KrcWin+R
    [void][KrcWin]::DwmGetWindowAttribute($p.MainWindowHandle, 9, [ref]$r, 16)
    $now = "$($r.L),$($r.T) $($r.Rt - $r.L)x$($r.B - $r.T)"
    if ($now -ne $last) { Write-Output ("{0,5} 毫秒  {1}" -f (($i + 1) * 250), $now); $last = $now }
  }
  if (-not $p.HasExited) { $p.CloseMainWindow() | Out-Null; if (-not $p.WaitForExit(4000)) { Stop-Process -Id $p.Id -Force } }
  $s = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $inside = $r.L -ge $s.Left -and $r.T -ge $s.Top -and $r.Rt -le $s.Right -and $r.B -le $s.Bottom
  Write-Output ("{0}  可用屏幕 {1}x{2}" -f $(if ($inside) { '通过 窗口整个在屏幕里' } else { '不通过 窗口有一部分在屏幕外' }), $s.Width, $s.Height)
}
