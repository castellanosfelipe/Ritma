import Foundation
import SwiftUI
import WidgetKit

@main
struct RitmaWidgets: WidgetBundle {
    var body: some Widget {
        TodayWidget()
        WeekWidget()
    }
}

struct RitmaEntry: TimelineEntry, Sendable {
    enum State: Sendable {
        case ready(RitmaSnapshot)
        case unlinked, expired, unavailable, newDay
    }

    let date: Date
    let state: State

    static var preview: Self { Self(date: .now, state: .ready(.sample)) }
}

struct RitmaProvider: TimelineProvider {
    func placeholder(in context: Context) -> RitmaEntry { .preview }

    func getSnapshot(in context: Context, completion: @escaping @Sendable (RitmaEntry) -> Void) {
        if context.isPreview {
            completion(.preview)
        } else {
            Task { completion(await Self.load()) }
        }
    }

    func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<RitmaEntry>) -> Void) {
        if context.isPreview {
            completion(Timeline(entries: [.preview], policy: .never))
            return
        }
        Task {
            let entry = await Self.load()
            var entries = [entry]
            let policy: TimelineReloadPolicy
            switch entry.state {
            case .ready(let snapshot):
                var calendar = Calendar(identifier: .gregorian)
                calendar.timeZone = TimeZone(identifier: snapshot.timezone) ?? .current
                let refresh = entry.date.addingTimeInterval(45 * 60)
                if let midnight = calendar.dateInterval(of: .day, for: entry.date)?.end {
                    // Si WidgetKit aplaza la descarga, no presentar el día anterior como «Hoy».
                    entries.append(RitmaEntry(date: midnight, state: .newDay))
                    policy = .after(min(refresh, midnight))
                } else {
                    policy = .after(refresh)
                }
            case .unavailable, .newDay:
                policy = .after(entry.date.addingTimeInterval(30 * 60))
            case .unlinked, .expired:
                // La aplicación solicita una recarga al vincular o desvincular el dispositivo.
                policy = .never
            }
            completion(Timeline(entries: entries, policy: policy))
        }
    }

    private static func load() async -> RitmaEntry {
        let state: RitmaEntry.State
        do {
            state = .ready(try await RitmaService.today())
        } catch RitmaError.unlinked {
            state = .unlinked
        } catch RitmaError.expired {
            state = .expired
        } catch {
            state = .unavailable
        }
        return RitmaEntry(date: .now, state: state)
    }
}

struct RitmaSurface: View {
    enum Section {
        case today, week
    }

    let entry: RitmaEntry
    let section: Section
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetRenderingMode) private var mode

    private var destination: URL? {
        switch entry.state {
        case .unlinked, .expired: URL(string: "ritma://vincular")
        default: URL(string: section == .today ? "ritma://hoy" : "ritma://estadisticas")
        }
    }

    var body: some View {
        Group {
            switch entry.state {
            case .ready(let snapshot):
                Group {
                    if section == .today {
                        TodayView(snapshot: snapshot, updated: entry.date)
                    } else {
                        WeekView(snapshot: snapshot)
                    }
                }
                .privacySensitive()
            case .unlinked:
                WidgetMessage(icon: "link", title: "Vincula Ritma", detail: "Abre la app para conectar tu cuenta.")
            case .expired:
                WidgetMessage(icon: "link", title: "Vuelve a vincular", detail: "Solicita un código nuevo en Ritma.")
            case .unavailable:
                WidgetMessage(icon: "arrow.clockwise", title: "Sin actualizar", detail: "Abre Ritma para reintentar.")
            case .newDay:
                WidgetMessage(icon: "sunrise.fill", title: "Nuevo día", detail: "Abre Ritma para ver tu progreso.")
            }
        }
        .fontDesign(.rounded)
        .widgetURL(destination)
        .containerBackground(for: .widget) {
            if mode == .fullColor {
                LinearGradient(
                    colors: scheme == .dark
                        ? [Color(red: 0.12, green: 0.11, blue: 0.17), Color(red: 0.19, green: 0.15, blue: 0.30)]
                        : [.white, Color(red: 0.94, green: 0.92, blue: 1)],
                    startPoint: .topLeading, endPoint: .bottomTrailing
                )
            } else {
                Color.clear
            }
        }
    }
}

struct WidgetMessage: View {
    let icon: String
    let title: String
    let detail: String
    @Environment(\.widgetFamily) private var family

    var body: some View {
        Group {
            #if os(iOS)
            if family == .accessoryCircular {
                Image(systemName: icon).font(.title2)
            } else if family == .accessoryRectangular {
                Label(title, systemImage: icon).font(.headline)
            } else {
                message
            }
            #else
            message
            #endif
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(title). \(detail)")
    }

    private var message: some View {
        VStack(spacing: 6) {
            Image(systemName: icon)
                .font(.title2.weight(.semibold))
                .foregroundStyle(Color.ritmaViolet)
                .widgetAccentable()
            Text(title).font(.headline)
            Text(detail).font(.caption).foregroundStyle(.secondary)
        }
        .multilineTextAlignment(.center)
        .minimumScaleFactor(0.78)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

extension Color {
    static let ritmaViolet = Color(red: 0.46, green: 0.29, blue: 0.88)
    static let ritmaMint = Color(red: 0.10, green: 0.70, blue: 0.51)
}

// El mismo trazo que usa el logotipo de la aplicación.
private struct RitmaPulse: Shape {
    func path(in rect: CGRect) -> Path {
        func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: rect.minX + x * rect.width / 48, y: rect.minY + y * rect.height / 48)
        }
        var path = Path()
        path.move(to: point(11, 28))
        path.addLine(to: point(15.8, 19.2))
        path.addQuadCurve(to: point(18.7, 20.1), control: point(17.6, 16.2))
        path.addLine(to: point(22, 33))
        path.addQuadCurve(to: point(24.5, 32), control: point(23, 36))
        path.addLine(to: point(30.7, 13.8))
        path.addQuadCurve(to: point(33, 14), control: point(32.1, 10.9))
        path.addLine(to: point(37.4, 25))
        return path
    }
}

struct RitmaTitle: View {
    let text: String
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        HStack(spacing: 5) {
            RitmaPulse()
                .stroke(style: StrokeStyle(lineWidth: 1.9, lineCap: .round, lineJoin: .round))
                .foregroundStyle(mode == .fullColor ? Color.white : Color.primary)
                .frame(width: 20, height: 20)
                .background {
                    if mode == .fullColor {
                        RoundedRectangle(cornerRadius: 6).fill(Color.ritmaViolet.gradient)
                    }
                }
                .widgetAccentable()
                .accessibilityHidden(true)
            Text(text).font(.subheadline.bold()).lineLimit(1).minimumScaleFactor(0.75)
        }
    }
}
