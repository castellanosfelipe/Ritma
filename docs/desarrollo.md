# Desarrollo y despliegue de Ritma

[Volver a Ritma](../README.md) · [Widgets para iPhone y Mac](../apple/README.md) · [Videotutoriales](https://castellanosfelipe.github.io/Ritma/)

Puedes probar Ritma en tu equipo con Node.js 24 y npm. La instalación local usa SQLite y guarda su propio historial. La [versión en línea](https://ritma.felipepena.co/) usa PostgreSQL en Neon. Las cuentas y los datos de ambos entornos son independientes.

## Ejecutar en local

Desde la raíz del repositorio, instala las dependencias, compila la interfaz y arranca el servidor.

```sh
npm ci
npm run build
npm start
```

Abre [Ritma en este equipo](http://127.0.0.1:4173/) o el [reproductor local de tutoriales](http://127.0.0.1:4173/tutoriales/index.html#01). El servidor entrega la interfaz compilada y la API desde el mismo origen. Para iniciar otra sesión de trabajo basta con ejecutar `npm start`. Si cambias la interfaz, vuelve a compilarla para ver los cambios en el puerto 4173.

La primera visita abre una demostración individual con datos de ejemplo. Selecciona **Crear mi cuenta** para registrarte con nombre, correo y contraseña. En el celular, toca primero **Modo demo**. Cada cuenta personal comienza vacía. El menú del perfil permite iniciar o cerrar sesión, cambiar el nombre y elegir la zona horaria.

### Trabajar con la interfaz

Mantén `npm start` en una terminal y ejecuta `npm run dev` en otra. [Vite](http://127.0.0.1:5173/) actualiza la interfaz mientras editas el código y [reenvía las solicitudes de la API](../vite.config.ts) al puerto 4173.

Para personalizar el servidor, copia [`.env.example`](../.env.example) como `.env` en la raíz y reinicia `npm start` después de editarlo.

## Datos y acceso

El [servidor local](../server/index.mjs) guarda `ritma.sqlite` y `session.key` en `%LOCALAPPDATA%\Ritma` en Windows o en `~/.ritma` en otros sistemas. Define `RITMA_DATA_DIR` en `.env` para cambiar la ubicación. Mantén la base, la clave de sesión y las copias de seguridad fuera del repositorio y de cualquier carpeta pública.

Ambos entornos conservan cuentas, hábitos, registros, cronómetros y sesiones. Cuando guardas una sesión de cronómetro, Ritma crea el registro y retira el cronómetro en la misma transacción. El identificador del registro evita duplicados si se repite la solicitud.

### Fechas y métricas

La zona horaria de la cuenta determina la fecha de cada día. El cronómetro mide milisegundos y propone guardar la sesión en la fecha en que comenzó. Ritma expresa las duraciones en minutos, incluidas las fracciones de minuto. Cada hábito por cantidad conserva su propia unidad.

El [motor de cálculo](../src/stats.ts) evalúa cada objetivo con el plan vigente en su fecha. El promedio por hábito divide el total registrado para las metas del intervalo, incluidos los excedentes, entre la cantidad de metas programadas. En cambio, para el porcentaje de cumplimiento cada objetivo aporta hasta un 100 %. El [ejemplo de la demo](../README.md#qué-cambió-esta-semana) muestra el efecto de los registros parciales.

### Contraseña y sesión

[Passport Local](../server/auth.mjs) valida las credenciales. Ritma protege cada contraseña con scrypt y una sal aleatoria. La sesión dura 30 días, se almacena en la base de datos y se identifica con una cookie `HttpOnly`. Las operaciones de la aplicación web usan la cuenta de la sesión validada.

### Llaves de acceso

[SimpleWebAuthn](../server/passkeys.mjs) implementa WebAuthn. El servidor conserva la clave pública y comprueba el origen, la firma y un desafío de un solo uso. Las llaves están vinculadas al dominio de `APP_URL`. Para probarlas en desarrollo, usa [localhost](http://localhost:4173/) en un navegador compatible.

### Widgets

Cada dispositivo [canjea un código de un solo uso](../server/widgets.mjs) válido durante 10 minutos. La credencial permite consultar el resumen durante 90 días y se puede revocar antes. El proyecto de Xcode apunta a `ritma.felipepena.co`. Para conectarlo a otra instancia, ajusta el origen HTTPS en [la app](../apple/App/RitmaApp.swift) y [el servicio compartido](../apple/Shared/RitmaService.swift) antes de compilar.

### Recuperación de contraseña

En desarrollo, sin SMTP, solicita la recuperación de una cuenta local y abre el archivo de texto más reciente de la subcarpeta privada `correos` del directorio de datos. El buzón de prueba se desactiva con `NODE_ENV=production`.

Para enviar mensajes reales, configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` y `SMTP_FROM` con los datos de tu proveedor. Define `APP_URL` con el origen donde abrirás los enlaces y reinicia el servidor. El [servicio de correo](../server/mail.mjs) usa TLS directo en los puertos 465 y 2465 y exige STARTTLS en los demás.

Cada enlace lleva el código en el fragmento de la URL. La base de datos conserva únicamente su resumen criptográfico. El enlace dura 30 minutos y se puede usar una sola vez. Ritma permite un envío por minuto y hasta tres enlaces activos por cuenta. Al guardar la nueva contraseña, cierra las sesiones, invalida los enlaces restantes, revoca las llaves de acceso y desvincula los widgets.

## Publicar una instancia propia

### Vercel y Neon

[Vercel](../vercel.json) sirve la interfaz de React compilada con Vite. La [función de Express](../api/index.js) atiende las rutas de `/api`, crea las tablas en el primer arranque y reutiliza las conexiones a PostgreSQL.

1. Vincula el repositorio a un proyecto de Vercel con el ajuste **Vite**. Conecta una base de datos de Neon dedicada a la aplicación. La integración proporciona `DATABASE_URL`.
2. Genera una clave aleatoria con `openssl rand -hex 48` y guárdala en `SESSION_SECRET`. Conserva la misma clave entre despliegues para mantener las sesiones. Guarda las credenciales solo en el servidor.
3. Define `APP_URL` con el origen HTTPS de la aplicación. Configura también las variables SMTP antes de compilar si quieres ofrecer recuperación por correo.
4. Despliega la rama `main` desde Vercel o ejecuta `vercel deploy --prod` en el proyecto vinculado. Comprueba que puedes crear una cuenta, cerrar sesión y volver a entrar desde otro navegador.

La instancia pública utiliza Vercel Hobby y Neon Free. Envía los enlaces desde `ritma@felipepena.co` mediante [SMTP de Resend](https://resend.com/docs/send-with-smtp). Vercel guarda como secreto la clave de envío del dominio verificado. [Resend Free](https://resend.com/pricing) incluye 100 correos al día y 3.000 al mes. Si se agota la cuota, los envíos de recuperación deben esperar a que se renueve. El acceso con contraseña o llave sigue disponible.

### Servidor propio con SQLite

El proceso de Node.js escucha en `127.0.0.1`. Usa almacenamiento persistente y un proxy HTTPS local. Define `NODE_ENV=production`, `TRUST_PROXY=1` y `APP_URL` con el origen HTTPS. Configura SMTP para habilitar la recuperación de contraseña.

### Tutoriales y widgets

El [flujo de GitHub Pages](../.github/workflows/tutoriales.yml) publica el reproductor, los videos, las portadas y los subtítulos de [`public/tutoriales`](../public/tutoriales/). También empaqueta la carpeta [`apple`](../apple/) y la [licencia MIT](../LICENSE) en un ZIP para Xcode. El [flujo de widgets](../.github/workflows/widgets.yml) comprueba la compilación sin firma para el simulador de iOS y macOS y verifica que la app incluya su extensión.

## Pruebas y mantenimiento

Las pruebas utilizan cuentas temporales. Para incluir los casos de PostgreSQL, define `RITMA_TEST_DATABASE_URL` en la terminal con la URL de una base exclusiva para pruebas. Sin esa variable, la suite omite los casos que dependen de PostgreSQL.

| Comando | Qué hace |
| --- | --- |
| `npm test` | Ejecuta las pruebas de cálculo e integración. |
| `node --test tests/postgres.test.mjs` | Comprueba que dos instancias compartan sesiones y eviten registros duplicados. |
| `node --test tests/passkeys.test.mjs` | Prueba registro, acceso, revocación y recuperación con un autenticador virtual y claves temporales. |
| `node --test tests/widgets.test.mjs` | Verifica el canje único, los permisos de lectura, la caducidad y la revocación de los dispositivos. |
| `npm run build` | Valida los tipos y compila la interfaz. |
| `npm run format` | Formatea el código con Prettier. |

En [`src`](../src/) encontrarás el acceso, el panel diario, la biblioteca de hábitos, los formularios y las estadísticas. En [`server`](../server/) están la configuración del servidor, las rutas y el acceso a datos. Las [pruebas](../tests/) cubren también el aislamiento entre cuentas, la persistencia, los cambios de metas, la edición de registros, el cronómetro, las rachas y las zonas horarias.
