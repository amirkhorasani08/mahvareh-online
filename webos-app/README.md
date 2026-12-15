# Online Satellite — LG webOS TV app

A small webOS launcher (`type: web`) that opens the TV web app on GitHub Pages
(`https://amirkhorasani08.github.io/online-satellite/tv/?webos=1`), the same way the
Android TV app does. Channel lists and fixes update from the site with no reinstall.
`disableBackHistoryAPI` is on, so the remote's Back key (461) reaches the app:
player → grid, and Back on the home grid closes the app. When the TV is offline it shows a
retry screen.

Install guide (Developer Mode or Homebrew Channel): [فارسی](../README.md#-نصب-روی-تلویزیون-lg-webos) ·
[English](../README.en.md#-install-on-lg-tv-webos) · [العربية](../README.ar.md#-التثبيت-على-تلفزيون-lg-webos) ·
[Español](../README.es.md#-instalar-en-tv-lg-webos) · [Русский](../README.ru.md#-установка-на-телевизор-lg-webos)

## Build

```sh
npm install -g @webos-tools/cli
ares-package webos-app -o release-apks
mv release-apks/com.amirkhorasani08.onlinesatellite_*_all.ipk release-apks/online-satellite-webos.ipk
```

Publishing a GitHub release attaches `release-apks/*.ipk` (workflow `attach-apks.yml`).
