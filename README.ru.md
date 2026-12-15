# Online Satellite — бесплатное спутниковое ТВ онлайн без тарелки

🌐 **[فارسی](README.md) · [English](README.en.md) · [العربية](README.ar.md) · [Español](README.es.md) · [Русский](README.ru.md)**

<p align="center">
  <a href="https://amirkhorasani08.github.io/online-satellite/app/"><img src="https://img.shields.io/badge/web%20app-live-8b5cf6" alt="Web App"></a>
  <a href="https://github.com/amirkhorasani08/online-satellite/releases/latest"><img src="https://img.shields.io/github/v/release/amirkhorasani08/online-satellite?label=APK" alt="Release"></a>
  <img src="https://img.shields.io/badge/channels-20%2C000%2B-22d3ee" alt="Channels">
  <img src="https://img.shields.io/badge/themes-5-f5c451" alt="Themes">
  <img src="https://img.shields.io/badge/platforms-Android%20%7C%20Android%20TV%20%7C%20Web%20%7C%20Smart%20TV-34d399" alt="Platforms">
</p>

<p align="center"><img src="docs/screens/themes-phone.png" alt="Online Satellite themes" width="100%"></p>

> **Смотрите более 20 000 телеканалов и радиостанций из 185+ стран в прямом эфире на Android-смартфонах, Android TV, смарт-ТВ (LG webOS, Samsung) и в любом браузере. Бесплатно, с открытым исходным кодом, без регистрации.**

## 📲 Скачать и запустить

| Версия | Ссылка |
| --- | --- |
| 📱 Приложение для Android | [online-satellite.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite.apk) |
| 📺 Приложение для Android TV | [online-satellite-tv.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-tv.apk) |
| 📺 Приложение для LG TV (webOS) | [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk) — [инструкция](#-установка-на-телевизор-lg-webos) |
| 🤖 Telegram-бот (Mini App) | [@online_sat_bot](https://t.me/online_sat_bot) |
| 🌐 Веб-приложение для телефона (PWA) | [https://amirkhorasani08.github.io/online-satellite/app/](https://amirkhorasani08.github.io/online-satellite/app/) |
| 🖥️ Веб-приложение для ТВ (LG / Samsung / ТВ-браузер) | [https://amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/) |

## 📺 Установка на телевизор LG (webOS)

Пакет: [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk). После установки приложение появляется в списке приложений телевизора и само загружает списки каналов и исправления с сайта, так что переустанавливать его ради обновлений не нужно. LG не разрешает обычным пользователям ставить файлы с USB, поэтому нужен один из двух способов:

### Способ 1: Developer Mode (без root, любые модели)
1. Создайте бесплатный аккаунт на [webostv.developer.lge.com](https://webostv.developer.lge.com).
2. На телевизоре установите приложение **Developer Mode** из LG Content Store, войдите в этот аккаунт, включите **Dev Mode Status** и перезагрузите телевизор. Затем включите **Key Server** и запишите показанные IP и Passphrase.
3. На компьютере (Windows/macOS/Linux) с Node.js выполните (замените `TV_IP`; когда спросит, введите шестисимвольную Passphrase):

```sh
npm install -g @webos-tools/cli
ares-setup-device --add tv --info "host=TV_IP" --info "port=9922" --info "username=prisoner"
ares-novacom --device tv --getkey      # PASSPHRASE
curl -L -o online-satellite-webos.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
ares-install --device tv online-satellite-webos.ipk
```

4. Важно: у Developer Mode есть таймер. Нажмите **Extend** в приложении Developer Mode до его окончания, иначе установленные приложения удалятся.
5. Нужен графический интерфейс? [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) делает то же самое в пару кликов.

### Способ 2: Homebrew Channel (телевизор с root)
1. Телевизор должен быть рутирован и иметь Homebrew Channel. Проверьте модель и прошивку на [cani.rootmy.tv](https://cani.rootmy.tv).
2. В настройках Homebrew Channel включите **SSH Server**.
3. Подключитесь к телевизору по SSH с компьютера (пароль по умолчанию: `alpine`) и выполните:

```sh
ssh root@TV_IP
curl -L -o /tmp/os.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
luna-send-pub -i 'luna://com.webos.appInstallService/dev/install' '{"id":"com.ares.defaultName","ipkUrl":"/tmp/os.ipk","subscribe":true}'
```

4. На рутированном телевизоре нет таймера Developer Mode, поэтому приложение остаётся установленным.

> Без установки: откройте браузер телевизора и перейдите на [amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/).

## ✨ Возможности

- 📺 Более 20 000 каналов: новости, кино, спорт, музыка, детские
- 📻 Радио и русскоязычные каналы
- 🎨 5 тем: Неоновое стекло, Классический красный, Океан, Ночное золото, Светлая — с кнопкой смены темы в приложении, веб-версии и ТВ-версии
- ⏺️ Запись передач в MP4 с сохранением в галерею телефона
- ⭐ Избранное, поиск по всем каналам, качество HD
- 📺 ТВ-версия с полным управлением с пульта: пуск/пауза, полный экран, медиаклавиши
- 🌍 5 языков интерфейса: персидский, английский, арабский, русский, китайский

## 🏗 Как это работает

Полностью статично и без сервера: публичные IPTV-плейлисты загружаются в браузере, а видео идёт напрямую с источника. Веб-приложение размещено на GitHub Pages, Android-приложения открывают его, поэтому обновления доходят до всех сразу.

## 🔎 Ключевые слова

спутниковое ТВ онлайн, смотреть ТВ без тарелки, бесплатное IPTV, прямой эфир онлайн, IPTV приложение для Android TV, IPTV на LG webOS и Samsung

## ⚖️ Примечание

Проект лишь перечисляет публичные потоки из открытых IPTV-каталогов (например, iptv-org) и не хранит видео. Основан на открытом проекте Mahvareh Online.
