# Убирает только временную регистрацию конкретного опыта; штатный dsh: не затрагивает.
[CmdletBinding(SupportsShouldProcess=$true)]
param([Parameter(Mandatory=$true)][Guid]$Owner, [Parameter(Mandatory=$true)][ValidatePattern('^[0-9A-Fa-f]{64}$')][string]$ExpectedHash)
$ErrorActionPreference = 'Stop'
$id = $Owner.ToString('N')
$root = 'HKCU:\Software\Classes\dsh-reminder'
$folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) "dsh-reminder-test-$id"
$exe = Join-Path $folder 'ReminderProbe.exe'
$cmd = '"' + $exe + '" --receive "%1"'
if (!(Test-Path -LiteralPath $root) -and !(Test-Path -LiteralPath $folder)) { return }
if (!(Test-Path -LiteralPath $folder -PathType Container) -or (Get-Item -LiteralPath $folder).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) { throw 'Каталог проверки отсутствует или заменён ссылкой' }
$items = @(Get-ChildItem -LiteralPath $folder -Force)
foreach ($item in $items) {
    if ($item.PSIsContainer -or $item.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or $item.Name -cnotin @('ReminderProbe.exe','ticket','result','result.new')) { throw 'Обнаружены посторонние файлы; очистка остановлена' }
}
if (!(Test-Path -LiteralPath $exe -PathType Leaf) -or (Get-FileHash -LiteralPath $exe).Hash -ne $ExpectedHash) { throw 'Хеш обработчика изменился' }
if (Test-Path -LiteralPath $root) {
    $key = Get-Item -LiteralPath $root
    if ($key.GetValue('DSHReminderTestOwner') -cne $id -or (Get-Item -LiteralPath "$root\shell\open\command").GetValue('') -cne $cmd) { throw 'Протокол больше не принадлежит этой проверке' }
    $expectedRoot = 'HKEY_CURRENT_USER\Software\Classes\dsh-reminder'
    $keys = @($key) + @(Get-ChildItem -Recurse -LiteralPath $root)
    $expectedValues = @{'root'=@('','URL Protocol','DSHReminderTestOwner');'\shell'=@();'\shell\open'=@();'\shell\open\command'=@('')}
    foreach ($k in $keys) {
        if (!$k.Name.StartsWith($expectedRoot,[StringComparison]::OrdinalIgnoreCase)) { throw 'Неожиданный ключ' }
        $rel = $k.Name.Substring($expectedRoot.Length); if (!$rel) { $rel='root' }
        if (!$expectedValues.ContainsKey($rel)) { throw 'Обнаружен сторонний подраздел' }
        foreach ($v in $k.GetValueNames()) { if ($v -notin $expectedValues[$rel]) { throw 'Обнаружено стороннее значение' } }
    }
}
if (!$PSCmdlet.ShouldProcess("HKCU dsh-reminder: / $folder", 'Снять временную регистрацию и удалить только файлы опыта')) { return }
if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse }
foreach ($item in $items) { Remove-Item -LiteralPath $item.FullName }
Remove-Item -LiteralPath $folder
if ((Test-Path -LiteralPath $root) -or (Test-Path -LiteralPath $folder)) { throw 'Очистка не завершена' }
'Временная регистрация и файлы проверки удалены.'
