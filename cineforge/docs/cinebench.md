# CineForge | Banco de rendimiento y estabilidad visual

**Revisión de referencia** · [PR 7](https://github.com/m4ndingo/flametin/pull/7), integrado el 28 de diciembre de 2026 en [release/cineforge-0.5.82-local](https://github.com/m4ndingo/flametin/tree/release/cineforge-0.5.82-local). El commit de integración es `8cf0f57c921bd17804f2a8b4b8b4e9c007756a22`. El PR atribuye 710/710 pruebas locales a la cabeza `bcde4bd389e962d8952c5f7e672825d3eddf32ca`. La versión visible `0.5.82-core.1` por sí sola no identifica el código. Las cifras de pruebas no certifican navegador, GPU física, Windows, móvil ni calidad cinematográfica.

## Una orden para Codex

> Desde `cineforge/`, ejecuta `npm run bench:gpu`. Lee `diagnostico.md` y los datos de esa ejecución. Separa las limitaciones de la aplicación de los indicios de saturación de GPU. Cita pose, resolución, muestras, p50, p95 y adaptador para cada prioridad. Revisa los controles visuales y recomienda la siguiente prueba. Mantén todo en local.

El comando necesita Node 24, npm, Python 3.10+ con pip y venv, una sesión gráfica de escritorio y el checkout de CineForge. Usa una ventana visible y alimentación estable. Cierra cargas gráficas ajenas. Para actualizar una copia limpia de la rama de release utiliza `git pull --ff-only`. Desde la raíz del repositorio también puedes ejecutar `npm --prefix cineforge run bench:gpu`.

El lanzador reutiliza Python si ya tiene Playwright, NumPy y Pillow. En caso contrario prepara un entorno aislado en `~/.cineforge/` e instala las dependencias con pip. Prueba Chrome, Edge y Chromium en ese orden hasta abrir una ventana. Si falta Chromium y los dos primeros no arrancan, descarga Chromium mediante Playwright. La primera ejecución puede necesitar Internet. La ausencia de WebGPU en un navegador abierto se registra como incidencia. No se fuerza la emulación. Para elegir navegador utiliza `--channel chrome`, `--channel msedge` o `--channel chromium`.

El `--timeout` (240 s por defecto) acota cada inicialización o fotograma del benchmark y configura también la espera de compilación paralela WebGL2 de P para la inicialización y la preparación. El visor principal advierte a los 60 s cuando KHR sigue pendiente y limita su espera de interfaz a 240 s por grupo. Cancelar la vista no implica detener el trabajo nativo: el reintento explícito espera la finalización observable del trabajo anterior antes de abrir otro contexto y puede cancelarse durante esa espera. Si no se puede constatar que el trabajo anterior terminó, se solicita reabrir la pestaña. La API genérica y el benchmark conservan sus propios límites; no hay aceleración implícita ni garantía de bloqueo nativo evitado. Si una primera pose falla, `errors.json` incluye, cuando se puede recuperar, la fase (`initialization`, `warm`, `run`, `ref`), categoría e indicación de la última etapa observada del navegador; no se presupone que una espera o fallo sea de compilación. Estos campos son exclusivamente locales, no aparecen en el resumen de GitHub.

El resultado queda en una carpeta nueva de `~/CineForge-benchmarks/`, o en la ruta externa indicada mediante la variable de entorno `CINEBENCH_OUT_DIR` (carpeta base) o `--out` (carpeta nueva). Las rutas de ejecución y `--sync-existing` se validan fuera de todo el checkout Git y raíz servida, sin enlaces simbólicos, junctions, otros puntos de reanálisis ni componentes ambiguos (como `..`) en la ruta. El ejecutor y el servidor deben pertenecer a la misma carpeta `flametin/cineforge/`; no ejecutes scripts de una copia desde otra. El servidor local Python puede servir archivos ignorados por Git: **no guardes runs en el repositorio ni crees enlaces desde la raíz servida a las carpetas externas**. Si ya hay resultados en `cineforge/benchmarks/runs/`, muévelos o cópialos a una carpeta externa antes de sincronizar; no se migran ni se borran automáticamente. No se suben imágenes ni informes. Se usa el servidor local de CineForge con el puerto devuelto por `scripts/local_server.mjs`, que puede quedar activo. El manifiesto registra el commit y las versiones reales. El indicador `referenceEngine` coteja los árboles de `src` y `examples` del PR 7 con HEAD y comprueba cambios rastreados en motor, herramientas, paquete y ejemplos. Un checkout distinto se etiqueta como local y sigue siendo medible.

## Ejecuciones

```bash
# Diagnóstico habitual. 640×360, 4 spp en R, referencia a 8 spp, un calentamiento y cinco repeticiones.
npm run bench:gpu

# Comprobar JS, cálculos, selección y packs sin importar Playwright ni usar GPU.
npm run test:bench
npm run bench:gpu -- --preflight --suite full

# Prueba corta de seis casos en ambos motores.
npm run bench:gpu -- --suite smoke --size 320x180 --spp 2 --repeat 2 --motion 0

# Matriz completa. Desactivar la referencia reduce el tiempo y el espacio en disco.
npm run bench:gpu -- --suite full --size 1280x720 --spp 8 --warmup 2 --repeat 5 --motion 8 --reference 0

# Confirmar el coste del post y repetir cambiando el orden.
npm run bench:gpu -- --only c64-lb-spot-center-off c64-lb-spot-center-gaussian --size 1920x1080 --spp 8 --repeat 20 --motion 0
npm run bench:gpu -- --only c64-lb-spot-center-off c64-lb-spot-center-gaussian --size 1920x1080 --spp 8 --repeat 20 --motion 0 --reverse

# Solo movimiento ordinario. Las poses se construyen de forma independiente.
npm run bench:gpu -- --only transfer --motion 12 --size 1280x720 --spp 8 --reference 32 --repeat 3
```

**Empieza por `diagnostico.md`.** Las prioridades se calculan por motor, adaptador, tamaño y muestras, con una mediana por pose. Las tablas distinguen el coste entre poses del caso más lento de cada fase. No se suman tiempos anidados y se excluyen series incompletas, capturas uniformes y adaptadores sin identificar o software. Las cinco fases de mayor coste orientan las siguientes mediciones. Incluyen fases de CPU y de salida. El resumen de diferencias visuales abarca las capturas disponibles, incluso si se solicitó un diagnóstico software. Con resolución alta reserva espacio para las capturas PNG de cada repetición.

## Matriz y controles

Se importan las definiciones originales de [extended-lighting.md](https://github.com/m4ndingo/flametin/blob/8cf0f57c921bd17804f2a8b4b8b4e9c007756a22/cineforge/docs/extended-lighting.md). La configuración básica selecciona 31 cartas. La completa usa 10 + 23 + 21. Todas se construyen a 2 segundos con su cámara, geometría, exposición y luces originales. Se añaden por defecto cinco instantes de TRANSFER. Son decisiones de protocolo, sin resultados presupuestos.

| Banco | Comparación en el mismo motor | Interpretación |
|---|---|---|
| `extended-lighting-regression.js` | `extended-local-9-off/on`, `16-off/on`, `legacy8`, `spot-dark/center/outside/penumbra/blocked` | Buscar contribución de la última luz y respuesta del cono. En la zona del receptor el bloqueo cercano debe reducir la luz directa en R. P carece de sombra local. El coste de 9 frente a 16 slots no equivale al coste de 16 luces intensas simultáneas. |
| `c64-light-bloom-combined.js` | `c64-lb-spot-center-off/gaussian/zero/underflow`, bloqueado, oscuro y luz 9/16 oscura o encendida | Aislar el halo frente a su propio OFF. Cero y subdesbordamiento f32 deben conservar OFF. Contrastar el halo con un emisor apagado o bloqueado y revisar el entorno. En P el bloom puede ser legacy o faltar. |
| `c65-finite-dry-chart.js` | `c65-fog-spot-open-off/on`, `spot-near-blocker-on`, `spot-beyond-emitter-on`, `combined-off/disabled/on`, `combined-on-zero/default/diagnostic`, `multi` | Separar dispersión, oclusión antes y después del emisor y coste de Gaussian. El panel más allá de la fuente no debe cortar su segmento. Comparar en el receptor, ya que el panel cambia la geometría. El sufijo diagnostic identifica un umbral de la carta. No activa el modo de diagnóstico del motor. |
| `examples/films.js` | TRANSFER, tiempos `0.30 + i/25` s | Control ordinario animado. Permite distinguir ruido temporal de movimiento. Cada pose se calcula como fotograma autónomo, sin medir exportación continua ni optimización de animación. |

En cada par varía una sola causa cuando la propia carta lo permite. Las escenas C64 y de luz puntual emplean intensidades diferentes. No restes una de otra para atribuir un efecto a Gaussian. Al variar resolución conserva 16:9. Al variar spp conserva los demás parámetros. Para confirmar un resultado repite en orden inverso y con el mismo adaptador. Si P y R han elegido tarjetas distintas la diferencia incluye el dispositivo.

### Límites que conserva el banco

- Luces 9–16 o spot en aire seco, opaco ABI8 y cámara pinhole. La ruta extendida conserva 448 B principales y añade 816 B. Quedan fuera clearcoat, sustrato Fresnel ABI12, medios, agua, transparencia, atmósfera, vacío, nubes, AO experimental, reconstrucción y óptica ampliadas. La ruta antigua de haces solo admite hasta ocho omnidireccionales, sin cono, bloom activo ni niebla plana.
- Gaussian activo exige los cuatro campos propios, intensidad en [0,1], umbral en [0.1,8], radio en [0.25,3] y `fogDensity:0` explícito con luces extendidas. No se sustituye por Vogel. Presupuesto adicional de R igual a `32 × ancho × alto + 272` bytes, máximo 1920 × 1080 píxeles. Es una cuenta de buffers, ya incluida en `frameStorageBytes`.
- C65 usa el descriptor completo `finite-aabb-single-scatter-v1`, luces extendidas, caja limitada y 1–8 pasos. Entran solo materiales admitidos no emisivos, objetos visibles que proyectan sombra, hasta 12 000 triángulos y 8 MiB de datos tipados copiados. Se exige R final Equilibrada con recorrido compatible direccional, cabecera de 512 B y bloque local de 816 B. P solo sirve de control seco. No hay fast/safe, prueba física rápida, inspección, exportación, animación ni rutas offline legacy. El preflight de Node solo prepara datos.
- Se mantienen fuera RectLight, RGB por vértice, ModelKit reducido y `rpack=worker`. RectLight solo tiene R, y RGB directo exige otro recorrido. El Worker opcional de TRANSFER se puede contrastar aparte en Mi GPU usando Iniciar con vista previa apagada, nunca con Medir ni en estas cartas. Verifica `state.framePreparation.source === 'worker-pack'` antes de atribuirle una mejora.

## Cómo leer los archivos

1. **manifest.json** guarda el SHA, sistema, versiones, configuración, poses, hashes y URL local. **errors.json** recoge errores y omisiones. El código de salida 2 del banco indica matriz incompleta, diagnóstico sin hardware identificable o error. `--allow-software` permite analizar adaptadores software o indeterminados en una pasada aparte, sin forzar emulación. La identificación por cadenas y bandera de fallback es una heurística. Confirma la tarjeta y el controlador en el sistema.
2. **raw.jsonl** contiene los intentos completados, adaptador real expuesto por el navegador, `detail` del motor, muestras, dimensiones, hora UTC y verificación. `warm` es calentamiento, `run` entra en estadísticas y `ref` es una referencia independiente de mayor spp. Una página y un renderer por caso y motor. La primera inicialización puede beneficiarse de cachés del navegador o controlador. La agrupación recibe una repetición por observación, sin mezclar poses, resoluciones, spp o motores.
3. **summary.csv** presenta mediana, p95 por rango más próximo y máximo. Con cinco repeticiones el p95 es el máximo. Confirma la cola con al menos 20 y varias pasadas. Descarta grupos `complete=False`. `largestMeasuredStage` señala la fase de mayor mediana entre las fases principales, incluida la captura. No prueba causalidad.
4. **visual.json** compara píxeles RGB de pantalla de 0 a 255, sin reescalado. Incluye error absoluto medio, p95, máximo, fracción de píxeles distintos, diferencia firmada de luminancia y ROI. Los pares de control restan primero al segundo, incluidas las medianas de tiempos y bytes. Examina las hojas `quality-*/quality-sheet.jpg`, informes regionales de `scripts/image_quality_review.py` y PNG originales. Ajusta la ROI si no cubre el receptor a estudiar. No hay puntuación estética automática.
5. Por defecto se usa el doble de spp de referencia para R hasta el límite de 4096. Si la base supera 2048 spp, la referencia automática queda desactivada. Con referencia activa, **noise-*/** usa `scripts/noise_review.py`. Se repite la misma secuencia desde la muestra cero. Repetibilidad exacta no implica ausencia de ruido. La referencia comparte prefijo de muestras y puede subestimar el error. En TRANSFER, `motionIncluded` contiene movimiento y cambio de cámara. `residualChange` compara los residuos de baja menos alta calidad entre dos instantes sucesivos. Examina las zonas estables y los bordes en movimiento. No es compensación de movimiento ni una medida pura de flicker.

### Contabilidad de tiempo y memoria

| Columna | Alcance |
|---|---|
| `importMs`, `initMs` | Importación y creación del renderer una vez por caso en una página nueva. No es un coste por fotograma: el visor R reutiliza el dispositivo sano del mismo modo mientras permanece abierto. El primer calentamiento puede incluir compilación diferida de rutas especiales. |
| `startupTimings` (R, local) | Esperas secuenciales de host en la creación de adaptador, dispositivo/contexto, fuente y módulos WGSL, consulta opcional de mensajes y pipelines de trazado/presentación. Se incluyen en `initMs`; no son timestamps GPU ni prueba de un caché vacío. Las columnas `startup_*` del CSV y el diagnóstico local las muestran una vez por serie, no por repetición. No cambian el esquema sincronizado con GitHub. |
| `frameMs`, `prepMs` | Construcción de la pose y preparación, por separado. En P incluye preparación de programas. En R incluye `setFrame` completo y espera de cola. |
| `buildMs`, `uploadAndBuildMs` | Medidas anidadas en preparación R. La construcción incluye empaquetado y BVH. La resta no aísla una transferencia pura. |
| `renderMs`, `traceMs`, `filterMs` | P incluye dibujo y sincronización mediante finish y lectura de un píxel. R mide un lote final con filtro, sin presentaciones intermedias. Trazado y filtro están dentro del lote. Son tiempos de pared con esperas, no timestamps exclusivos de shader. |
| `verifyMs`, `presentMs`, `frameWallMs` | R exige spp exactas y máscara de geometría coincidente antes de presentar. Un desacuerdo queda sin acreditar aunque pueda deberse a bordes. El total de fotograma hasta presentación excluye PNG. No sumes el total y sus componentes. |
| `captureMs`, `hostMs`, `diskMs` | Lectura y PNG, tiempo de ida y vuelta completo que también incluye el render y la transferencia, y escritura local. No se mide codificación de vídeo. |
| `sceneBytes`, `frameStorageBytes`, `meshBytes`, `meshUploadBytes`, `jsHeapBytes` | Escena y buffers reportados por R, caché y subidas de mallas P, y muestra aproximada del heap JS si está disponible. Cada uno tiene un alcance distinto. Ninguno mide por sí solo VRAM residente ni pico físico. |

Si se detecta `nvidia-smi` o se solicita `--nvidia`, el proceso consulta `nvidia-smi` al inicio y aproximadamente cada segundo. Cruza `nvidia.csv` por UTC y tarjeta con `raw.jsonl`. Memoria usada y total en MiB, utilización en %, temperatura en °C y reloj SM en MHz si se exponen. Incluye otros procesos y puede perder picos breves. Compara con una pasada con `--no-nvidia`. En otros equipos usa el monitor del sistema y deja como desconocidas las métricas ausentes.

## Qué optimizar primero para un corto

- **Preparación alta incluso con pocos píxeles y pocas spp**. Separa generación procedural de BVH, validación y subida. Contrasta número de triángulos, mallas subidas y el primer calentamiento. En escenas ordinarias evalúa reutilización y Worker por separado.
- **Trazado dominante**. Repite el mismo plano con 4 y 8 spp a resolución fija, y a continuación duplica ancho y alto manteniendo spp. Si el coste responde al número de píxeles y muestras, estudia el trazado por muestra y la contribución de sombras o volumen con pares de su propio banco.
- **Filtro o memoria dominantes**. Compara Gaussian frente a OFF a igual luz, y niebla ON/OFF a igual post. Si empeora el p95, comprueba simultáneamente memoria, temperatura, frecuencia y pérdidas de dispositivo antes de concluir que hay saturación.
- **Lectura o salida dominantes**. Contrasta `frameWallMs` con `captureMs` y `diskMs`. El PNG y el puente de Playwright son costes de diagnóstico. Para un corto ordinario mide por separado la exportación real y revisa el vídeo decodificado.
- **Diferencias visibles**. Si aumentan con el movimiento pero disminuyen al subir spp, investiga muestreo y filtrado. Si persisten con más muestras, revisa geometría, materiales, exposición y aliasing. Una sombra puntual presente solo en R es una diferencia prevista.

Para estimar un presupuesto por plano usa `N = duración × fps` entero y muestras estratificadas del propio plano, incluidos los intervalos difíciles. Estima por separado inicio, coste medio ponderado por fotograma y salida real. El intervalo de reproducción a 24 fps es 41,67 ms y a 25 fps es 40 ms. Son objetivos de reproducción, independientes del coste de producir un archivo offline. No extrapoles desde las cartas al corto entero.

### Contraste con herramientas del visor

Abre la URL real del manifiesto seguida de `gpu.html?module=c64-light-bloom-combined.js&film=c64-lb-spot-center-gaussian&t=2` o `gpu.html?module=c65-finite-dry-chart.js&film=c65-fog-combined-on&t=2`. Selecciona Equilibrada, misma resolución y spp. Usa **Medir configuración actual**. Revisa `window.cineforgeGpu.state` y `window.cineforgeGpu.renderer.info`. Sustituye la página por `index.html` para la vista P y carga la vista 3D. El visor puede presentar lotes intermedios, con un coste distinto del lote único del banco. No agregues las dos series.

Para un clip ordinario ya exportado que empiece en 0 s, con más de 0,7 s de duración, adapta los tiempos a los de tu escena. Usa también `--baseline` si dispones de otra versión sincronizada.

```bash
python scripts/sequence_review.py --candidate corto.webm --candidate-start 0 --times 0.1,0.3,0.5,0.7 --out revision-corto
```

El análisis de vídeo requiere FFmpeg y ffprobe. Verifica reproducción, cortes, grano, detalle y artefactos de compresión sobre el archivo entregado. Esta orden no exporta las rutas experimentales.


## Sincronización opt-in con GitHub

La ejecución habitual `npm run bench:gpu` **sigue siendo local**. Si quieres que otro agente pueda revisar las mediciones mediante GitHub, ejecuta desde `cineforge/`:

```bash
# Ejecutar el mismo banco y crear un PR borrador con el resumen saneado
npm run bench:gpu:sync
# Se conservan las opciones de la medición
npm run bench:gpu:sync -- --suite smoke --size 320x180 --spp 2 --repeat 2 --motion 0
# Sin volver a medir: carpeta de una ejecución finalizada (también en Windows)
npm run bench:gpu:sync -- --sync-existing "C:/Users/tu_usuario/CineForge-benchmarks/20261229-100000-000000"
# Revisar el resumen local sin acceso remoto ni publicar
npm run bench:gpu:sync -- --sync-existing "RUTA_DE_EJECUCIÓN" --sync-dry-run
# Diagnóstico CPU del propio contrato de salida, nunca crea PR
npm run bench:gpu:sync -- --preflight --suite full --sync-dry-run
npm run test:bench:sync
```

Necesitas Git y GitHub CLI (`gh`) instalados, con acceso autenticado en `github.com` y permiso para crear ramas/PR en `m4ndingo/flametin`. Si falta autorización, inicia sesión con `gh auth login` en tu equipo (no pegues claves ni tokens al agente). El sincronizador no modifica la configuración global de Git ni ejecuta `gh auth setup-git`. Utiliza una copia temporal separada del checkout y el helper de credenciales de `gh` únicamente para sus operaciones Git. No hay servicio de pago adicional. Puede necesitar red para comprobar el historial y crear el borrador.

**Lo único que se comparte** es un JSON numérico de esquema `cinebench-result` v1 en `cineforge/benchmarks/results/<commit>/<digest>.json`. Se comprueba que el commit medido pertenece a la rama autorizada y que los árboles de motor/ejemplos, el ejecutor y los archivos preflight HTTP son los del commit exacto (admitiendo los bytes Git exactos o la conversión completa LF→CRLF de los textos UTF-8 permitidos, sin BOM, CR preexistente ni caracteres de control salvo tabulación y LF, en checkouts Windows con `core.autocrlf=true`). No se admiten mediciones de código rastreado modificado ni commits privados/locales. La resolución, muestras, casos fijos, conteos, cuantiles p50/p95/máximo de tiempos y memoria, y deltas visuales numéricos se extraen de las series completas. Los campos de hardware se limitan a una clase heurística y familia de proveedor; un ordinal de grupo vale solo dentro de ese resumen y no identifica una máquina entre ejecuciones. No se comparten capturas, manifest originales, raw, CSV, rutas, URL local, fecha de ejecución, nombre de equipo, versión del navegador/controlador, números de serie, datos de cuenta, texto de error ni otros campos libres. Los resultados parciales con series completas se etiquetan como tales y conservan la salida 2; no se publican preflight, ejecuciones vivas, truncadas, incoherentes ni resúmenes vacíos. Los datos se validan y acotan antes de cualquier operación remota. Una vista previa `--sync-dry-run` solo valida archivos locales: no acredita la ascendencia remota ni la GPU.

La rama de resultado tiene prefijo `cinebench/results/` e identidad calculada exclusivamente a partir del resumen saneado, con título de PR `CineBench result:`. Su destino es siempre `release/cineforge-0.5.82-local`, nunca `main`. La publicación crea solo una rama nueva (sin sobrescribir ni forzar una existente) y un **PR borrador**. Repetir `--sync-existing` sobre la misma ejecución saneada reutiliza el PR/archivo si ya existe y coincide exactamente; si una rama o PR existente contiene otros cambios, se detiene. No reabre PR cerrados ni fusiona automáticamente. Si la conexión se corta entre subir la rama y abrir el PR, reintenta la misma carpeta. El enlace confirmado se muestra al final. No publiques los PNG ni otros archivos del banco manualmente como parte de esta ruta.

El benchmark sigue midiendo tiempos de pared; la identificación de hardware no equivale a certificar GPU física (`gpuCertified:false`). La comparación P/R puede incluir dispositivos diferentes y no demuestra por sí sola un defecto. En Mi GPU, los impactos de geometría sobre los rayos de prueba (por ejemplo 87/144) no son el número de coincidencias de la máscara CPU/GPU: los demás rayos pueden ver cielo. Solo una máscara comparada y concordante acredita los rayos muestreados, no todos los píxeles. La etiqueta de referencia histórica de PR 7 conserva su significado; una versión posterior puede medirse normalmente aunque `referenceEngine:false`. No extrapoles el coste al corto ni mezcles mediciones de adaptadores/poses/tamaños distintos. La revisión y la fusión son pasos separados.
