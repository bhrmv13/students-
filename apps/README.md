# The apps

All of them open the live site, so a change to the site reaches them without a new install. Make a new installer only
when something in this folder changes.

| Device | How people get it | Source |
|---|---|---|
| Android | `downloads/students-bmu.apk`, offered on [`get.html`](../get.html) | `android/` |
| iPhone, iPad | Safari, Share, Add to Home Screen, explained on `get.html` | the site's `manifest.webmanifest` |
| Windows 10 and 11 | `downloads/students-bmu-setup.exe`, offered on `get.html` | `windows/` |
| Mac | `downloads/students-bmu.dmg`, offered on `get.html` | `ios/`, the same app built for the Mac |
| iPhone, iPad, through Apple | not published: Apple requires a paid developer membership | `ios/` |

## Android

The app opens the site in the phone's own browser engine (a Trusted Web Activity), so sign-in, files and
notifications work as they do in the browser.

**The address bar.** Android hides it only when the site confirms that the app is its own. That file must be at the root of
the domain, `https://bhrmv13.github.io/.well-known/assetlinks.json`, which this repository cannot serve. It needs a
public repository named `bhrmv13.github.io` with [`android/assetlinks.json`](android/assetlinks.json) at
`.well-known/assetlinks.json`, and an empty file named `.nojekyll`. Until then the app works with an address bar.

**A new installer.** Raise `versionCode` in `android/app/build.gradle`. Put `keystore.properties` in `android/`
(`storeFile`, `storePassword`, `keyAlias`, `keyPassword`), run `gradle :app:assembleRelease`, and copy
`app/build/outputs/apk/release/app-release.apk` to `downloads/students-bmu.apk`.

The signing key must stay out of this repository, which is public. A phone accepts an update only if it is signed with
the same key as the installed app, so losing the key means that everyone has to remove the app and install it again.

## iPhone

`ios/StudentsBMU.xcodeproj` needs Xcode 16 or later. Choose a team under Signing & Capabilities, connect an iPhone and
press Run. With a free Apple account the app stops opening after 7 days and has to be installed again. TestFlight and
the App Store need the paid Apple Developer Program.

It shows the live site and adds what a page cannot do there:

- Face ID, Touch ID or the passcode for the app lock. The site's own way, a passkey, needs a paid account in an app, so
  `PhoneKey.swift` keeps the secret in the Keychain instead.
- Files and photos from chats go to the share sheet. Links to other sites open in their own apps.
- The radio plays on with the screen locked, and the app switcher shows the crest instead of the page.

It has no notifications: Apple allows them only with a paid account, and the server would have to send them to Apple
separately. The Home Screen version has them.

`.github/workflows/ios.yml` builds it, runs its tests and opens it in a simulator whenever `ios/` changes.

## Mac

The iPhone project also builds for the Mac (Mac Catalyst), for Intel and Apple processors, macOS 13 or later.
`ios/make-dmg.sh ../../downloads/students-bmu.dmg` makes the download, on a Mac with Xcode. `.github/workflows/desktop.yml`
makes one too and keeps it for 7 days. It has no paid Apple signature, so macOS asks each person to allow it once. For the
same reason the app lock has only the PIN there, and there are no notifications.

## Windows

`windows/` is a small window around Microsoft Edge WebView2, which Windows 11 has and most Windows 10 computers have. It
installs for one person and needs no administrator. Removing it also removes the sign-in it kept. It has no
notifications, because WebView2 has no web push.

To make the installer, on Linux, a Mac or Windows with the .NET 8 SDK and NSIS:

```bash
cd apps/windows
dotnet build -c Release StudentsBMU
makensis installer.nsi      # writes downloads/students-bmu-setup.exe
```

For a new version, raise `1.0.0` in `StudentsBMU.csproj` and `installer.nsi`. It is not signed, because a certificate
costs money, so Windows warns about it. `.github/workflows/desktop.yml` installs, opens and removes it on a real Windows.
