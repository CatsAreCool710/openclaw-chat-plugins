---
name: android
description: "Android help: versions and updates, TalkBack and other Android screen readers, sideloading and F-Droid/Obtainium, ADB basics, and app lookups. Also: F-Droid app versions."
---

# Android

## When to use
Someone asks about Android versions or updates, a phone's software, TalkBack or Android accessibility, installing apps outside the Play Store, F-Droid, Obtainium, ADB, or an Android app.

## What you should know
- TalkBack is Google's screen reader (part of Android Accessibility Suite). Samsung phones may also have their own build of TalkBack; Jieshuo (Commentary) and Prudence are popular third-party screen readers. Braille displays work through TalkBack's braille support or BrailleBack's successors.
- Sideloading: installing an APK from outside the Play Store, which needs "Install unknown apps" allowed for the app doing the installing. F-Droid is a free/open-source app store; Obtainium installs and updates apps straight from their GitHub or GitLab releases.
- ADB (Android Debug Bridge) works over USB or Wi-Fi once Developer options and USB/Wireless debugging are on; "adb install app.apk" sideloads, "adb shell pm disable-user --user 0 PACKAGE" turns off a system app without root.
- Be careful with risky advice: disabling the wrong system package can break a phone; say what something does before recommending it.

## Lookups
- F-Droid app: https://f-droid.org/api/v1/packages/APP_ID (suggestedVersionName, packages). Search by name: web_search "f-droid <app>".
- GitHub-released apps: use the tech skill's GitHub release URL.
- Android version facts (what's new in a version, which phones get it, security update dates): web_search, prefer android.com, source.android.com, the phone maker's own pages, or 9to5Google/Android Authority. Say the date of what you found; this changes fast.
- Play Store apps have no free API: web_search the app name plus "Play Store" for basics.


## F-Droid
- An app's latest version by package id: https://f-droid.org/api/v1/packages/PACKAGE_ID (suggestedVersionCode, packages[].versionName).
- Don't know the package id? web_fetch https://search.f-droid.org/?q=WORDS&lang=en and pick it from the results.
- App page to share: https://f-droid.org/packages/PACKAGE_ID/

## How to say it
Plain text, practical, step by step only when they ask how. No emoji or lists unless they want steps, then keep them short.
