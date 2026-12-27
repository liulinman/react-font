#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
ipa="artifacts/Freewing-SwiftUI.ipa"
if [[ ! -f "$ipa" ]]; then
  echo '找不到真机安装包。请在有效签名下运行 bash scripts/build.sh --development。'
  exit 1
fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
ditto -x -k "$ipa" "$tmp"
app="$tmp/Payload/Freewing.app"
codesign --verify --deep --strict "$app"
python3 - "$app" "${1:-}" <<'PY'
from datetime import datetime, timezone, timedelta
from pathlib import Path
import sys, subprocess, plistlib

app=Path(sys.argv[1])
signed=app/'embedded.mobileprovision'
info=plistlib.loads((app/'Info.plist').read_bytes())
profile=plistlib.loads(subprocess.check_output(['security','cms','-D','-i',str(signed)],stderr=subprocess.DEVNULL))
if (info.get('CFBundleIdentifier') != 'com.liulin.englishworld'
    or profile['Entitlements'].get('application-identifier') != profile['TeamIdentifier'][0]+'.com.liulin.englishworld'
    or not profile['Entitlements'].get('get-task-allow')):
    sys.exit('安装包和开发签名不匹配，已停止安装。')
expiry=profile['ExpirationDate'].replace(tzinfo=timezone.utc)
print('Freewing SwiftUI',info['CFBundleShortVersionString'],'开发签名有效至北京时间',expiry.astimezone(timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M'))
if expiry <= datetime.now(timezone.utc):
    sys.exit('签名已到期。请按 README.md 中的说明重新签名。')
devices=profile.get('ProvisionedDevices',[])
if len(devices) != 1:
    sys.exit('描述文件未唯一指定设备。请按 README.md 使用 Xcode 安装。')
if sys.argv[2] == '--check':
    print('已检查安装包和签名。没有连接或安装到手机。')
    sys.exit()
print('请用数据线连接已登记的 iPhone，解锁并开启开发者模式。')
print('这将覆盖手机上的旧版 Freewing。请先保存正在进行的练习。')
with open('/dev/tty') as tty:
    print('输入 y 后回车安装，直接回车取消。',end=' ',flush=True)
    if tty.readline().strip().lower() != 'y':
        print('已取消。')
        sys.exit()
result=subprocess.run(['xcrun','devicectl','device','install','app','--device',devices[0],str(app),'--timeout','120'],capture_output=True)
if result.returncode:
    sys.exit('安装未完成。请确认手机已信任此 Mac，并在 Xcode 的 Devices and Simulators 中查看设备连接状态或手动安装。')
print('安装成功。请在 iPhone 上打开 Freewing。')
PY
