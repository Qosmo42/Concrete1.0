# Нативная оболочка iOS

Проект сгенерирован Capacitor (`ios/App`). Полноценная сборка возможна только на macOS с Xcode 16+.

## Что уже подключено

- `Info.plist`: URL-схема `kartochki://` (deep links `kartochki://fav`, `kartochki://c/<id>`, `kartochki://add`, `kartochki://settings`), разрешение камеры `NSCameraUsageDescription`.
- Capacitor-плагины `@capacitor/app` (обработка deep links) и `@capacitor/haptics`.
- JS-мост `CardsNative` (`setBrightness`, `setKeepAwake`, `syncQuickAccess`, `pinWidget`, `openWalletPass`). На iOS `setBrightness`/`setKeepAwake`/`syncQuickAccess` пока не имеют Swift-реализации и тихо игнорируются (класс `CardsNativePlugin.swift` нужно добавить при необходимости; `keepAwake` на iOS работает через `UIApplication.shared.isIdleTimerDisabled`).

## Как включить Action Button, Shortcuts, Siri и виджеты

1. Откройте `ios/App/App.xcodeproj` в Xcode.
2. Добавьте `Native/CardsIntents.swift` в таргет приложения **App** (File → Add Files to "App"…, отметьте Target Membership «App»). После этого:
   - в «Командах»/Siri появятся фразы «Открыть карту в Карточках», «Добавить карту в Карточках»;
   - интент `ShowFavoriteCardIntent` можно выбрать в `Настройки → Кнопка «Action»` или в приложении «Команды» (iOS 16+).
3. Создайте Widget Extension target **CardsWidgets** (File → New → Target → Widget Extension, снимите «Include Configuration Intent»).
   - Удалите сгенерированные файлы виджета и добавьте `Native/CardsWidget.swift`, `Native/CardsControl.swift` и `Native/CardsIntents.swift` в таргет **CardsWidgets** (и в **App**, чтобы интенты были общими).
   - В iOS 18 `CardsControlWidget` появится в списке элементов Центра управления; его можно назначить на кнопку «Action» (`Настройки → Кнопка «Action» → Элемент управления`).
4. Для передачи данных карт в виджет-код (PNG штрих-кода) создайте App Group `group.ru.kartochki.app` для обоих таргетов и допишите запись `quickaccess.json`/PNG в `UserDefaults(suiteName:)` + контейнер. Сейчас виджет-ярлык показывает только кнопку перехода к карте.
5. Для Universal Links (`https://kartochki.app/...`) включите Associated Domains `applinks:kartochki.app` и разместите `apple-app-site-association` на домене.

## Сборка

```bash
# на macOS
cd ios/App
xcodebuild -workspace App.xcworkspace -scheme App -configuration Debug -sdk iphonesimulator
```

На Windows `ios/App/CapApp-SPM/symlinks` не создаётся из-за прав на символические ссылки — ошибка `cap sync ios` про symlink ожидаема; синхронизацию выполняйте на macOS.
