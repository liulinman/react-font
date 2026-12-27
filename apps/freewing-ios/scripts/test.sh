#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
work="$(mktemp -d "${TMPDIR:-/tmp}/freewing-native-tests.XXXXXX")"
echo "测试日志和 xcresult 存放在 $work"
node scripts/fixture.mjs > "$work/fixture.log" 2>&1 &
server=$!
sim=""
cleanup() {
  kill "$server" 2>/dev/null || true
  if [[ -n "$sim" ]]; then
    xcrun simctl shutdown "$sim" 2>/dev/null || true
    xcrun simctl delete "$sim"
  fi
}
trap cleanup EXIT
for i in {1..40}; do
  grep -q 'iOS fixture listening' "$work/fixture.log" && break
  sleep 0.2
done
if ! grep -q 'iOS fixture listening' "$work/fixture.log" || ! kill -0 "$server"; then
  cat "$work/fixture.log"
  exit 1
fi
sim="$(xcrun simctl create "Freewing QA $$" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro)"
xcrun simctl bootstatus "$sim" -b >/dev/null
xcodebuild -project Freewing.xcodeproj -scheme Freewing -configuration Debug \
 -jobs 5 -destination "platform=iOS Simulator,id=$sim" -derivedDataPath "$work/build" \
 -parallel-testing-enabled NO test
grep -q 'POST /api/speech/word' "$work/fixture.log"
grep -q 'POST /api/user/getCurrentUser' "$work/fixture.log"
