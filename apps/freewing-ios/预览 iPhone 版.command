#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
archive=artifacts/Freewing-SwiftUI-Simulator.app.zip
if [[ ! -s "$archive" ]]; then
  echo '找不到模拟器安装包，请在源码目录运行 bash scripts/build.sh。'
  exit 1
fi
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
ditto -x -k "$archive" "$temp"
test -d "$temp/Freewing.app"
device="$(xcrun simctl list devices available -j | python3 -c '
import json,sys
print(next((d["udid"] for os,ds in json.load(sys.stdin)["devices"].items()
            if ".iOS-" in os for d in ds if d["name"]=="Freewing SwiftUI Preview"),""))')"
if [[ -z "$device" ]]; then
  device="$(xcrun simctl create "Freewing SwiftUI Preview" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro)"
fi
echo '正在启动专用 iPhone 模拟器，首次打开需要一些时间。'
xcrun simctl bootstatus "$device" -b >/dev/null
if [[ "${1:-}" != --headless ]]; then
  open -a Simulator --args -CurrentDeviceUDID "$device"
fi
xcrun simctl install "$device" "$temp/Freewing.app"
xcrun simctl launch --terminate-running-process "$device" com.liulin.englishworld
echo 'Freewing 已打开。使用已有账号即可登录线上学习服务。'
