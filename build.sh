#!/usr/bin/env bash
# Optional cross-build with unpacked Windows reference assemblies. See docs/build.md.
set -euo pipefail
cd "$(dirname "$0")"
b=${BUILD_ROOT:-"$PWD/packages"}
ref="$b/microsoft.netframework.referenceassemblies.net48/build/.NETFramework/v4.8"
web="$b/microsoft.web.webview2"
csc=("$b/dotnet" "$b/microsoft.net.compilers.toolset/tasks/netcore/bincore/csc.dll"
     -nologo -noconfig -nostdlib -optimize+ -deterministic+ -platform:x64
     -win32icon:app.ico -lib:"$ref" -r:mscorlib.dll,System.dll,System.Core.dll)
mkdir -p dist
cp "$web"/lib/net462/Microsoft.Web.WebView2.{Core,WinForms}.dll "$web"/runtimes/win-x64/native/WebView2Loader.dll dist/
cp "$web"/{LICENSE,NOTICE}.txt host.json dist/
cp LICENSE dist/TimeCore-LICENSE.txt
cp -r ui ext dist/
"${csc[@]}" -target:winexe -out:dist/TimeCore.exe -win32manifest:app.manifest \
    -r:System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,System.Xml.dll \
    -r:dist/Microsoft.Web.WebView2.Core.dll,dist/Microsoft.Web.WebView2.WinForms.dll \
    Program.cs Tracker.cs Store.cs Sites.cs
"${csc[@]}" -target:exe -define:HOST -out:dist/TimeCore.Sites.exe Sites.cs
if [[ -x "$b/usr/bin/makensis" ]]; then
    NSISDIR="$b/usr/share/nsis" "$b/usr/bin/makensis" -V2 setup.nsi
else
    makensis -V2 setup.nsi
fi
sha256sum TimeCore-Setup-x64.exe
