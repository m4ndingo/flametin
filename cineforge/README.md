# CineForge · Procedural Cinema

![Flametín, personaje 3D procedural renderizado con CineForge](./media/flametin-avatar-v2.jpg)

Portada: reconstrucción V2 procedural de Flametín, proporciones y silueta ajustadas a la identidad del avatar, 7.160 triángulos, render físico WebGPU offline 960×540 / 24 muestras (adaptador CPU software). [Código editable](./examples/flametin-avatar-v2.js) y [reporte](./media/flametin-avatar-v2-render.json).

Motor de cine procedural para agentes de código. Convierte una descripción en una escena 3D editable: el agente escribe geometría matemática, materiales, iluminación, cámara y animación sobre una API común. El motor lo renderiza en WebGL2 o WebGPU en tu dispositivo. No requiere modelos 3D descargados, difusión como resultado ni una API de pago para ejecutar los ejemplos.

## Probarlo con un agente

1. Clona el repositorio y abre **`flametin/cineforge/`** como carpeta de trabajo de tu agente de código.
2. Ten instalados Node.js, Python 3 y un navegador moderno con WebGL2; para el render físico en tu propia GPU se necesita también WebGPU.
3. Describe lo que quieres ver. Por ejemplo:

> Crea un corto de 12 segundos de una estación científica durante una tormenta de arena.

Eso es todo. `AGENTS.md` indica al agente que aplique automáticamente `skills/procedural-cinema/SKILL.md`. La skill se ocupa del motor, geometría procedural, módulo editable, cámara y luces, fotograma real temprano, revisión por piezas, P/R/F cuando esté disponible y verificación del movimiento antes de exportar. No necesitas repetir esas indicaciones ni instalar la skill globalmente. Si tu cliente no lee `AGENTS.md`, pídele una vez que use la skill `procedural-cinema` incluida en el proyecto.

El agente arranca o reutiliza el servidor local correcto, registra el borrador cuando obtiene un fotograma válido y te entrega sus enlaces directos de **visor 3D, Mi GPU y Estudios**, con el puerto y el instante reales. La portada selecciona el último proyecto local por defecto y, al cargarlo, recupera el último válido si el más reciente falla. Los doce estudios oficiales no cambian y nada se publica automáticamente. La validación del descriptor y de las rutas permite abrir el proyecto; no equivale a aprobación visual. Si aportas una referencia para reproducirla, la skill exige medir y comparar proporciones, silueta, rasgos, pose y color: la fidelidad precede a la estética.

### Explorar los ejemplos sin agente

Desde `cineforge/`, ejecuta:

```bash
npm run serve
```

Abre la **URL que devuelve el comando**. Puede ser `http://127.0.0.1:8000/` u otro puerto si el anterior está ocupado. Desde el visor elige un proyecto y pulsa **Cargar vista 3D**. Los enlaces ordinarios muestran primero los controles, sin calcular la escena ni arrancar la GPU. En **Mi GPU**, la vista 3D está desactivada inicialmente; puedes cargarla o pulsar **Iniciar** para calcular el fotograma físico sin generar una vista raster oculta. La geometría de proyectos conocidos se prepara en un Worker cuando la ruta lo admite; el BVH, la subida y el render aún pueden esperar o bloquear por el navegador/dispositivo. Si Mi GPU no admite el Worker, `worker=off` añadido a la URL fuerza conscientemente la ruta local de compatibilidad. No abras el HTML mediante `file://`. Empieza con 480p/1 spp para ajustar iluminación y después sube resolución y muestras.

**Prueba experimental opcional:** añade `rpack=worker` una sola vez al enlace de Mi GPU para TRANSFER (`gpu.html?film=transfer&t=0.3&rpack=worker`), ARCUS (`gpu.html?film=arcus&module=research-arcus-active.js&t=4&rpack=worker`) o un borrador local ordinario registrado con `scripts/register_project.mjs` (usa su enlace GPU exacto, con `film` y `module` únicos, y añade `&rpack=worker`). Con la vista previa apagada, pulsa **Iniciar**; en WebGPU compatible (modo equilibrado o seguro), el mismo Worker prepara escena, ajustes y BVH sin enviar la geometría cruda primero. No se activa por defecto ni deduce elegibilidad del borrador más reciente, del selector o de módulos desconocidos. P, A/B, Medir, exportación, inspección y rutas protegidas no adquieren esta capacidad. El registro no garantiza compatibilidad: cada fotograma original y ajustado se valida; si se anuncia una ruta física incompatible durante la carga experimental, o el pack falla tras intentarse, no se pasa a la ruta raw. Usa el enlace normal sin `rpack=worker` si necesitas su ruta anterior. Las pruebas verifican paridad de bytes y cancelación con GPU simulada; no certifican imágenes, tiempos, hardware ni controladores reales.

### Recuperar un módulo ya creado (solo si hace falta)

Si tenías una escena anterior no registrada, el agente puede recuperarla con este comando desde `cineforge/`:

```bash
node scripts/register_project.mjs --module estacion-orbital.js
```

La herramienta arranca o reutiliza el servidor de este checkout y devuelve los enlaces con su URL real. Para registrar una imagen **ya renderizada y revisada** en un instante exacto, el agente añade `--time 2.25 --preview ruta/al/fotograma.png` usando el tiempo y archivo que realmente comprobó. Sin imagen no se inventa una prueba visual. `--port` es opcional: el puerto solicitado es preferido, no garantizado. Recarga el navegador si ya estaba abierto.

El control de calidad de imagen también es obligatorio: compara P y R, conserva contraste, color y detalle, y diagnostica antes de cambiar luces o exposición. `scripts/image_quality_review.py` genera una hoja y un informe regional auditable, con o sin referencia, sin asignar puntuaciones de calidad falsas.

## Escenas orbitales

La ruta experimental de [luces puntuales ampliadas y haces](./docs/extended-lighting.md) especifica 16 luces/conos, límites P/R y combinaciones explícitamente rechazadas. Las pruebas comparativas son un banco diagnóstico, no aprobación cinematográfica.

Para orientar un cono puntual importa `spotLightAt` desde `src/engine.js`: `spotLightAt({position:[0,1.5,0],target:[0,.5,0],color:[1,.92,.78],intensity:4,innerDeg:10,outerDeg:32})`. Los grados son semiángulos; devuelve el descriptor de cono existente en radianes. Sólo para fotogramas compatibles: P directas sin sombra propia y R visibilidad puntual, no luces de área/MIS.

La opción `environment.vacuum: {}` elimina el relleno terrestre implícito, la niebla y el halo atmosférico en P y R. Mira [capacidades, pruebas y límites orbitales](./docs/orbital-capabilities.md). Aún no incluye nubes volumétricas ni una atmósfera planetaria real.

## Qué incluye

- `src/`: API de escena, geometría procedural, materiales, preview WebGL2, render físico experimental WebGPU, comparación A/B y diagnósticos.
- `examples/`: código de los doce estudios y generadores de prueba.
- `skills/procedural-cinema/`: instrucciones reutilizables para agentes.
- `experiments/component-library/`: registro y API de componentes reutilizables.
- `scripts/`, `docs/`, `tests/`: render, exportación, evaluación y pruebas.

```bash
npm run test:quick
npm test
```

Python wgpu, Blender/Cycles, ffmpeg y Playwright son opcionales para flujos offline/exportación, no necesarios para el visor con GPU. Consulta los `--help` de los scripts y `docs/`. La skill describe cómo verificar la calidad visual: geometría, materiales, luz, plausibilidad, composición y limpieza; no confundir más muestras o tests de código con realismo.

**Límites:** el agente genera código, no el motor automáticamente a partir de texto. El render físico está en desarrollo; el rendimiento depende del hardware, la escena y la calidad. El repositorio público es código y ejemplos: no contiene el archivo privado, fotos de referencia o vídeos históricos; algunas pruebas de comparación/clip están disponibles solo al renderizarlas nuevamente.

Versión **0.5.82-core.1**: núcleo del motor 0.5.82 con la interfaz y ejemplos públicos anteriores conservados.

## Agua procedural: flotación, contacto y óptica

La skill incluye automáticamente las comprobaciones físicas y visuales cuando la escena contiene agua. Los módulos de flotación/superficie libre, contacto/menisco y salpicaduras/espuma son independientes y reutilizables desde `src/engine.js`, con contrato TypeScript. La guía y ejemplo neutro están en [docs/fluid-api.md](docs/fluid-api.md). La simulación es una aproximación determinista de superficie libre, no un CFD tridimensional.

## ModelKit

Esta variante local usa los módulos esenciales del motor 0.5.82 (WebGL2, WebGPU y empaquetado actual) con los 12 ejemplos y visores públicos anteriores. No incluye nuevos módulos de escenas, ni el frontend de laboratorio/estudios, ni activa modos de investigación por defecto. Las dependencias opt-in del núcleo son experimentales y no están certificadas para todos los dispositivos. Ejecuta `npm run test:core` para verificar el contrato local y el núcleo, o `npm run test:modelkit` para el modelado. Usa `npm run serve`; abre `modelkit.html` desde la URL devuelta y pulsa **Abrir vista 3D** cuando quieras construir y explorar la rejilla. La ficha y sus controles aparecen antes de importar el motor; durante la compilación, el controlador gráfico aún puede bloquear. Para una prueba técnica explícita y limitada a ModelKit, abre `modelkit.html?shaderProfile=modelkit-generic-opaque-v1`: usa el fragmento reducido experimental y conserva el raster completo como ruta por defecto. No equivale a certificar latencia de navegador/GPU. Consulta [docs/modelkit.md](./docs/modelkit.md). No se añaden referencias, imágenes, vídeos, capturas ni archivos históricos de pruebas. Cada invocación de la skill devuelve un informe local con modelo y limitaciones detectadas.
