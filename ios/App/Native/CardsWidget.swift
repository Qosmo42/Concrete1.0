// Минимальный виджет WidgetKit: открывает карту по умолчанию по deep link kartochki://fav.
// Данные карты в виджет не передаются (для этого нужен App Group); виджет-ярлык работает офлайн.
// Подключение: добавьте в Widget Extension target «CardsWidgets» вместе с CardsControl.swift.

import SwiftUI
import WidgetKit

struct CardsEntry: TimelineEntry {
    let date: Date
}

struct CardsProvider: TimelineProvider {
    func placeholder(in context: Context) -> CardsEntry {
        CardsEntry(date: Date())
    }

    func getSnapshot(in context: Context, completion: @escaping (CardsEntry) -> Void) {
        completion(CardsEntry(date: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CardsEntry>) -> Void) {
        let timeline = Timeline(entries: [CardsEntry(date: Date())], policy: .never)
        completion(timeline)
    }
}

struct CardsWidgetEntryView: View {
    var entry: CardsEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        Group {
            if family == .systemSmall {
                Link(destination: URL(string: "kartochki://fav")!) {
                    VStack(spacing: 6) {
                        Image(systemName: "creditcard.fill").font(.title2)
                        Text("Карта").font(.headline)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            } else {
                HStack {
                    Image(systemName: "barcode").font(.title)
                    VStack(alignment: .leading) {
                        Text("Карточки").font(.headline)
                        Text("Нажмите, чтобы показать карту").font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                }
                .padding()
                .widgetURL(URL(string: "kartochki://fav"))
            }
        }
        .containerBackground(.fill.tertiary, for: .widget)
    }
}

@main
struct CardsWidgetBundle: WidgetBundle {
    var body: some Widget {
        CardsWidget()
        if #available(iOS 18.0, *) {
            CardsControlWidget()
        }
    }
}

struct CardsWidget: Widget {
    let kind = "ru.kartochki.app.widget.favorite"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: CardsProvider()) { entry in
            CardsWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Карта по умолчанию")
        .description("Быстрый переход к карте в «Карточках».")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
