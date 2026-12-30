#!/bin/bash
# archive.sh <output.xcarchive> [team id] [build number]
# The archive is only ad-hoc signed (that keeps the Health / time-sensitive entitlements inside);
# the real App Store signature is added at export, so no certificate or test device is needed here.
set -euo pipefail
cd "$(dirname "$0")/App"
xcodebuild -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$1" CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- AD_HOC_CODE_SIGNING_ALLOWED=YES PROVISIONING_PROFILE_SPECIFIER= \
  DEVELOPMENT_TEAM="${2:-}" CURRENT_PROJECT_VERSION="${3:-1}" archive -quiet
codesign -d --entitlements - "$1/Products/Applications/App.app" 2>&1 | tee /dev/stderr | grep -q com.apple.developer.healthkit
