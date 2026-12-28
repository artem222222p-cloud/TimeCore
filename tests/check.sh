#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
b=${BUILD_ROOT:-"$PWD/packages"}
ref="$b/shared/Microsoft.NETCore.App/8.0.15"
out=$(mktemp -d)
trap 'rm -f "$out/winsqlite3.dll" "$out/test.runtimeconfig.json" "$out/test.dll"; rmdir "$out"' EXIT
ln -s /lib/x86_64-linux-gnu/libsqlite3.so.0 "$out/winsqlite3.dll"
echo '{"runtimeOptions":{"tfm":"net8.0","framework":{"name":"Microsoft.NETCore.App","version":"8.0.15"}}}' > "$out/test.runtimeconfig.json"
"$b/dotnet" "$b/microsoft.net.compilers.toolset/tasks/netcore/bincore/csc.dll" \
    -nologo -noconfig -nostdlib -out:"$out/test.dll" -lib:"$ref" \
    -r:System.Private.CoreLib.dll,System.Runtime.dll,System.Console.dll,System.Collections.dll,System.Linq.dll \
    -r:System.Runtime.InteropServices.dll,System.Runtime.Extensions.dll,System.IO.MemoryMappedFiles.dll,System.Runtime.Handles.dll \
    Store.cs Sites.cs "${1:-tests/Check.cs}"
"$b/dotnet" "$out/test.dll"
