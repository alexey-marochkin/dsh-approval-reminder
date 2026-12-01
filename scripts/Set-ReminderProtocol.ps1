# Только согласие текущей учётной записи: сам реестр обслуживает работающий локальный Desktop-плагин.
[CmdletBinding(SupportsShouldProcess=$true)]
param([Parameter(Mandatory=$true)][ValidateSet('Enable','Disable')][string]$Mode)
$ErrorActionPreference='Stop'
$root=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'dsh-approval-reminder'
$marker=Join-Path $root 'allow-protocol-v1'
if ((Test-Path -LiteralPath $root) -and (Get-Item -LiteralPath $root).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) { throw 'Путь плагина перенаправлен' }
$exists=Test-Path -LiteralPath $marker
if ($exists) {
    $i=Get-Item -LiteralPath $marker
    if ($i.PSIsContainer -or $i.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or $i.Length -gt 64 -or [IO.File]::ReadAllText($marker).Trim() -cne 'dsh-reminder:v1') { throw 'Найден посторонний файл; не изменён' }
}
if (!$PSCmdlet.ShouldProcess('dsh-reminder: (текущий пользователь)', $Mode)) { return }
if ($Mode -eq 'Enable' -and !$exists) {
    [void][IO.Directory]::CreateDirectory($root)
    $f=[IO.File]::Open($marker,'CreateNew','Write','None'); try { $bytes=[Text.Encoding]::ASCII.GetBytes('dsh-reminder:v1'); $f.Write($bytes,0,$bytes.Length) } finally { $f.Dispose() }
} elseif ($Mode -eq 'Disable' -and $exists) { Remove-Item -LiteralPath $marker }
