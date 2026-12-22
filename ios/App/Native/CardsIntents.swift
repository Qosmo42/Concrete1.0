// App Intents для «Карточек»: Action Button, Shortcuts, Siri и Control Widget (iOS 18+).
//
// Как подключить: откройте ios/App/App.xcworkspace (или App.xcodeproj) в Xcode на Mac,
// добавьте этот файл в таргет приложения «App» (File → Add Files to "App"…).
// Файл не добавлен в project.pbxproj автоматически, потому что проект собирается на macOS.

import AppIntents
import UIKit

@available(iOS 16.0, *)
struct ShowFavoriteCardIntent: AppIntent {
    static var title: LocalizedStringResource = "Открыть карту"
    static var description = IntentDescription("Открывает карту по умолчанию в приложении «Карточки».")
    static var openAppWhenRun: Bool = true

    func perform() async throws -> some IntentResult {
        await MainActor.run {
            if let url = URL(string: "kartochki://fav") {
                UIApplication.shared.open(url)
            }
        }
        return .result()
    }
}

@available(iOS 16.0, *)
struct AddCardIntent: AppIntent {
    static var title: LocalizedStringResource = "Добавить карту"
    static var description = IntentDescription("Открывает экран добавления новой карты.")
    static var openAppWhenRun: Bool = true

    func perform() async throws -> some IntentResult {
        await MainActor.run {
            if let url = URL(string: "kartochki://add") {
                UIApplication.shared.open(url)
            }
        }
        return .result()
    }
}

@available(iOS 16.0, *)
struct CardsShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: ShowFavoriteCardIntent(),
            phrases: [
                "Открыть карту в \(.applicationName)",
                "Показать карту в \(.applicationName)",
                "Моя карта в \(.applicationName)"
            ],
            shortTitle: "Карта",
            systemImageName: "creditcard"
        )
        AppShortcut(
            intent: AddCardIntent(),
            phrases: [
                "Добавить карту в \(.applicationName)",
                "Новая карта в \(.applicationName)"
            ],
            shortTitle: "Добавить карту",
            systemImageName: "plus.rectangle.on.rectangle"
        )
    }
}
