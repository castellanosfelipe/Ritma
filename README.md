# Ritma

**Dale tiempo a tus hábitos.**

Aplicación web en español para registrar hábitos por tiempo o cantidad, revisar el historial y comparar períodos. Funciona con React, TypeScript, Vite, Express y SQLite. Los gráficos se calculan a partir de los registros de la cuenta activa.

## Videotutoriales

Aprende a usar Ritma en cinco minutos. Elige una portada o un título para abrir o descargar el MP4. Los videos tienen narración en español y usan datos de ejemplo.

| Video | Paso a paso |
| :---: | :--- |
| [<img src="public/tutoriales/01-primer-habito.webp" width="240" alt="Abrir el tutorial 1 de Ritma">](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/01-primer-habito.mp4) | **[Tu primer hábito](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/01-primer-habito.mp4)** · 0:56<br>Crea una cuenta y programa 30 minutos de lectura de lunes a viernes.<br>[Subtítulos en español](public/tutoriales/01-primer-habito.vtt) |
| [<img src="public/tutoriales/02-registrar-tiempo.webp" width="240" alt="Abrir el tutorial 2 de Ritma">](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/02-registrar-tiempo.mp4) | **[Tiempo de lectura](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/02-registrar-tiempo.mp4)** · 1:02<br>Combina el registro manual con el cronómetro. Pausa, continúa y guarda una sesión con una nota.<br>[Subtítulos en español](public/tutoriales/02-registrar-tiempo.vtt) |
| [<img src="public/tutoriales/03-meta-semanal.webp" width="240" alt="Abrir el tutorial 3 de Ritma">](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/03-meta-semanal.mp4) | **[Metas por cantidad](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/03-meta-semanal.mp4)** · 1:01<br>Configura una meta semanal de tres paseos y registra las salidas con los botones rápidos.<br>[Subtítulos en español](public/tutoriales/03-meta-semanal.vtt) |
| [<img src="public/tutoriales/04-estadisticas-historial.webp" width="240" alt="Abrir el tutorial 4 de Ritma">](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/04-estadisticas-historial.mp4) | **[Progreso e historial](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/04-estadisticas-historial.mp4)** · 1:08<br>Compara dos períodos, cambia el gráfico y usa el calendario para corregir un registro.<br>[Subtítulos en español](public/tutoriales/04-estadisticas-historial.vtt) |
| [<img src="public/tutoriales/05-gestionar-habitos.webp" width="240" alt="Abrir el tutorial 5 de Ritma">](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/05-gestionar-habitos.mp4) | **[Organiza tus hábitos](https://raw.githubusercontent.com/castellanosfelipe/Ritma/main/public/tutoriales/05-gestionar-habitos.mp4)** · 0:58<br>Ajusta una meta, pausa un hábito y aprende a reanudarlo o archivarlo sin perder su historial.<br>[Subtítulos en español](public/tutoriales/05-gestionar-habitos.vtt) |

Con [Ritma en marcha](#ejecutar-en-local), abre el [reproductor de tutoriales](http://127.0.0.1:4173/tutoriales/index.html#01) para activar los subtítulos, descargar los videos o saltar a un paso desde la transcripción.

## Ejecutar en local

Necesitas Node.js 24 o posterior y npm. Desde la carpeta del proyecto, ejecuta en orden

```sh
npm ci
npm run build
npm start
```

Abre [Ritma en este equipo](http://127.0.0.1:4173/). El servidor sirve la aplicación compilada y la API desde el mismo origen. Para volver a abrirla después de apagar el equipo basta con ejecutar `npm start`. Al modificar el código de la interfaz, vuelve a compilar.

La primera visita abre una demostración individual con datos de ejemplo. **Crear mi cuenta** abre el registro con nombre, correo y contraseña. En móvil, pulsa **Modo demo**. Una cuenta personal comienza vacía. El menú del perfil permite iniciar o cerrar sesión, cambiar el nombre y elegir la zona horaria.

## Uso

- En **Hoy**, pulsa **Nuevo hábito** o el botón **+** de la cabecera. Define el seguimiento, el objetivo y los días. Puedes elegir una fecha de inicio anterior para incorporar actividades pasadas.
- Pulsa el control de una tarjeta para registrar una cantidad, iniciar el cronómetro o anotar una duración. La sesión del cronómetro se conserva al recargar. Al finalizar, revisa el tiempo, la fecha y la nota antes de guardar.
- Pulsa el nombre del hábito para abrir el detalle. El calendario filtra el historial por día. Cada registro se puede corregir o eliminar.
- En **Hábitos**, abre el menú de tres puntos para editar, pausar o archivar. Las pestañas permiten reactivar los hábitos conservando el historial.
- En **Estadísticas**, elige los últimos 7 o 30 días, el mes o un intervalo personalizado. Los controles del gráfico alternan entre evolución del cumplimiento y actividad por día.

## Criterios de cálculo

- La tarjeta principal indica el porcentaje de hábitos programados para hoy que ya alcanzaron su meta, incluidas las metas semanales vigentes.
- El cumplimiento de un intervalo es el promedio de los porcentajes de avance de los objetivos programados. Cada objetivo cuenta una vez y aporta como máximo el 100 %. El panel también indica el número de metas alcanzadas y muestra el excedente de cada hábito por separado.
- Las metas diarias corresponden a los días de la semana elegidos. Las semanales van de lunes a domingo y se computan en el último día activo de la semana o en hoy si siguen abiertas. Para esa meta se toma la semana completa. Los totales de actividad solo incluyen registros del intervalo seleccionado.
- La comparación usa el intervalo inmediatamente anterior de la misma duración. El promedio por hábito divide el total de sus registros incluidos en objetivos entre el número de objetivos programados.
- Las rachas omiten descansos y pausas. Un objetivo pendiente no se considera vencido mientras su plazo esté abierto. Las metas históricas se conservan mediante versiones del plan. Al modificar una meta semanal iniciada, la nueva meta se usa a partir del siguiente lunes.
- Se almacenan fechas civiles en la zona horaria de la cuenta. El cronómetro usa milisegundos y propone la fecha de inicio de la sesión. Los registros de tiempo se expresan en minutos con fracciones de minuto. Las demás unidades se presentan por hábito.

## Datos, sesiones y recuperación

Los datos se guardan fuera del directorio web, en `%LOCALAPPDATA%\Ritma` en Windows o `~/.ritma` en otros sistemas. Para cambiar la ubicación, define `RITMA_DATA_DIR` en un archivo `.env` basado en [la plantilla](.env.example). Mantén la base SQLite, el archivo `session.key` y las copias de seguridad fuera del repositorio y de los directorios públicos.

Passport Local valida el acceso. Las contraseñas se derivan con scrypt y una sal aleatoria. Las sesiones se guardan en SQLite durante 30 días y se identifican mediante una cookie HttpOnly. Cada operación toma el propietario de la sesión validada. El cronómetro se consume en la misma transacción que el registro y las solicitudes repetidas conservan su identificador.

### Correo electrónico

Copia `.env.example` como `.env`. Configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` y `APP_URL` con los valores del proveedor y la URL de acceso. Reinicia el servidor. El puerto 465 usa TLS directo y otros puertos requieren STARTTLS.

En desarrollo, sin SMTP, los mensajes de prueba quedan en la subcarpeta privada `correos` del directorio de datos. Abre el archivo de texto más reciente para probar el enlace. Tiene una vigencia de 30 minutos, se usa una vez e invalida las sesiones previas al guardar la nueva contraseña. En producción el buzón de prueba está deshabilitado.

### Servidor

El proceso escucha en `127.0.0.1`. Para un despliegue externo se requiere un proceso Node.js con almacenamiento persistente y un proxy HTTPS local. Configura `NODE_ENV=production`, `TRUST_PROXY=1`, `APP_URL` con el origen HTTPS y SMTP. GitHub Pages por sí solo no ejecuta esta API.

## Desarrollo y pruebas

Tras instalar dependencias, mantén `npm start` en una terminal y ejecuta `npm run dev` en otra. El servidor de Vite en [127.0.0.1:5173](http://127.0.0.1:5173/) reenvía las llamadas de la API al puerto 4173.

| Comando | Función |
| --- | --- |
| `npm test` | Pruebas de cálculo e integración con cuentas y bases temporales independientes |
| `npm run build` | Validación de tipos y compilación de la interfaz |
| `npm run format` | Formateo del código con Prettier |

El motor de cálculo está en [src/stats.ts](src/stats.ts). La interfaz se divide en acceso, panel diario, biblioteca, formularios y estadísticas dentro de [src](src/). La configuración del servidor, el acceso a datos y las rutas residen en [server](server/). Las pruebas en [tests](tests/) cubren aislamiento entre usuarios, persistencia, cambios de metas, edición de registros, cronómetro, rachas, zonas horarias y recuperación de contraseña.
