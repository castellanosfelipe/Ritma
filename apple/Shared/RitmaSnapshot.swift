import Foundation

struct RitmaHabit: Codable, Sendable {
    let name: String
    let color: String
    let value: Double
    let target: Double
    let unit: String
    let weekly: Bool
}

struct RitmaDay: Codable, Sendable {
    let date: String
    let completed: Int
    let scheduled: Int
}

struct RitmaSnapshot: Codable, Sendable {
    let date: String
    let timezone: String
    let completed: Int
    let scheduled: Int
    let habits: [RitmaHabit]
    let week: [RitmaDay]

    // Datos ficticios para la galería. No se consulta la cuenta para generar vistas previas.
    static let sample = RitmaSnapshot(
        date: "2026-12-14", timezone: "America/Bogota", completed: 2, scheduled: 5,
        habits: [
            RitmaHabit(name: "Lectura", color: "#8055df", value: 18, target: 30, unit: "min", weekly: false),
            RitmaHabit(name: "Beber agua", color: "#318ee3", value: 5, target: 8, unit: "vasos", weekly: false),
            RitmaHabit(name: "Ejercicio", color: "#f39b40", value: 0, target: 45, unit: "min", weekly: false),
            RitmaHabit(name: "Meditación", color: "#29ad88", value: 10, target: 10, unit: "min", weekly: false),
            RitmaHabit(name: "Inglés", color: "#d5699d", value: 20, target: 20, unit: "min", weekly: false)
        ],
        week: [3, 5, 4, 3, 4, 5, 2].enumerated().map { index, count in
            RitmaDay(date: String(format: "2026-12-%02d", index + 8), completed: count, scheduled: 5)
        }
    )
}
