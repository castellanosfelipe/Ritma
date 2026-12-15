import SwiftUI
import WidgetKit

@main
struct RitmaApp: App {
    var body: some Scene {
        #if os(macOS)
        Window("Ritma", id: "principal") {
            ConnectionView()
                .frame(minWidth: 410, minHeight: 510)
        }
        .defaultSize(width: 490, height: 720)
        #else
        WindowGroup { ConnectionView() }
        #endif
    }
}

private struct ConnectionView: View {
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var phase
    @Environment(\.colorScheme) private var scheme
    @State private var linked = false
    @State private var loaded = false
    @State private var busy = false
    @State private var snapshot: RitmaSnapshot?
    @State private var code = ""
    @State private var message: String?
    @State private var confirmRemoval = false
    private let site = "https://ritma.felipepena.co/"
    private let violet = Color(red: 0.41, green: 0.24, blue: 0.83)
    private var accent: Color { scheme == .dark ? Color(red: 0.78, green: 0.69, blue: 1) : violet }

    private var normalized: String {
        code.uppercased().filter { !$0.isWhitespace && $0 != "-" }
    }

    private var valid: Bool {
        normalized.count == 12 && normalized.allSatisfy { "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".contains($0) }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                HStack(spacing: 10) {
                    Image("Brand")
                        .resizable().frame(width: 38, height: 38)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .accessibilityHidden(true)
                    Text("Ritma").font(.system(size: 27, weight: .bold, design: .rounded))
                    Spacer()
                    if linked {
                        Button {
                            Task { await refresh(force: true) }
                        } label: {
                            Image(systemName: "arrow.clockwise").font(.title3.weight(.semibold))
                                .frame(width: 42, height: 42)
                        }
                        .accessibilityLabel("Actualizar widgets")
                        .buttonStyle(.plain)
                        .disabled(busy)
                    } else {
                        Label("Widgets", systemImage: "square.grid.2x2.fill")
                            .font(.subheadline.weight(.medium)).foregroundStyle(accent)
                    }
                }
                if !loaded {
                    ProgressView("Consultando tu conexión…").frame(maxWidth: .infinity)
                } else if linked {
                    if let snapshot { TodayCard(data: snapshot).privacySensitive() }
                    connected
                } else {
                    connect
                }
                if let message {
                    Label(message, systemImage: "exclamationmark.circle")
                        .foregroundStyle(.primary).font(.callout)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityElement(children: .combine)
                }
            }
            .padding(24)
            .frame(maxWidth: 510)
            .frame(maxWidth: .infinity)
        }
        .background(accent.opacity(scheme == .dark ? 0.07 : 0.045).ignoresSafeArea())
        .tint(accent)
        .task { if !loaded { await refresh() } }
        .onChange(of: phase) { _, newPhase in
            if newPhase == .active && loaded && linked { Task { await refresh() } }
        }
        .onOpenURL { url in
            guard url.scheme == "ritma", let page = url.host,
                  ["hoy", "estadisticas"].contains(page) else { return }
            openURL(URL(string: site + "#" + page)!)
        }
        .confirmationDialog("¿Desvincular este dispositivo?", isPresented: $confirmRemoval, titleVisibility: .visible) {
            Button("Desvincular", role: .destructive) { Task { await disconnect() } }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text("Los widgets dejarán de mostrar el progreso de tu cuenta en este dispositivo.")
        }
    }

    private var connect: some View {
        Group {
            Text("Tus hábitos a la vista").font(.title.bold())
            TodayCard(data: .sample, preview: true)
            VStack(alignment: .leading, spacing: 12) {
                Text("1. Genera un código").font(.headline)
                Text("Entra en tu cuenta de Ritma y abre Widgets desde tu perfil. Dale un nombre a este dispositivo.")
                    .foregroundStyle(.secondary)
                Link(destination: URL(string: site + "#widgets")!) {
                    Label("Abrir Widgets en Ritma", systemImage: "arrow.up.right.square").font(.body.weight(.semibold))
                }
            }
            VStack(alignment: .leading, spacing: 11) {
                Text("2. Vincula este dispositivo").font(.headline)
                TextField("Código de 12 caracteres", text: $code)
                    .textFieldStyle(.plain)
                    .font(.body.monospaced())
                    .padding(13)
                    .background(.background, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(accent.opacity(0.38)))
                    .autocorrectionDisabled()
                    #if os(iOS)
                    .textInputAutocapitalization(.characters)
                    .keyboardType(.asciiCapable)
                    .textContentType(.oneTimeCode)
                    #endif
                    .privacySensitive()
                    .onSubmit { if valid { Task { await pair() } } }
                    .onChange(of: code) { _, newValue in
                        if newValue.count > 32 { code = String(newValue.prefix(32)) }
                    }
                Text("Pega el código dentro de los 10 minutos siguientes. Solo permite consultar tu progreso.")
                    .font(.callout).foregroundStyle(.secondary)
                Button { Task { await pair() } } label: {
                    Text(busy ? "Vinculando…" : "Vincular dispositivo")
                        .fontWeight(.semibold).frame(maxWidth: .infinity).padding(.vertical, 7)
                }
                .buttonStyle(.borderedProminent).controlSize(.large).tint(violet)
                .disabled(!valid || busy)
            }
        }
    }

    private var connected: some View {
        Group {
            Label("Dispositivo vinculado", systemImage: "checkmark.circle.fill")
                .foregroundStyle(.green).font(.headline)
            VStack(alignment: .leading, spacing: 10) {
                Text("Añade tus widgets").font(.title2.bold())
                #if os(iOS)
                Text("Mantén pulsada una zona libre de la pantalla de inicio. Abre el selector de widgets, busca Ritma y elige Hoy o Últimos 7 días.")
                #else
                Text("Haz clic derecho en el escritorio, selecciona Editar widgets y busca Ritma. Añade Hoy o Últimos 7 días.")
                #endif
                Text("El sistema decide cuándo actualizarlos. Pulsa el botón de actualización para solicitar datos nuevos.")
                    .font(.callout).foregroundStyle(.secondary)
            }
            Link(destination: URL(string: site + "#hoy")!) {
                Label("Abrir Ritma", systemImage: "arrow.up.right.square").fontWeight(.semibold)
            }
            Divider()
            Button("Desvincular dispositivo", role: .destructive) { confirmRemoval = true }
                .disabled(busy)
        }
    }

    @MainActor private func refresh(force: Bool = false) async {
        guard !busy else { return }
        busy = true
        defer { busy = false; loaded = true }
        await loadProgress(force: force)
    }

    @MainActor private func loadProgress(force: Bool) async {
        message = nil
        do {
            snapshot = try await RitmaService.today()
            linked = true
            if force { WidgetCenter.shared.reloadAllTimelines() }
        } catch RitmaError.unlinked {
            linked = false
            snapshot = nil
        } catch RitmaError.expired {
            do {
                try RitmaService.clearExpired()
                linked = false
                snapshot = nil
                message = RitmaError.expired.localizedDescription
                WidgetCenter.shared.reloadAllTimelines()
            } catch { message = error.localizedDescription }
        } catch {
            // Un error temporal no invalida una conexión existente.
            linked = true
            snapshot = nil
            message = error.localizedDescription
        }
    }

    @MainActor private func pair() async {
        guard valid, !busy else { return }
        busy = true
        message = nil
        defer { busy = false }
        do {
            try await RitmaService.connect(code: normalized)
            code = ""
            linked = true
            WidgetCenter.shared.reloadAllTimelines()
            await loadProgress(force: false)
        } catch { message = error.localizedDescription }
    }

    @MainActor private func disconnect() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            try await RitmaService.disconnect()
            linked = false
            message = nil
            snapshot = nil
            WidgetCenter.shared.reloadAllTimelines()
        } catch { message = error.localizedDescription }
    }
}

private struct TodayCard: View {
    let data: RitmaSnapshot
    var preview = false

    var body: some View {
        HStack(spacing: 19) {
            ZStack {
                Circle().stroke(.white.opacity(0.26), lineWidth: 8)
                Circle()
                    .trim(from: 0, to: CGFloat(data.completed) / CGFloat(max(1, data.scheduled)))
                    .stroke(.white, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                Text(data.scheduled == 0 ? "—" : "\(Int((100.0 * Double(data.completed) / Double(data.scheduled)).rounded()))%")
                    .font(.system(size: 21, weight: .bold, design: .rounded)).minimumScaleFactor(0.65)
            }
            .frame(width: 78, height: 78).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 6) {
                Text(preview ? "VISTA DE EJEMPLO" : "HOY")
                    .font(.caption2.bold()).tracking(1).opacity(0.92)
                Text(data.scheduled == 0 ? "Día de descanso" : "\(data.completed) de \(data.scheduled)")
                    .font(.system(.title, design: .rounded, weight: .bold)).minimumScaleFactor(0.75)
                if data.scheduled > 0 { Text("Hábitos completados").font(.subheadline) }
            }
            Spacer(minLength: 0)
        }
        .foregroundStyle(.white)
        .padding(22)
        .background(
            LinearGradient(colors: [Color(red: 0.47, green: 0.30, blue: 0.91),
                                    Color(red: 0.32, green: 0.17, blue: 0.70)],
                           startPoint: .topLeading, endPoint: .bottomTrailing),
            in: RoundedRectangle(cornerRadius: 24, style: .continuous)
        )
        .accessibilityElement(children: .combine)
    }
}
