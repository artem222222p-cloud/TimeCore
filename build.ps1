# Windows PowerShell 5.1+. Run in the source directory.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$deps = Join-Path $PSScriptRoot 'packages'
New-Item -Path @($deps, (Join-Path $PSScriptRoot 'dist')) -ItemType Directory -Force | Out-Null
function Get-TimeCorePackage([string]$id,[string]$version,[string]$sha) {
    $package = "$id.$version"
    $archive = Join-Path $deps "$package.zip"
    $folder = Join-Path $deps $id
    if (!(Test-Path $archive)) {
        Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/$id/$version/$package.nupkg" -OutFile $archive -UseBasicParsing
    }
    if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $sha) { throw "Package checksum error: $id" }
    Expand-Archive -LiteralPath $archive -DestinationPath $folder -Force
}
Get-TimeCorePackage 'microsoft.net.compilers.toolset' '4.11.0' 'db165c75f0d0386d078d01448f96c93f8222320633e4fe828f5d1bf8c99b7d6f'
Get-TimeCorePackage 'microsoft.netframework.referenceassemblies.net48' '1.0.3' '8a7e348538e7eb91351696911689f49e3d4f63f8bab517432bbe159b8b1104a2'
Get-TimeCorePackage 'microsoft.web.webview2' '1.0.2903.40' 'ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74'
$wv = Join-Path $deps 'microsoft.web.webview2'
$ref = Join-Path $deps 'microsoft.netframework.referenceassemblies.net48\build\.NETFramework\v4.8'
$csc = Join-Path $deps 'microsoft.net.compilers.toolset\tasks\net472\csc.exe'
Copy-Item "$wv\lib\net462\Microsoft.Web.WebView2.Core.dll","$wv\lib\net462\Microsoft.Web.WebView2.WinForms.dll","$wv\runtimes\win-x64\native\WebView2Loader.dll","$wv\LICENSE.txt","$wv\NOTICE.txt","host.json" -Destination dist -Force
Copy-Item LICENSE -Destination dist/TimeCore-LICENSE.txt -Force
Copy-Item ui,ext -Destination dist -Recurse -Force
$common = @('/nologo','/noconfig','/nostdlib','/optimize+','/deterministic+','/platform:x64','/codepage:65001',"/lib:$ref",'/r:mscorlib.dll,System.dll,System.Core.dll')
& $csc @common /target:winexe /out:dist/TimeCore.exe /win32manifest:app.manifest /win32icon:app.ico '/r:System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,System.Xml.dll' '/r:dist/Microsoft.Web.WebView2.Core.dll,dist/Microsoft.Web.WebView2.WinForms.dll' Program.cs Tracker.cs Store.cs Sites.cs
if ($LASTEXITCODE) {throw 'App compilation failed'}
& $csc @common /target:exe /define:HOST /out:dist/TimeCore.Sites.exe /win32icon:app.ico Sites.cs
if ($LASTEXITCODE) {throw 'Bridge compilation failed'}
& $csc @common /target:exe /out:packages/Check.exe Store.cs Sites.cs tests/Check.cs
if ($LASTEXITCODE) {throw 'Test compilation failed'}
& .\packages\Check.exe
if ($LASTEXITCODE) {throw 'Test run failed'}
$nsis = Join-Path ${env:ProgramFiles(x86)} 'NSIS\makensis.exe'
if (Test-Path $nsis) {
    & $nsis /V2 /INPUTCHARSET UTF8 setup.nsi
    if ($LASTEXITCODE) {throw 'Installer build failed'}
    Get-FileHash .\TimeCore-Setup-x64.exe -Algorithm SHA256
} else {
    Write-Output 'App built in dist. To create the installer, install NSIS 3 and compile setup.nsi.'
}
