# The phone apps

Both apps open the live site, so a change to the site reaches them without a new install. Make a new installer only
when something in this folder changes.

| Device | How people get it | Source |
|---|---|---|
| Android | `downloads/students-bmu.apk`, offered on [`get.html`](../get.html) | `android/` |
| iPhone, iPad | Safari, Share, Add to Home Screen, explained on `get.html` | the site's `manifest.webmanifest` |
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
