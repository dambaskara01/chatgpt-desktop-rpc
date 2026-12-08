param([ValidateSet('enable','disable')][string]$Action)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$cli = Join-Path $root 'src\cli.js'
$node = (Get-Command node.exe).Source
$startup = [Environment]::GetFolderPath('Startup')
$path = Join-Path $startup 'ChatGPT Desktop RPC.lnk'
if ($Action -eq 'enable') {
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
    $shortcut.TargetPath = "$env:SystemRoot\System32\wscript.exe"
    $shortcut.Arguments = '"{0}" "{1}" "{2}"' -f (Join-Path $PSScriptRoot 'login.vbs'),$node,$cli
    $shortcut.WorkingDirectory = $root
    $shortcut.Save()
    & $node $cli start
} else {
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path }
    & $node $cli stop
}
exit $LASTEXITCODE
