$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$env:DATA_DIR=Join-Path $env:APPDATA 'RandicorSupplierPortal\Data'
$env:HOST='127.0.0.1'
$env:PORT='43821'
$url='http://127.0.0.1:43821'
try {$ready=(Invoke-RestMethod "$url/api/health" -TimeoutSec 1).app -eq 'ready'} catch {$ready=$false}
if (!$ready) {
  $server=Start-Process -FilePath (Join-Path $PSScriptRoot 'node.exe') -ArgumentList '.output/server/index.mjs' -WorkingDirectory $PSScriptRoot -PassThru -WindowStyle Hidden
  for ($i=0;$i -lt 50;$i++){Start-Sleep -Milliseconds 200; try {if ((Invoke-RestMethod "$url/api/health" -TimeoutSec 1).app -eq 'ready'){break}} catch {}}
  if($server.HasExited){throw 'Portal could not start. Check whether port 43821 is already in use.'}
}
Start-Process $url
