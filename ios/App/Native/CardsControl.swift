// Control Widget для Центра управления и кнопки «Action» (iOS 18+).
// Подключение: создайте в Xcode Widget Extension target «CardsWidgets»,
// добавьте этот файл и CardsIntents.swift в оба таргета (приложение и расширение).

import AppIntents
import SwiftUI
import WidgetKit

@available(iOS 18.0, *)
struct CardsControlWidget: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ru.kartochki.app.control.favorite") {
            ControlWidgetButton(action: ShowFavoriteCardIntent()) {
                Label("Карта", systemImage: "creditcard")
            }
        }
        .displayName("Карта по умолчанию")
        .description("Открывает карту по умолчанию в «Карточках».")
    }
}
