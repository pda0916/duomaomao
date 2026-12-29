# Installs only for this account. The local signing key stays outside the repository.
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$destination = Join-Path $env:LOCALAPPDATA 'DuomaomaoHost'
$serverPath = Join-Path $destination 'server'
$runner = Join-Path $serverPath 'run.cjs'
$node = (Get-Command node.exe).Source
$lib = Join-Path $destination 'node_modules\playwright-core'
$identity = Join-Path $destination 'identity.json'
if (!(Test-Path -LiteralPath $identity)) {throw 'No local server identity. Refusing to replace the published key.'}
$pub = Get-Content -LiteralPath $identity -Raw | ConvertFrom-Json
$bundle = Get-Content -LiteralPath (Join-Path $source 'arena.js') -Raw
if (!$bundle.Contains($pub.x) -or !$bundle.Contains($pub.y)) {throw 'Public and local key differ.'}
New-Item -ItemType Directory -Force -Path $serverPath | Out-Null
if (!(Test-Path -LiteralPath (Join-Path $lib 'package.json'))) {
  $dep = & $node -p "require('path').dirname(require.resolve('playwright-core/package.json',{paths:[process.argv[1]]}))" $source
  if ($LASTEXITCODE -ne 0) { throw 'Missing playwright-core' }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $lib) | Out-Null
  Copy-Item -LiteralPath $dep -Destination $lib -Recurse
}
New-Item -ItemType Directory -Force -Path (Join-Path $destination 'assets') | Out-Null
foreach ($f in 'index.html','arena.js','assets\navigation.json','server\run.cjs','server\records.cjs','server\named-records.cjs','server\controller.js','server\room.js','server\adventure.js','server\home-run.js','server\siege.js','siege-world.js'){
  Copy-Item -LiteralPath (Join-Path $source $f) -Destination (Join-Path $destination $f) -Force
}
$arguments = '"'+$runner+'"'
$name = 'DuomaomaoHost'
$account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) "$name.lnk"
try {
  $trigger = New-ScheduledTaskTrigger -AtStartup
  $action = New-ScheduledTaskAction -Execute $node -Argument $arguments -WorkingDirectory $destination
  $principal = New-ScheduledTaskPrincipal -UserId $account -LogonType S4U -RunLevel Limited
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -Hidden -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 6 -RestartInterval (New-TimeSpan -Minutes 1)
  Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Duomaomao room simulation' -ErrorAction Stop | Out-Null
  Start-ScheduledTask -TaskName $name
  Write-Output 'Boot task enabled'
} catch {
  Write-Output ("Boot task unavailable: "+$_.Exception.Message)
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($startup)
  $shortcut.TargetPath=(Get-Command powershell.exe).Source
  $shortcut.Arguments='-NoProfile -NonInteractive -WindowStyle Hidden -Command "& ''' + $node.Replace("'","''") + ''' ''server\run.cjs''"'
  $shortcut.WorkingDirectory=$destination
  $shortcut.WindowStyle=7
  $shortcut.Save()
  Start-Process -WindowStyle Hidden -FilePath $node -ArgumentList $arguments -WorkingDirectory $destination
  Write-Output "User sign-in startup enabled: $startup"
}
