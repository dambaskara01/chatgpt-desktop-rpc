$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$el = [Windows.Automation.AutomationElement]
$desc = [Windows.Automation.TreeScope]::Descendants
function NamedControl($root, $name, $type) {
    $nameTest = [Windows.Automation.PropertyCondition]::new($el::NameProperty, $name)
    $typeTest = [Windows.Automation.PropertyCondition]::new($el::ControlTypeProperty, $type)
    $root.FindFirst($desc, [Windows.Automation.AndCondition]::new($nameTest, $typeTest))
}
function Get-WindowMetadata($process) {
    $out = @{start=([DateTimeOffset]$process.StartTime).ToUnixTimeMilliseconds(); titles=@()}
    try {
        $root = $el::FromHandle($process.MainWindowHandle)
        $types = [Windows.Automation.ControlType]
        $toolbar = NamedControl $root 'Chat toolbar' $types::ToolBar
        if (!$toolbar) { $toolbar = NamedControl $root 'Bilah alat chat' $types::ToolBar }
        if ($toolbar) {
            $texts = $toolbar.FindAll($desc, [Windows.Automation.PropertyCondition]::new($el::ControlTypeProperty, $types::Text))
            $sha = [Security.Cryptography.SHA256]::Create()
            try {
                foreach ($item in $texts) {
                    $text = $item.Current.Name.Trim()
                    if ($text) {
                        $digest = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text))
                        $out.titles += [BitConverter]::ToString($digest).Replace('-','').ToLowerInvariant()
                    }
                }
            } finally { $sha.Dispose() }
        }
        # A product switcher can expose the current surface even on an empty chat.
        foreach ($mode in @('ChatGPT','Codex')) {
            $button = NamedControl $root "Switch mode, current mode: $mode" $types::Button
            if ($button -and !$button.Current.IsOffscreen) { $out.mode=$mode; break }
        }
    } catch { } # Window handles and accessibility nodes can disappear during navigation.
    return $out
}
$session = [Diagnostics.Process]::GetCurrentProcess().SessionId
# Discover the installed package path instead of matching unrelated ChatGPT.exe processes.
while ($true) {
    $package = Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1
    if ($package) {
        $app = (Get-AppxPackageManifest -Package $package.PackageFullName).Package.Applications.Application |
            Where-Object { $_.Id -eq 'App' } | Select-Object -First 1
        if (!$app.Executable) { throw 'Entri aplikasi ChatGPT tidak ditemukan.' }
        $target = [IO.Path]::GetFullPath((Join-Path $package.InstallLocation $app.Executable))
        $name = [IO.Path]::GetFileNameWithoutExtension($target)
    } else { $target = $null }
    # Refresh the package path periodically to follow Windows Store updates.
    for ($tick = 0; $tick -lt 12; $tick++) {
        $observation = @{start=0}
        if ($target) {
            $p = Get-Process -Name $name -ErrorAction SilentlyContinue |
                Where-Object { $_.SessionId -eq $session -and $_.MainWindowHandle -ne 0 -and $_.Path -eq $target } |
                Sort-Object StartTime | Select-Object -First 1
            if ($p) { $observation = Get-WindowMetadata $p }
        }
        [Console]::WriteLine((ConvertTo-Json -InputObject $observation -Compress))
        Start-Sleep -Seconds 5
    }
}
