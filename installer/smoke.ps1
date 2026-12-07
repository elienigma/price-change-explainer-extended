# Exercise the generated installer on an ephemeral Windows runner.
$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:RUNNER_TEMP ('RandicorSmoke-' + [guid]::NewGuid())
$setup = (Resolve-Path 'dist/RandicorSupplierPortalSetup.exe').Path
$result = Start-Process $setup -ArgumentList @('/VERYSILENT','/NOICONS','/NORESTART',('/DIR="' + $folder + '"')) -WindowStyle Hidden -PassThru -Wait
if ($result.ExitCode -ne 0) { throw 'Installer failed' }
$exe = Join-Path $folder 'node.exe'
$env:DATA_DIR = Join-Path $env:RUNNER_TEMP ('RandicorState-' + [guid]::NewGuid())
$env:HOST = '127.0.0.1'
$env:PORT = '43825'
$env:AI_BASE_URL = 'http://127.0.0.1:43826'
$stub = Join-Path $env:RUNNER_TEMP 'randicor-provider.cjs'
@'
require('node:http').createServer((req,res)=>{
 if(req.headers.authorization!=='Bearer test-fixture'){res.writeHead(401);res.end();return}
 res.setHeader('Content-Type','application/json')
 res.end(JSON.stringify({choices:[{message:{content:'{"1":"Materials"}'}}],usage:{prompt_tokens:20,completion_tokens:5}}))
}).listen(43826,'127.0.0.1')
'@ | Set-Content -LiteralPath $stub -Encoding ascii
$provider = Start-Process $exe -ArgumentList ('"' + $stub + '"') -WindowStyle Hidden -PassThru
function Start-Portal {
 $process = Start-Process $exe -ArgumentList '.output/server/index.mjs' -WorkingDirectory $folder -WindowStyle Hidden -PassThru
 for ($i=0;$i -lt 50;$i++){
   try {if ((Invoke-RestMethod http://127.0.0.1:43825/api/health).app -eq 'ready'){return $process}}catch{}
   Start-Sleep -Milliseconds 200
 }
 throw 'Installed service did not start'
}
function Post($action,$body,$session){
 Invoke-RestMethod ("http://127.0.0.1:43825/api/" + $action) -Method Post -ContentType 'application/json' -Body ($body | ConvertTo-Json) -WebSession $session
}
try {
 $portal = Start-Portal
 $session = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
 try {Post 'testkey' @{key='invalid'} $session;throw 'Invalid key accepted'} catch {if($_.Exception.Response.StatusCode.value__ -ne 400){throw}}
 $pw = [guid]::NewGuid().ToString()
 Post 'setup' @{name='Fixture admin';email='admin@example.test';password=$pw;key='test-fixture';source='folders';sap=(Join-Path $folder 'sample_data/exports');company=(Join-Path $folder 'sample_data/company_files')} $session
 Post 'login' @{email='admin@example.test';password=$pw} $session
 foreach ($role in @('supplier','manager','procurement')){Post 'create' @{name=$role;email=($role+'@example.test');password=$pw;role=$role;vendor='100001'} $session}
 Post 'login' @{email='supplier@example.test';password=$pw} $session
 $items=Invoke-RestMethod http://127.0.0.1:43825/api/items -WebSession $session
 $quote=Post 'submit' @{item=$items.items[0].Material;price='34.21';currency='MYR';per=1;effective='2027-01-01';reason='Metal costs increased'} $session
 Post 'login' @{email='manager@example.test';password=$pw} $session
 Post 'decide' @{id=$quote.id;status='approved';decision='Verified'} $session
 $portal.Kill();$portal.WaitForExit()
 $portal=Start-Portal
 Post 'login' @{email='procurement@example.test';password=$pw} $session
 $out=Post 'explain' @{product='200001';date='2027-01-01'} $session
 if ($out.text -notlike '*Metal costs increased*'){throw 'Expected evidence missing after restart'}
 Write-Host 'Installed runtime passed setup, key rejection, raw import, approval, restart and explanation checks.'
} finally {
 if ($portal -and !$portal.HasExited){$portal.Kill();$portal.WaitForExit()}
 if (!$provider.HasExited){$provider.Kill();$provider.WaitForExit()}
}

