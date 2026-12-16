# Widgets de Ritma para iPhone y Mac

Consulta tus hábitos desde la pantalla de inicio del iPhone o el escritorio del Mac. Al pulsar un widget vinculado, la app abre en el navegador la sección correspondiente de [Ritma](https://ritma.felipepena.co/).

**Instalación y configuración en video** · [macOS, 2 min 46 s](https://castellanosfelipe.github.io/Ritma/#08) · [iOS, 3 min 31 s](https://castellanosfelipe.github.io/Ritma/#09)

Si ya tienes la app instalada, abre **Transcripción** en el reproductor y pulsa el minuto 1:22 en macOS o 1:55 en iOS para empezar por la vinculación.

| Widget | Qué muestra | Dónde añadirlo |
| --- | --- | --- |
| **Hoy** | Cuántas metas completaste y, según el tamaño, el avance de tus hábitos con los pendientes primero. | Pequeño, mediano y grande en iPhone y Mac. También circular y rectangular en la pantalla bloqueada del iPhone. |
| **Últimos 7 días** | Las metas logradas y una gráfica de cumplimiento por día, incluido hoy. | Pequeño y mediano en iPhone y Mac. |

## 1. Instala la app desde un Mac

Necesitas **iOS 17 o posterior** o **macOS 14 o posterior**, un Mac con Xcode 16 o posterior compatible con tu dispositivo y una cuenta de Apple. Esta versión se instala desde Xcode. La app web sigue funcionando por sí sola.

1. [Descarga el proyecto de Xcode en ZIP](https://castellanosfelipe.github.io/Ritma/Ritma-widgets-Apple.zip), descomprímelo y abre `apple/Ritma.xcodeproj`. Si ya tienes el [repositorio completo](https://github.com/castellanosfelipe/Ritma), basta con abrir ese mismo archivo en la carpeta `apple`.
2. En **Xcode → Settings → Accounts** (o **Apple Accounts**), inicia sesión con tu cuenta de Apple.
3. Selecciona el proyecto **Ritma** en la barra lateral. En **Targets**, abre **Ritma → Signing & Capabilities**, activa **Automatically manage signing** y elige tu equipo en **Team**. Para pruebas gratuitas, usa **Personal Team**. Repite el paso con **RitmaWidgets** y elige el mismo equipo.
4. Si Xcode indica que el identificador ya está ocupado, selecciona **Project → Ritma → Build Settings**, busca `RITMA_BUNDLE_ID` y cambia `co.felipepena.ritma` por un identificador único para Debug y Release. La app, la extensión y el grupo del llavero usan ese mismo valor.
5. Selecciona el esquema **Ritma** y el destino **My Mac** o tu iPhone conectado. En iPhone, acepta la conexión al Mac y activa el modo de desarrollador si el sistema lo pide. Pulsa **⌘R** para instalar y abrir la app. Repite el paso en el otro destino si quieres usar ambos.

**Firma gratuita.** Los perfiles de prueba de Personal Team caducan a los 7 días. Cuando caduque el perfil, vuelve a compilar e instalar desde Xcode con la misma cuenta. [Consulta las condiciones de las pruebas gratuitas de Apple](https://developer.apple.com/help/account/basics/about-your-developer-account/).

## 2. Vincula la cuenta

1. Abre [Widgets en Ritma](https://ritma.felipepena.co/#widgets) e inicia sesión en tu cuenta personal. También puedes abrir el menú de tu avatar y elegir **Widgets**. La demostración no permite vincular dispositivos.
2. Pulsa **Vincular dispositivo**, escribe un nombre reconocible y selecciona **Generar código**.
3. En la app instalada en el iPhone o el Mac, pega los 12 caracteres y pulsa **Vincular dispositivo**. El código sirve una vez durante 10 minutos. Si generas otro, el anterior queda anulado.
4. En la web, pulsa **Ya lo vinculé** para comprobar que aparece el dispositivo. Genera un código distinto para el segundo equipo.

## 3. Añade los widgets

- **iPhone** · Mantén pulsada una zona libre de la pantalla de inicio. Pulsa **Editar → Añadir widget** o **+** según tu versión de iOS. Busca **Ritma**, elige el widget y su tamaño, y pulsa **Añadir widget**.
- **Pantalla bloqueada del iPhone** · Mantén pulsada la pantalla bloqueada, toca **Personalizar → Pantalla bloqueada** y pulsa el área de widgets bajo el reloj. Selecciona **Ritma** y elige la versión circular o rectangular de **Hoy**.
- **Mac** · Haz clic derecho en el escritorio y selecciona **Editar widgets**. Busca **Ritma** y arrastra el widget al lugar que prefieras.

## Actualización y privacidad

La app toma como referencia la zona horaria de tu cuenta. Solicita datos nuevos a los 45 minutos o al cambiar de día, lo que ocurra primero. [WidgetKit decide cuándo actualizar la pantalla](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date). Para solicitar una actualización manual, abre la app y pulsa la flecha circular.

Cada dispositivo puede consultar el resumen de los últimos siete días y el detalle de hasta seis hábitos de hoy. No puede editar registros ni leer notas. La credencial se guarda en el llavero local compartido por la app y su extensión. El acceso dura 90 días y puedes vincular hasta diez dispositivos.

Para retirar el acceso, abre [Widgets](https://ritma.felipepena.co/#widgets) y desvincula el dispositivo, o pulsa **Desvincular dispositivo** en la app instalada. Al restablecer tu contraseña se revocan todas las vinculaciones. El último resumen podría permanecer visible hasta que el sistema actualice el widget.

Si Ritma no aparece en la galería, comprueba que instalaste y abriste la app en ese dispositivo. Si ves un error del llavero, desbloquéalo y revisa que ambos targets tengan el mismo equipo de firma. Después de una revocación o al vencer el acceso, solicita un código nuevo.
