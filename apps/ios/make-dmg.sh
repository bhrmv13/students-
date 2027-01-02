#!/bin/bash
# Builds the Mac app, for Intel and Apple processors, and puts it in a disk image: make-dmg.sh <file.dmg>
# It has no paid Apple signature, so macOS asks the person to allow it once (see get.html).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
xcodebuild build -quiet -project "$here/StudentsBMU.xcodeproj" -scheme StudentsBMU -configuration Release \
  -destination 'generic/platform=macOS,variant=Mac Catalyst' -derivedDataPath "$work/build" \
  ONLY_ACTIVE_ARCH=NO CODE_SIGNING_ALLOWED=NO
app="$work/image/Students' BMU.app"
mkdir "$work/image"
cp -R "$work/build/Build/Products/Release-maccatalyst/StudentsBMU.app" "$app"
xattr -cr "$app"
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
ln -s /Applications "$work/image/Applications"
hdiutil create -quiet -volname "Students' BMU" -srcfolder "$work/image" -format UDZO -ov "$1"
