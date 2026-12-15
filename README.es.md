# Online Satellite — TV satelital en vivo gratis y sin antena

🌐 **[فارسی](README.md) · [English](README.en.md) · [العربية](README.ar.md) · [Español](README.es.md) · [Русский](README.ru.md)**

<p align="center">
  <a href="https://amirkhorasani08.github.io/online-satellite/app/"><img src="https://img.shields.io/badge/web%20app-live-8b5cf6" alt="Web App"></a>
  <a href="https://github.com/amirkhorasani08/online-satellite/releases/latest"><img src="https://img.shields.io/github/v/release/amirkhorasani08/online-satellite?label=APK" alt="Release"></a>
  <img src="https://img.shields.io/badge/channels-20%2C000%2B-22d3ee" alt="Channels">
  <img src="https://img.shields.io/badge/themes-5-f5c451" alt="Themes">
  <img src="https://img.shields.io/badge/platforms-Android%20%7C%20Android%20TV%20%7C%20Web%20%7C%20Smart%20TV-34d399" alt="Platforms">
</p>

<p align="center"><img src="docs/screens/themes-phone.png" alt="Online Satellite themes" width="100%"></p>

> **Mira más de 20.000 canales de TV y radio en vivo de más de 185 países en móviles Android, Android TV, smart TV (LG webOS, Samsung) y cualquier navegador. Gratis, de código abierto y sin registro.**

## 📲 Descargar y usar

| Versión | Enlace |
| --- | --- |
| 📱 App Android | [online-satellite.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite.apk) |
| 📺 App Android TV | [online-satellite-tv.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-tv.apk) |
| 📺 App para TV LG (webOS) | [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk) — [guía de instalación](#-instalar-en-tv-lg-webos) |
| 🤖 Bot de Telegram (Mini App) | [@online_sat_bot](https://t.me/online_sat_bot) |
| 🌐 App web para móvil (PWA) | [https://amirkhorasani08.github.io/online-satellite/app/](https://amirkhorasani08.github.io/online-satellite/app/) |
| 🖥️ App web para TV (LG / Samsung / navegador de TV) | [https://amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/) |

## 📺 Instalar en TV LG (webOS)

Paquete: [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk). Tras instalarla, la app aparece en la lista de apps del televisor y descarga sola las listas de canales y correcciones desde el sitio, así que no hace falta reinstalar para actualizar. LG no permite a usuarios normales instalar archivos desde USB, así que usa uno de estos dos métodos:

### Método 1: Developer Mode (sin root, todos los modelos)
1. Crea una cuenta gratuita en [webostv.developer.lge.com](https://webostv.developer.lge.com).
2. En el TV, instala la app **Developer Mode** desde LG Content Store, inicia sesión con esa cuenta, activa **Dev Mode Status** y reinicia el TV. Luego activa **Key Server** y anota la IP y la Passphrase que muestra.
3. En un ordenador (Windows/macOS/Linux) con Node.js, ejecuta (cambia `TV_IP`; escribe la Passphrase de seis caracteres cuando la pida):

```sh
npm install -g @webos-tools/cli
ares-setup-device --add tv --info "host=TV_IP" --info "port=9922" --info "username=prisoner"
ares-novacom --device tv --getkey      # PASSPHRASE
curl -L -o online-satellite-webos.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
ares-install --device tv online-satellite-webos.ipk
```

4. Importante: Developer Mode tiene un temporizador. Pulsa **Extend** en la app Developer Mode antes de que se agote, o se borrarán las apps instaladas.
5. ¿Prefieres una interfaz gráfica? [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) hace lo mismo en pocos clics.

### Método 2: Homebrew Channel (TV rooteado)
1. El TV debe estar rooteado y tener Homebrew Channel instalado. Comprueba tu modelo y firmware en [cani.rootmy.tv](https://cani.rootmy.tv).
2. En los ajustes de Homebrew Channel, activa **SSH Server**.
3. Conéctate por SSH al TV desde un ordenador (contraseña por defecto: `alpine`) y ejecuta:

```sh
ssh root@TV_IP
curl -L -o /tmp/os.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
luna-send-pub -i 'luna://com.webos.appInstallService/dev/install' '{"id":"com.ares.defaultName","ipkUrl":"/tmp/os.ipk","subscribe":true}'
```

4. Un TV rooteado no tiene temporizador de Developer Mode, así que la app se queda instalada.

> Sin instalar: abre el navegador del TV y ve a [amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/).

## ✨ Funciones

- 📺 Más de 20.000 canales en vivo: noticias, cine, deportes, música, infantiles
- 📻 Categoría de radio y canales en español
- 🎨 5 temas: Neón cristal, Rojo clásico, Océano, Oro nocturno, Claro — con botón para cambiar de tema en la app, la web y la versión TV
- ⏺️ Graba programas en MP4 y guárdalos en la galería del móvil
- ⭐ Favoritos, búsqueda en todos los canales, calidad HD
- 📺 Versión TV con control remoto completo: reproducir/pausar, pantalla completa, teclas multimedia
- 🌍 5 idiomas de interfaz: persa, inglés, árabe, ruso, chino

## 🏗 Cómo funciona

Totalmente estático y sin servidor: las listas IPTV públicas se leen en el navegador y el vídeo se reproduce directamente desde la fuente. La app web está en GitHub Pages y las apps Android la cargan, así que cada actualización llega a todos al instante.

## 🔎 Palabras clave

TV satelital online, ver televisión sin antena, IPTV gratis, canales en vivo gratis, app IPTV para Android TV, IPTV en LG webOS y Samsung

## ⚖️ Nota

Este proyecto solo lista transmisiones públicas de directorios IPTV públicos (como iptv-org) y no aloja vídeo. Basado en el proyecto de código abierto Mahvareh Online.
