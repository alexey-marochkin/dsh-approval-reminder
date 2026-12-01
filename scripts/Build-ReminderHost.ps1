# Собирает только компонент плагина, без запуска DSH, регистрации URI и показа баннера.
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$native=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../native')).Path
$source=(Resolve-Path -LiteralPath (Join-Path $native 'ReminderHost.cs')).Path
$fx=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319'; $md=Join-Path $env:SystemRoot 'System32\WinMetadata'
$out=Join-Path $native 'ReminderHost.exe'
$refs=@("$fx\System.Runtime.dll", "$fx\System.Runtime.WindowsRuntime.dll", "$fx\System.Runtime.InteropServices.WindowsRuntime.dll", "$md\Windows.Data.winmd", "$md\Windows.Foundation.winmd", "$md\Windows.UI.winmd") | ForEach-Object { '/r:'+$_ }
& (Join-Path $fx 'csc.exe') '/nologo' '/optimize+' '/platform:x64' '/target:winexe' '/codepage:65001' "/out:$out" @refs $source
if($LASTEXITCODE){throw "Не удалось собрать обработчик (код $LASTEXITCODE)"}
$info=[Diagnostics.ProcessStartInfo]::new($out,'--self-test'); $info.UseShellExecute=$false; $info.CreateNoWindow=$true
$p=[Diagnostics.Process]::Start($info)
if (!$p.WaitForExit(10000)) { $p.Kill(); throw 'Превышено время автономной проверки' }
if ($p.ExitCode -ne 0) {throw "Беззвучная самопроверка не прошла (код $($p.ExitCode))"}
Get-FileHash -LiteralPath $out -Algorithm SHA256
