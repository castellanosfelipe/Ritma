import Foundation
import SwiftUI
import WidgetKit

struct WeekWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "RitmaWeek", provider: RitmaProvider()) { entry in
            RitmaSurface(entry: entry, section: .week)
        }
        .configurationDisplayName("Últimos 7 días")
        .description("Compara la proporción de metas alcanzadas cada día, incluido hoy.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct WeekView: View {
    let snapshot: RitmaSnapshot
    @Environment(\.widgetFamily) private var family

    var body: some View {
        let scheduled = snapshot.week.reduce(0) { $0 + $1.scheduled }
        let completed = snapshot.week.reduce(0) { $0 + $1.completed }
        let count = "\(completed) de \(scheduled)"
        if scheduled == 0 {
            WidgetMessage(icon: "calendar", title: "Sin metas", detail: "No hubo metas en los últimos 7 días.")
        } else if family == .systemMedium {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    RitmaTitle(text: "7 días")
                    Spacer(minLength: 4)
                    let percent = Int((100 * Double(completed) / Double(scheduled)).rounded())
                    Text("\(percent)%")
                        .font(.system(size: 33, weight: .bold, design: .rounded))
                        .monospacedDigit()
                    Text(count).font(.subheadline.bold())
                    Text("metas logradas").font(.caption).foregroundStyle(.secondary)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.74)
                .frame(width: 100, alignment: .leading)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Últimos siete días, \(count) metas logradas")
                chart
            }
        } else {
            VStack(alignment: .leading, spacing: 7) {
                RitmaTitle(text: "7 días")
                Text(count)
                    .font(.headline.bold())
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .accessibilityLabel("\(count) metas logradas")
                chart
            }
        }
    }

    private var chart: some View {
        HStack(spacing: family == .systemMedium ? 6 : 4) {
            ForEach(snapshot.week, id: \.date) { day in
                DayBar(day: day, today: day.date == snapshot.date)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Progreso por día")
    }
}

private struct DayBar: View {
    let day: RitmaDay
    let today: Bool

    // Una fecha civil ya viene calculada en la zona de la cuenta.
    private var weekday: (short: String, full: String) {
        let parts = day.date.split(separator: "-").compactMap { Int($0) }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        guard parts.count == 3,
              let date = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
        else { return ("–", day.date) }
        let days = [
            ("D", "domingo"), ("L", "lunes"), ("M", "martes"), ("X", "miércoles"),
            ("J", "jueves"), ("V", "viernes"), ("S", "sábado")
        ]
        return days[calendar.component(.weekday, from: date) - 1]
    }

    var body: some View {
        let label = weekday
        let fraction = min(1, max(0, Double(day.completed) / Double(max(1, day.scheduled))))
        let tint = fraction == 1 ? Color.ritmaMint : Color.ritmaViolet
        let result = day.scheduled > 0 ? "\(day.completed) de \(day.scheduled)" : "sin metas"
        VStack(spacing: 5) {
            GeometryReader { bounds in
                let height = bounds.size.height
                ZStack(alignment: .bottom) {
                    if day.scheduled > 0 {
                        Capsule().fill(Color.primary.opacity(0.09))
                        if fraction > 0 {
                            Capsule().fill(tint.gradient)
                                .frame(height: height * CGFloat(fraction))
                                .widgetAccentable()
                        }
                    } else {
                        Capsule().fill(Color.secondary.opacity(0.4)).frame(height: 3)
                    }
                }
                .frame(maxWidth: 17, maxHeight: .infinity, alignment: .bottom)
                .frame(width: bounds.size.width)
            }
            Text(label.short)
                .font(.caption2.weight(today ? .heavy : .medium))
                .foregroundStyle(today ? Color.primary : Color.secondary)
                .widgetAccentable(today)
                .minimumScaleFactor(0.7)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(today ? "Hoy" : label.full), \(result)")
    }
}
