import Foundation
import SwiftUI
import WidgetKit

struct TodayWidget: Widget {
    private var families: [WidgetFamily] {
        #if os(iOS)
        [.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular]
        #else
        [.systemSmall, .systemMedium, .systemLarge]
        #endif
    }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "RitmaToday", provider: RitmaProvider()) { entry in
            RitmaSurface(entry: entry, section: .today)
        }
        .configurationDisplayName("Hoy")
        .description("Revisa las metas de hoy y cuánto te falta para alcanzarlas.")
        .supportedFamilies(families)
    }
}

struct TodayView: View {
    let snapshot: RitmaSnapshot
    let updated: Date
    @Environment(\.widgetFamily) private var family

    private var count: String { "\(snapshot.completed) de \(snapshot.scheduled)" }
    private var status: String {
        let pending = snapshot.scheduled - snapshot.completed
        if pending == 0 { return "¡Todo listo por hoy!" }
        return pending == 1 ? "Te queda un hábito" : "Te quedan \(pending) hábitos"
    }

    @ViewBuilder var body: some View {
        if snapshot.scheduled == 0 {
            WidgetMessage(icon: "leaf.fill", title: "Día libre", detail: "Hoy no tienes metas programadas.")
        } else {
            #if os(iOS)
            if family == .accessoryCircular {
                ProgressDial(snapshot: snapshot)
            } else if family == .accessoryRectangular {
                HStack(spacing: 8) {
                    ProgressDial(snapshot: snapshot).frame(width: 44, height: 44)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Hoy · \(count)").font(.headline).minimumScaleFactor(0.72)
                        Text(snapshot.habits.first(where: { $0.value < $0.target })?.name ?? status)
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    .lineLimit(1)
                }
            } else {
                home
            }
            #else
            home
            #endif
        }
    }

    @ViewBuilder private var home: some View {
        switch family {
        case .systemMedium:
            HStack(spacing: 14) {
                summary.frame(width: 87)
                Divider()
                HabitRows(snapshot: snapshot, compact: true)
            }
        case .systemLarge:
            large
        default:
            summary
        }
    }

    private var summary: some View {
        VStack(spacing: 6) {
            RitmaTitle(text: "Hoy")
            ProgressDial(snapshot: snapshot)
            Text(count).font(.subheadline.bold()).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Hoy, \(count) hábitos completados. \(status)")
    }

    private var large: some View {
        VStack(spacing: 12) {
            HStack {
                RitmaTitle(text: "Hábitos de hoy")
                Spacer()
                Text(updated, style: .time)
                    .environment(\.timeZone, TimeZone(identifier: snapshot.timezone) ?? .current)
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                    .accessibilityHint("Hora de actualización")
            }
            HStack(spacing: 15) {
                ProgressDial(snapshot: snapshot).frame(width: 72, height: 72)
                VStack(alignment: .leading, spacing: 2) {
                    Text(count).font(.title.bold()).monospacedDigit()
                    Text(status).font(.subheadline).foregroundStyle(.secondary)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                Spacer(minLength: 0)
            }
            HabitRows(snapshot: snapshot, compact: false)
        }
    }
}

private struct ProgressDial: View {
    let snapshot: RitmaSnapshot

    var body: some View {
        let fraction = min(1, max(0, Double(snapshot.completed) / Double(max(1, snapshot.scheduled))))
        let percent = Int((100 * fraction).rounded())
        let tint = fraction == 1 ? Color.ritmaMint : Color.ritmaViolet
        GeometryReader { bounds in
            let diameter = max(1, min(bounds.size.width, bounds.size.height))
            let weight = max(3, diameter * 0.105)
            ZStack {
                Circle().stroke(Color.primary.opacity(0.09), lineWidth: weight)
                if fraction > 0 {
                    Circle()
                        .trim(from: 0, to: CGFloat(fraction))
                        .stroke(tint.gradient, style: StrokeStyle(lineWidth: weight, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                        .widgetAccentable()
                }
                Text("\(percent)%")
                    .font(.system(size: diameter * 0.245, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.74)
            }
            .padding(weight / 2)
            .frame(width: diameter, height: diameter)
            .position(x: bounds.size.width / 2, y: bounds.size.height / 2)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Hoy, \(percent) por ciento completado")
    }
}

private struct HabitRows: View {
    let snapshot: RitmaSnapshot
    let compact: Bool
    @ScaledMetric(relativeTo: .caption) private var compactLine: CGFloat = 15
    @ScaledMetric(relativeTo: .subheadline) private var regularLine: CGFloat = 18

    private var spacing: CGFloat { compact ? 10 : 8 }

    private func visibleRows(height: CGFloat) -> Int {
        let row = compact ? compactLine + 9 : regularLine + 10
        let total = min(compact ? 3 : 6, snapshot.habits.count)
        let room = Int((height + spacing) / (row + spacing))
        if !compact && min(room, total) < snapshot.scheduled {
            // Reserva una línea para indicar que hay más hábitos en la aplicación.
            let withFooter = Int((height - compactLine) / (row + spacing))
            return min(total, max(1, withFooter))
        }
        return min(total, max(1, room))
    }

    var body: some View {
        GeometryReader { bounds in
            let limit = visibleRows(height: bounds.size.height)
            VStack(spacing: spacing) {
                ForEach(0..<limit, id: \.self) { index in
                    HabitRow(habit: snapshot.habits[index], compact: compact)
                }
                if !compact && snapshot.scheduled > limit {
                    Text("Ver los \(snapshot.scheduled) hábitos en Ritma")
                        .font(.caption2.bold())
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

private struct HabitRow: View {
    let habit: RitmaHabit
    let compact: Bool

    private var done: Bool { habit.value >= habit.target }
    private var tint: Color {
        if done { return .ritmaMint }
        guard habit.color.hasPrefix("#"), habit.color.count == 7,
              let hex = UInt32(habit.color.dropFirst(), radix: 16) else { return .ritmaViolet }
        return Color(
            red: Double((hex >> 16) & 255) / 255,
            green: Double((hex >> 8) & 255) / 255,
            blue: Double(hex & 255) / 255
        )
    }
    private var amount: String {
        let value = habit.value.formatted(.number.precision(.fractionLength(0...2)))
        let target = habit.target.formatted(.number.precision(.fractionLength(0...2)))
        return "\(value)/\(target) \(habit.unit)"
    }

    var body: some View {
        let ratio = habit.target > 0 ? min(1, max(0, habit.value / habit.target)) : 0
        VStack(spacing: 5) {
            HStack(spacing: 4) {
                if done {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(tint)
                }
                Text(habit.name).fontWeight(.semibold)
                if habit.weekly {
                    Image(systemName: "calendar").foregroundStyle(.secondary)
                }
                Spacer(minLength: 1)
                Text(amount)
                    .font(compact ? .caption2 : .caption)
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
                    .minimumScaleFactor(0.8)
            }
            .lineLimit(1)
            .font(compact ? .caption : .subheadline)
            GeometryReader { bounds in
                Capsule().fill(Color.primary.opacity(0.09))
                Capsule().fill(tint)
                    .frame(width: bounds.size.width * CGFloat(ratio))
                    .widgetAccentable()
            }
            .frame(height: compact ? 4 : 5)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(habit.name), \(habit.weekly ? "semanal" : "diario"), \(amount), \(done ? "completado" : "pendiente")")
    }
}
