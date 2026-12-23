param([ValidateSet('Use','Remove','Restore')][string]$Mode='Use')
$ErrorActionPreference='Stop'
# Only this installation's launcher and the known legacy logon task are managed.
$name='Prismatic'
$exe=Join-Path $PSScriptRoot "release\$name.exe"
$programs=[Environment]::GetFolderPath('Programs')
$link=Join-Path $programs ($name+'.lnk')
$taskName='CodexPrismDaemon'
$legacy=Join-Path $HOME '.codex-prism'
$oldRunner=Join-Path $legacy 'StartDaemonSilent.vbs'
$state=Join-Path $PSScriptRoot 'release\switch-state.json'
$ws=New-Object -ComObject WScript.Shell
function Get-OldTask {
  $task=Get-ScheduledTask -TaskPath '\' -TaskName $taskName -ErrorAction SilentlyContinue
  if($null -ne $task){
    $parts=@($task.Actions)
    if ($parts.Count -ne 1 -or $parts[0].Arguments -notlike ('*"'+$oldRunner+'"*') -or
       [IO.Path]::GetFileName($parts[0].Execute) -ne 'wscript.exe'){
      throw 'Different scheduled task with this name. No change made.'
    }
  }
  return $task
}
function Get-OldProcess {
  $path=Join-Path $legacy 'daemon.pid'
  if (!(Test-Path -LiteralPath $path)) {return}
  $oldId=[int](Get-Content $path -Raw)
  if ($oldId -le 0) {return}
  $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$oldId"
  if (!$proc) {return}
  if($proc.Name -ne 'node.exe' -or $proc.CommandLine -notmatch '(?i)[\\/]codex-prism\.mjs"?\s+daemon\s*$'){
    throw 'Could not confirm legacy process. No process will be stopped.'
  }
  return $proc
}
function Remove-OwnShortcut {
  if(Test-Path -LiteralPath $link) {
    if($ws.CreateShortcut($link).TargetPath -ne $exe){throw 'Shortcut belongs to a different installation.'}
    Remove-Item -LiteralPath $link
  }
}
function Resume-PreviousState {
  if(!(Test-Path -LiteralPath $state)){return}
  $snapshot=Get-Content -LiteralPath $state -Raw | ConvertFrom-Json
  if($snapshot.enabled -eq $true -and (Get-OldTask)){
    Enable-ScheduledTask -TaskName $taskName -TaskPath '\' | Out-Null
  }
  if($snapshot.running -eq $true -and !(Get-OldProcess)){
    if(!(Test-Path -LiteralPath $oldRunner)){throw 'Old launcher missing. Restore the original Prism files first.'}
    Start-Process -FilePath "$env:WINDIR\System32\wscript.exe" -ArgumentList ('//B //NoLogo "'+$oldRunner+'"') -WindowStyle Hidden
    for($i=0;$i -lt 20;$i++){Start-Sleep -Milliseconds 300;if(Get-OldProcess){break}}
    if(!(Get-OldProcess)){throw 'Old daemon did not start.'}
  }
  Remove-Item -LiteralPath $state
}
if($Mode -ne 'Use'){
  if($Mode -eq 'Restore' -and (Test-Path -LiteralPath $state)){
    $probe=(& $exe --check | Out-String | ConvertFrom-Json)
    if(!$probe -or $probe.ready){throw 'Exit Codex completely before restoring the previous version.'}
    Resume-PreviousState
  }
  Remove-OwnShortcut
  Write-Output "Removed the $name shortcut. Windows taskbar pins must be managed by the user."
  return
}
if(!(Test-Path -LiteralPath $exe -PathType Leaf)){throw "Build $name first."}
$verify=Start-Process -FilePath $exe -ArgumentList '--verify' -WindowStyle Hidden -Wait -PassThru
if($verify.ExitCode){throw 'Launcher self-check failed.'}
$task=Get-OldTask
$proc=Get-OldProcess
if((Test-Path -LiteralPath $link) -and $ws.CreateShortcut($link).TargetPath -ne $exe){
  throw 'This shortcut already exists and points elsewhere.'
}
$existed=Test-Path -LiteralPath $state
if(!$existed -and ($task -or $proc)){
  @{enabled=[bool]($task -and $task.Settings.Enabled);running=[bool]$proc} |
    ConvertTo-Json | Set-Content -LiteralPath $state -Encoding Ascii
}
try{
  if($task -and $task.Settings.Enabled){
    Disable-ScheduledTask -TaskPath '\' -TaskName $taskName | Out-Null
    if((Get-OldTask).Settings.Enabled){throw 'Could not disable previous task.'}
  }
  if($proc){
    # Legacy cooperative stop protocol. Never terminate a process by PID.
    [IO.File]::WriteAllText((Join-Path $legacy 'stop.flag'),[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString())
    for($i=0;$i -lt 60;$i++){
      if(!(Get-Process -Id $proc.ProcessId -ErrorAction SilentlyContinue)){break}
      Start-Sleep -Milliseconds 300
    }
    if(Get-Process -Id $proc.ProcessId -ErrorAction SilentlyContinue){throw 'Prism has not finished stopping.'}
  }
  $short=$ws.CreateShortcut($link)
  $short.TargetPath=$exe
  $short.Arguments=''
  $short.WorkingDirectory=Split-Path $exe
  $short.Description=$name
  $short.IconLocation=$exe+',0'
  $short.Save()
  if($ws.CreateShortcut($link).TargetPath -ne $exe){throw 'Cannot verify shortcut.'}
  # Only retire the previous default shortcut from this same installation.
  $formerLink=Join-Path $programs 'Auren.lnk'
  if(Test-Path -LiteralPath $formerLink -PathType Leaf){
    $former=$ws.CreateShortcut($formerLink)
    if($former.TargetPath -eq (Join-Path $PSScriptRoot 'release\Auren.exe') -and !$former.Arguments){
      Remove-Item -LiteralPath $formerLink
    }
  }
  Write-Output "Installed: $link"
} catch {
  if(!$existed){Resume-PreviousState}
  throw
}
