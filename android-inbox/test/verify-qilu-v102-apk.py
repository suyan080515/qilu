import os
import json
import hashlib
import re
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "outputs"
SDK = ROOT / "android-inbox/.build/sdk"
TOOLS = SDK / "build-tools-35.0.0/android-15"
if os.environ.get("QILU_SDK"):
    SDK = Path(os.environ["QILU_SDK"])
    TOOLS = SDK / "build-tools/35.0.0"
EVIDENCE = OUT / "qilu-v102-evidence"
PACKAGE = OUT / "栖麓v1.0.2.apk"
PREVIOUS_PATCH = OUT / "栖麓v1.0.1.apk"
GENERIC = OUT / "事项收件箱-Android测试版.apk"
PREVIOUS = OUT / "栖麓v1.0.apk"
ASSETS = OUT / "事项收件箱-离线识别"


def run(name, *args):
    return subprocess.run([str(TOOLS/name),*map(str,args)],check=True,capture_output=True,encoding="utf-8",errors="replace").stdout


SECRET = re.compile(rb"eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}|sk-[A-Za-z0-9_-]{20,}|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY|Bearer [A-Za-z0-9._-]{16,}|[?&]ids=\d{5,}|(?<!\d)1[3-9]\d{9}(?!\d)")


def scan(data, name):
    assert not SECRET.search(data), name
    if b"\x00" in data:
        assert not SECRET.search(data.replace(b"\x00", b"")), name


def project_sources():
    # The development directory also holds unrelated projects and a private local SDK.
    # Its Git allowlist identifies Qilu files. Include every new source and this run's evidence.
    if (ROOT/".git").exists():
        names = subprocess.run(["git","ls-files","--cached","--others","--exclude-standard","-z"],
                               cwd=ROOT,check=True,capture_output=True).stdout.decode("utf-8").split("\0")
        yield from (ROOT/name for name in names if name and (ROOT/name).is_file())
    yield from (p for p in EVIDENCE.rglob("*") if p.is_file())


def verify():
    EVIDENCE.mkdir(exist_ok=True)
    public = Path(os.environ.get("QILU_PUBLIC_ROOT", ROOT if (ROOT/"release").is_dir() else "D:/栖麓"))
    release = public/"release"/PACKAGE.name
    assert PACKAGE.read_bytes() == GENERIC.read_bytes() == release.read_bytes()
    assert list(release.parent.glob("*.apk")) == [release]
    version = ROOT/"version.json"
    assert version.read_bytes() == (public/"version.json").read_bytes()
    assert not version.read_bytes().startswith(b"\xef\xbb\xbf")
    meta = json.loads(version.read_text(encoding="utf-8"))
    assert meta["versionCode"] == 37 and meta["versionName"] == "1.0.2"
    assert meta["apkSize"] == PACKAGE.stat().st_size
    assert meta["sha256"] == hashlib.sha256(PACKAGE.read_bytes()).hexdigest()
    assert len(meta["notes"]) == 4 and meta["publishedAt"] == "2026-12-16"
    assert meta["apkName"] == "v1.0.2.apk" and meta["giteeRepo"] == "serenitysuyan515/qilu"
    assert meta["apkUrl"] == "https://github.com/suyan080515/qilu/releases/download/v1.0.2/v1.0.2.apk"
    if meta.get("giteeApkUrl"):
        assert meta["giteeApkUrl"] == "https://gitee.com/serenitysuyan515/qilu/releases/download/v1.0.2/v1.0.2.apk"
    for path in [PACKAGE, GENERIC, PREVIOUS, PREVIOUS_PATCH, version]:
        scan(path.read_bytes(),path)
    project = set(project_sources())
    for path in project:
        scan(path.read_bytes(),path)
    count = 0
    for path in public.rglob("*"):
        if ".git" in path.parts or not path.is_file():
            continue
        assert path.suffix.lower() not in {".jks",".p12",".keystore",".pem",".key",".dpapi"} and not path.name.startswith(".env"), path
        scan(path.read_bytes(),path)
        count += 1
    digest = hashlib.sha256(PACKAGE.read_bytes()).hexdigest()
    badging = run("aapt2.exe","dump","badging",PACKAGE)
    manifest = run("aapt2.exe","dump","xmltree",PACKAGE,"--file","AndroidManifest.xml")
    current = run("apksigner.bat","verify","--print-certs",PACKAGE)
    assert hashlib.sha256(PREVIOUS.read_bytes()).hexdigest()=="bff8e98c7133717c2ab4c9ce0fdb7aa8c937b843b915e6e39a6a8c9d13824c1a"
    assert hashlib.sha256(PREVIOUS_PATCH.read_bytes()).hexdigest()=="225da9a91ccd505fc3beb416932c5fd4351be51ef3db84cf449e4dfef0679704"
    previous = run("apksigner.bat","verify","--print-certs",PREVIOUS)
    previous_patch = run("apksigner.bat","verify","--print-certs",PREVIOUS_PATCH)
    certificate = re.search(r"certificate SHA-256 digest: ([a-f0-9]+)",current)[1]
    assert certificate == "a9c4413118e668caaefe3db04199771ebc2765f2dcd209d3d566c57e656832fc"
    assert certificate == re.search(r"certificate SHA-256 digest: ([a-f0-9]+)",previous)[1]
    assert certificate == re.search(r"certificate SHA-256 digest: ([a-f0-9]+)",previous_patch)[1]
    assert "name='cn.suyan.inbox' versionCode='37' versionName='1.0.2'" in badging
    assert "android.permission.REQUEST_INSTALL_PACKAGES" in badging and "cn.suyan.inbox.update" in manifest
    assert "application-label:'栖麓'" in badging
    queries = manifest.split("E: queries",1)[1].split("E: application",1)[0]
    assert "com.shizhuang.duapp" in queries and "com.ss.android.ugc.aweme" in queries and "com.midea.vm.washer" in queries
    run("zipalign.exe","-c","4",PACKAGE)

    build = (ROOT/"android-inbox/build.ps1").read_text(encoding="utf-8-sig")
    local_assets = {"assets/app/local-assets/"+name for name in re.findall(r"'([^']+)'",re.search(r"\$assetNames\s*=\s*@\((.*?)\)",build,re.S)[1])}
    required = {"assets/app/index.html",*local_assets}
    source = (ROOT/"android-inbox/src/cn/suyan/inbox/MainActivity.java").read_text(encoding="utf-8")
    allowlist = re.search(r"\bASSETS\s*=\s*new HashSet<>\(Arrays\.asList\((.*?)\)\);",source,re.S)[1]
    html = (OUT/"事项收件箱-交互原型.html").read_text(encoding="utf-8")
    references = set(re.findall(r'<(?:script|link|img)\b[^>]*?\s(?:src|href)\s*=\s*["\x27]?事项收件箱-离线识别/([^"\x27\s>?#]+)', html, re.I))
    assert len(references) == 19
    for name in references:
        assert f'"local-assets/{name}"' in allowlist and f"assets/app/local-assets/{name}" in required, name
    assert len(required)==32
    allowed_assets={'assets/app/'+name for name in re.findall(r'"([^"]+)"',allowlist)}
    assert allowed_assets=={name for name in required if not name.endswith('.txt') and not name.endswith('/academic-capture.js')}

    for folder in ["android-inbox/src","android-inbox/test","android-inbox/res","android-inbox/test-lib"]:
        for path in (ROOT/folder).rglob("*"):
            if path.is_file() and "__pycache__" not in path.parts:
                assert path.read_bytes()==(public/path.relative_to(ROOT)).read_bytes(),path
    for path in [ROOT/"android-inbox/AndroidManifest.xml", OUT/"事项收件箱-助手服务.mjs"]:
        assert path.read_bytes()==(public/path.relative_to(ROOT)).read_bytes(),path
    script=(public/"android-inbox/build.ps1").read_text(encoding="utf-8-sig")
    assert "Personal" not in script and "栖麓v1.0.2.apk" in script
    assert re.search(r"\$assetNames\s*=\s*@\((.*?)\)",build,re.S)[1]==re.search(r"\$assetNames\s*=\s*@\((.*?)\)",script,re.S)[1]
    with ZipFile(PACKAGE) as zipfile:
        entries=len(zipfile.namelist())
        assert len(set(zipfile.namelist()))==entries and "classes.dex" in zipfile.namelist()
        assert all(not name.endswith("version.json") for name in zipfile.namelist())
        assert not any("test-lib" in entry or "assets/private" in entry for entry in zipfile.namelist())
        assert set(entry for entry in zipfile.namelist() if entry.startswith("assets/")) == required
        for name in required:
            source=(OUT/"事项收件箱-交互原型.html") if name=="assets/app/index.html" else ASSETS/name.split("local-assets/",1)[1]
            assert zipfile.read(name)==source.read_bytes()==(public/source.relative_to(ROOT)).read_bytes(), name
            if name.endswith(('.html','.js')):
                assert not re.search(rb'(?i)(?:sk-[A-Za-z0-9]{20,}|BEGIN (?:RSA |EC )?PRIVATE KEY|[?&]ids=\d{5,})',zipfile.read(name)),name
        for entry in zipfile.namelist():
            scan(zipfile.read(entry),entry)
            if entry.endswith((".dex",".js",".html",".css",".txt",".json")):
                data=zipfile.read(entry)
                assert not re.search(rb'(?i)(?:sk-[A-Za-z0-9]{20,}|BEGIN (?:RSA |EC )?PRIVATE KEY|[?&]ids=\d{5,}|(?<!\d)1[3-9]\d{9}(?!\d))',data),entry
                assert not any(v.encode() in data for v in ("Z-0000","Q-0000","T-0000","anti-content","anti_content","AntiContent","pdd_id","在栖麓登录亮码")),entry
            if re.fullmatch(r"classes\d*\.dex",entry):
                with tempfile.TemporaryDirectory() as scratch:
                    dex=Path(scratch)/"classes.dex"
                    dex.write_bytes(zipfile.read(entry))
                    dumped=run("dexdump.exe",dex)
                    assert not re.search(r"Class descriptor\s*:\s*'Lorg/json/",dumped)
                    assert not re.search(r"Class descriptor\s*:\s*'Lcn/suyan/inbox/[^']*Test(?:\$[^']*)?;",dumped)

    adb = next(SDK.glob("platform-tools/**/adb.exe"))
    devices = subprocess.run([str(adb),"devices","-l"],check=True,capture_output=True,text=True).stdout
    devices = "ADB device count: "+str(len(devices.strip().splitlines()[1:]))
    log = "\n".join([
        f"APK bytes: {PACKAGE.stat().st_size}", f"APK SHA-256: {digest}",
        f"3 identical APKs + 2 identical version.json files with matching version, size and digest",
        f"Privacy scan PASS: public tree {count} files excluding .git, {len(project)} development files and {entries} APK entries", f"Packaged web assets: {len(required)}, all byte-identical to source",
        f"HTML / Android ASSETS / build list: {len(references)}/{len(references)} references matched",
        "Test JSON and test classes absent from DEX; no private assets; key, literal ids, mobile number fixture and prohibited marker scan passed",
        "zipalign -c 4: PASS", "v1.0.0 and v1.0.1 hashes unchanged, both signing certificates match", current, devices, badging, manifest,
    ])
    scan(log.encode("utf-8"),"verification log")
    (EVIDENCE/"apk-verification.txt").write_text(log,encoding="utf-8")
    print("\n".join(log.splitlines()[:9]))
    print(devices)


if __name__ == "__main__":
    verify()
