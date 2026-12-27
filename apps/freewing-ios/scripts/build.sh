#!/bin/bash
# Use an existing local development profile only when explicitly requested.
# This script never signs in, refreshes a profile or registers a device.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

target="${1:---simulator}"
case "$target" in
  --simulator|--development) ;;
  *) echo 'Usage: bash scripts/build.sh [--development]' >&2; exit 2 ;;
esac
output="$PWD/artifacts"
work="${FREEWING_IOS_BUILD_DIR:-$(mktemp -d "${TMPDIR:-/tmp}/freewing-swift-release.XXXXXX")}"
mkdir -p "$output" "$work"
work="$(cd "$work" && pwd)"
common=(-project Freewing.xcodeproj -scheme Freewing -configuration Release -jobs 5)
xcodebuild "${common[@]}" -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath "$work/sim" build
app="$work/sim/Build/Products/Release-iphonesimulator/Freewing.app"
test -x "$app/Freewing"
ditto -c -k --keepParent "$app" "$output/Freewing-SwiftUI-Simulator.app.zip"
echo "Saved Freewing-SwiftUI-Simulator.app.zip under $output."
if [ "$target" = --simulator ]; then exit 0; fi

# Prefer an explicit local override or the team chosen in Xcode. Otherwise
# accept only a single unambiguous, unexpired profile for this exact bundle.
signing=(CODE_SIGN_STYLE=Automatic 'CODE_SIGN_IDENTITY=Apple Development')
team="${DEVELOPMENT_TEAM:-}"
if [ -z "$team" ] && ! grep -q 'DEVELOPMENT_TEAM =' Freewing.xcodeproj/project.pbxproj; then
  team="$(python3 - <<'PYTEAM'
import datetime, plistlib, subprocess
from pathlib import Path

teams = set()
library = Path.home() / 'Library'
now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
for base in [library / 'Developer/Xcode/UserData', library / 'MobileDevice']:
    for path in (base / 'Provisioning Profiles').glob('*.mobileprovision'):
        data = subprocess.run(['security', 'cms', '-D', '-i', path], capture_output=True)
        if data.returncode:
            continue
        try:
            profile = plistlib.loads(data.stdout)
            team = profile['TeamIdentifier'][0]
            entitlements = profile['Entitlements']
            if (profile['ExpirationDate'] > now and entitlements.get('get-task-allow')
                    and entitlements.get('application-identifier') == team + '.com.liulin.englishworld'):
                teams.add(team)
        except (KeyError, IndexError, plistlib.InvalidFileException, TypeError, ValueError):
            continue
if len(teams) == 1:
    print(teams.pop())
PYTEAM
)"
fi
if [ -n "$team" ]; then signing+=("DEVELOPMENT_TEAM=$team"); fi
if ! xcodebuild "${common[@]}" -destination 'generic/platform=iOS' \
    -derivedDataPath "$work/signed" "${signing[@]}" build >"$work/signing.log" 2>&1; then
  echo "Check Signing & Capabilities in Xcode, then retry. Log: $work/signing.log" >&2
  exit 1
fi
stage="$(mktemp -d "$work/package.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
device_app="$work/signed/Build/Products/Release-iphoneos/Freewing.app"
test -f "$device_app/embedded.mobileprovision"
ditto --norsrc --noextattr "$device_app" "$stage/Payload/Freewing.app"
ipa="$stage/Freewing-SwiftUI.ipa"
ditto -c -k --norsrc --noextattr --keepParent "$stage/Payload" "$ipa"
ditto -x -k "$ipa" "$stage/verify"
codesign --verify --deep --strict "$stage/verify/Payload/Freewing.app"
mv "$ipa" "$output/"
echo "Saved Freewing-SwiftUI.ipa under $output."
