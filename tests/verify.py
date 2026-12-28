"""Check the self-extracting installer, architecture, resources and all payloads."""

from pathlib import Path
import tempfile, subprocess, hashlib, struct, os

seven = os.environ.get("SEVENZIP", "7z")
exe = "TimeCore-Setup-x64.exe"
for name in ["TimeCore.exe", "TimeCore.Sites.exe", "WebView2Loader.dll"]:
    b = (Path("dist") / name).read_bytes()
    off = struct.unpack_from("<I", b, 60)[0]
    assert b[off : off + 4] == b"PE\x00\x00"
    assert struct.unpack_from("<H", b, off + 4)[0] == 0x8664
with tempfile.TemporaryDirectory() as folder:
    subprocess.run(
        [seven, "x", "-o" + folder, exe], check=True, stdout=subprocess.DEVNULL
    )
    n = 0
    for f in Path("dist").rglob("*"):
        if f.is_file():
            installed = Path(folder) / f.relative_to("dist")
            assert f.read_bytes() == installed.read_bytes(), str(f)
            n += 1
    print("Unpacked and compared", n, "files")
    print("SHA256", hashlib.sha256(Path(exe).read_bytes()).hexdigest())
