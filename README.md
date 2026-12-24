<div align="center">

**🇷🇺 Русский**

</div>

<div align="center">
	<br />
	<p>
		<img width="1729" height="910" alt="tgwsproxy" src="https://raw.githubusercontent.com/Flowseal/tg-ws-proxy/main/docs/images/workflow.png" />
	</p>
</div>

##

> [!TIP]
>
> ### 🎉 Поддержать меня
>
> **USDT (TRC20)**: `THCoghAnqCdY8E8fDiLrCVyUc1mYS8nvu1`  
> **BTC**: `bc1qkxg880th3de0jrnu0lzj8ht5zy5edmhzj96zf0`  
> **ETH**: `0x93a8D618cc7393ed7EAa2d76a9Dcc72dA4db3d15`  

# TG WS Proxy

**Локальный MTProto-прокси** для Telegram Desktop, который **ускоряет работу Telegram**, перенаправляя трафик через WebSocket-соединения. Данные передаются в том же зашифрованном виде, а для работы не нужны сторонние серверы.

<picture>
  <source srcset="https://raw.githubusercontent.com/Flowseal/tg-ws-proxy/main/docs/images/preview-dark.png" media="(prefers-color-scheme: dark)">
  <img src="https://raw.githubusercontent.com/Flowseal/tg-ws-proxy/main/docs/images/preview-white.png">
</picture>

## Навигация

- **🚀 Быстрый старт**
  - **[Windows](#windows-быстрый-вход)**
  - **[macOS](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/README.macos.md)**
  - **[Linux](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/README.linux.md)**
  - **[Docker](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/README.docker.md)**
- [Настройка Cloudflare Worker'а (бесплатный аналог CF-прокси)](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/CfWorker.md)
- [Настройка Cloudflare-домена (CF-прокси)](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/CfProxy.md)
- [Тестовое окружение Telegram (тестовые DC)](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/TestDc.md)
- [Fake TLS + upstream в Nginx](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/FakeTlsNginx.md)
- [Файлы конфигурации Tray-приложения](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/TrayConfig.md)
- [Установка из исходников](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/BuildFromSource.md)
- [Руководство для контрибьюторов](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/CONTRIBUTING.md)

## Windows: быстрый вход

Перейдите на [страницу релизов](../../releases) и скачайте:

- `TgWsProxy_windows.exe` (Windows 10+ x64)
- `TgWsProxy_windows_arm64.exe` (Windows 10+ ARM64)
- `TgWsProxy_windows_7_64bit.exe` (Windows 7 x64)
- `TgWsProxy_windows_7_32bit.exe` (Windows 7 x32)

При первом запуске откроется окно с инструкцией по подключению Telegram Desktop. **Приложение сворачивается в системный трей.**

### Меню трея

- **Открыть в Telegram** — автоматически настроить прокси через ссылку `tg://proxy`
- **Скопировать ссылку** — скопировать ссылку для подключения
- **Перезапустить прокси** — перезапуск без выхода из приложения
- **Настройки...** — GUI-редактор конфигурации (версия приложения, опциональная проверка обновлений с GitHub)
- **Открыть логи** — открыть файл логов
- **Выход** — остановить прокси и закрыть приложение

### Настройка Telegram Desktop

**Автоматическая настройка**

Щелкните правой кнопкой мыши по значку в трее и выберите **«Открыть в Telegram»**.

Если не сработало (Telegram не открылся с подключением), выполните шаги ниже:

1. Щелкните правой кнопкой мыши по значку в трее и выберите **«Скопировать ссылку»**
2. Отправьте ссылку в «Избранное» в Telegram и нажмите по ней левой кнопкой мыши
3. Подключитесь

**Ручная настройка**

1. Telegram → **Настройки** → **Продвинутые настройки** → **Тип подключения** → **Прокси**
2. Добавьте прокси:
   - **Тип:** MTProto
   - **Сервер:** `127.0.0.1` (или переопределенный вами)
   - **Порт:** `1443` (или переопределенный вами)
   - **Secret:** из настроек или логов

## Как это работает

```
Telegram Desktop → MTProto Proxy (127.0.0.1:1443) → WebSocket → Telegram DC
```

1. Приложение поднимает MTProto прокси на `127.0.0.1:1443`
2. Перехватывает подключения к IP-адресам Telegram
3. Извлекает DC ID из MTProto obfuscation init-пакета
4. Устанавливает WebSocket-соединение (TLS) к соответствующему DC через домены Telegram
5. Если WS недоступен (302 redirect) — автоматически переключается на CfProxy / прямое TCP-соединение

> [!IMPORTANT] 
> ### Не грузит фото/видео?
> **Удалите в настройках прокси в DC → IP всё, кроме `4:149.154.167.220`**  
> **Если это не помогло, полностью очистите это поле**  
> Подобная проблема встречается на аккаунтах без Premium  
> Если это не помогло, настройте собственный домен по инструкции: [CfProxy.md](https://github.com/Flowseal/tg-ws-proxy/blob/main/docs/RU/CfProxy.md)

## Автоматическая сборка

Проект содержит спецификации PyInstaller (`packaging/windows.spec`, `packaging/macos.spec`, `packaging/linux.spec`) и GitHub Actions workflow для автоматической сборки.

Минимально поддерживаемые версии ОС для текущих бинарных сборок:

- Windows 10+ x64 для `TgWsProxy_windows.exe`
- Windows 10+ ARM64 для `TgWsProxy_windows_arm64.exe`
- Windows 7 (x64) для `TgWsProxy_windows_7_64bit.exe`
- Windows 7 (x32) для `TgWsProxy_windows_7_32bit.exe`
- Intel macOS 10.15+
- Apple Silicon macOS 11.0+
- Linux x86_64 (требуется AppIndicator для системного трея)

## Контрибьюторы

Спасибо всем, кто помогает развивать проект ❤️

<a href="https://github.com/Flowseal/tg-ws-proxy/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=Flowseal/tg-ws-proxy" />
</a>

## Лицензия

[MIT License](./LICENSE)

## Популярные запросы

TG WS Proxy скачать, TG WS Proxy 1.12.0, tg-ws-proxy, прокси для Telegram, MTProto прокси, Telegram без VPN, Telegram не грузит фото и видео, обход блокировок Telegram, ускорение Telegram, WebSocket прокси, Cloudflare прокси, DPI bypass.

_Обновлено: 24 December 2026_
