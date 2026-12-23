$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
  dotnet publish .\launcher\Prismatic.csproj -c Release --nologo --configfile .\NuGet.Config -o .\release
  if ($LASTEXITCODE) {throw 'Build failed'}
  $r=Start-Process -FilePath "$PSScriptRoot\release\Prismatic.exe" -ArgumentList '--verify' -Wait -PassThru -WindowStyle Hidden
  if ($r.ExitCode) {throw 'Embedded resources are not readable'}
} finally { Pop-Location }
