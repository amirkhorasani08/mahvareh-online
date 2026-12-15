# Online Satellite — Free Live Satellite TV Without a Dish

🌐 **[فارسی](README.md) · [English](README.en.md) · [العربية](README.ar.md) · [Español](README.es.md) · [Русский](README.ru.md)**

<p align="center">
  <a href="https://amirkhorasani08.github.io/online-satellite/app/"><img src="https://img.shields.io/badge/web%20app-live-8b5cf6" alt="Web App"></a>
  <a href="https://github.com/amirkhorasani08/online-satellite/releases/latest"><img src="https://img.shields.io/github/v/release/amirkhorasani08/online-satellite?label=APK" alt="Release"></a>
  <img src="https://img.shields.io/badge/channels-20%2C000%2B-22d3ee" alt="Channels">
  <img src="https://img.shields.io/badge/themes-5-f5c451" alt="Themes">
  <img src="https://img.shields.io/badge/platforms-Android%20%7C%20Android%20TV%20%7C%20Web%20%7C%20Smart%20TV-34d399" alt="Platforms">
</p>

<p align="center"><img src="docs/screens/themes-phone.png" alt="Online Satellite themes" width="100%"></p>

> **Watch 20,000+ live TV and radio channels from 185+ countries, including 283 Persian channels, on Android phones, Android TV, smart TVs (LG webOS, Samsung) and any browser. Free, open source, no sign-up.**

## 📲 Download & run

| Version | Link |
| --- | --- |
| 📱 Android app | [online-satellite.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite.apk) |
| 📺 Android TV app | [online-satellite-tv.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-tv.apk) |
| 📺 LG TV app (webOS) | [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk) — [install guide](#-install-on-lg-tv-webos) |
| 🤖 Telegram bot (Mini App) | [@online_sat_bot](https://t.me/online_sat_bot) |
| 🌐 Phone web app (PWA) | [https://amirkhorasani08.github.io/online-satellite/app/](https://amirkhorasani08.github.io/online-satellite/app/) |
| 🖥️ TV web app (LG / Samsung / TV browser) | [https://amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/) |

## 📺 Install on LG TV (webOS)

Package: [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk). After install the app shows up in the TV's app list, and it pulls channel lists and fixes from the site by itself, so you never reinstall for updates. LG doesn't let regular users install files from USB, so use one of these two methods:

### Method 1: Developer Mode (no root, every model)
1. Create a free account at [webostv.developer.lge.com](https://webostv.developer.lge.com).
2. On the TV, install the **Developer Mode** app from the LG Content Store, sign in with that account, turn **Dev Mode Status** on and restart the TV. Then turn **Key Server** on and note the IP and Passphrase it shows.
3. On a computer (Windows/macOS/Linux) with Node.js, run (replace `TV_IP`; enter the six-character Passphrase when asked):

```sh
npm install -g @webos-tools/cli
ares-setup-device --add tv --info "host=TV_IP" --info "port=9922" --info "username=prisoner"
ares-novacom --device tv --getkey      # PASSPHRASE
curl -L -o online-satellite-webos.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
ares-install --device tv online-satellite-webos.ipk
```

4. Important: Developer Mode has a timer. Press **Extend** in the Developer Mode app before it runs out, or installed apps are removed.
5. Prefer a GUI? [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) does the same in a few clicks.

### Method 2: Homebrew Channel (rooted TV)
1. Your TV must be rooted with Homebrew Channel installed. Check your model and firmware at [cani.rootmy.tv](https://cani.rootmy.tv).
2. In Homebrew Channel settings, turn **SSH Server** on.
3. SSH into the TV from a computer (default password: `alpine`) and run:

```sh
ssh root@TV_IP
curl -L -o /tmp/os.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
luna-send-pub -i 'luna://com.webos.appInstallService/dev/install' '{"id":"com.ares.defaultName","ipkUrl":"/tmp/os.ipk","subscribe":true}'
```

4. A rooted TV has no Developer Mode timer, so the app stays installed.

> No install: open the TV's web browser and go to [amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/).

## ✨ Features

- 📺 20,000+ live channels: news, movies, sports, music, kids
- 🇮🇷 Dedicated Persian-language and radio categories
- 🎨 5 themes: Neon Glass, Classic Red, Ocean, Night Gold, Light — with a theme switch in the app, web app and TV version
- ⏺️ Record shows to MP4 and save them to your phone gallery
- ⭐ Favorites, search across all channels, HD quality
- 📺 TV version with full remote control: play/pause, full screen, media keys
- 🌍 5 interface languages: Persian, English, Arabic, Russian, Chinese

## 🏗 How it works

Fully static and serverless: public IPTV playlists are fetched and parsed in the browser, and video streams play directly from the source. The web app is hosted on GitHub Pages and the Android apps load it, so every update reaches everyone instantly.

## 🔎 Keywords

online satellite TV, watch satellite TV without dish, free IPTV player, live Persian TV, Android TV IPTV app, LG webOS IPTV, Samsung smart TV live channels

## ⚖️ Note

This project only lists public streams from public IPTV directories (such as iptv-org) and hosts no video itself. Built on the open-source Mahvareh Online project.
