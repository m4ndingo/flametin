# CineForge · Procedural Cinema

![Flametín, personaje 3D procedural renderizado con CineForge](./media/flametin-avatar-v2.jpg)

Portada: reconstrucción V2 procedural de Flametín, proporciones y silueta ajustadas a la identidad del avatar, 7.160 triángulos, render físico WebGPU offline 960×540 / 24 muestras (adaptador CPU software). [Código editable](./examples/flametin-avatar-v2.js) y [reporte](./media/flametin-avatar-v2-render.json).

Motor de cine procedural para agentes de código. Convierte una descripción en una escena 3D editable: el agente escribe geometría matemática, materiales, iluminación, cámara y animación sobre una API común. El motor lo renderiza en WebGL2 o WebGPU en tu dispositivo. No requiere modelos 3D descargados, difusión como resultado ni una API de pago para ejecutar los ejemplos.

## Medir mi GPU

Desde esta carpeta ejecuta `npm run bench:gpu` o pídele a Codex que lo ejecute y analice el informe. El [banco local](docs/cinebench.md) prepara sus dependencias, abre el navegador y escribe `diagnostico.md` y los datos en `~/CineForge-benchmarks/`. Requiere Node 24, Python 3.10+ con venv y pip, y una sesión gráfica. La primera ejecución puede descargar dependencias y Chromium. Para validar solo las escenas y el servidor usa `npm run bench:gpu -- --preflight`. Si quieres enviar los resultados al repositorio, usa explícitamente `npm run bench:gpu:sync`; para un banco ya finalizado, `npm run bench:gpu:sync -- --sync-existing RUTA`. Se crea únicamente un PR borrador con el resumen saneado; las capturas y datos originales quedan en local. Consulta [sincronización CineBench](docs/cinebench.md#sincronización-opt-in-con-github).

## Probarlo con un agente

1. Clona la rama explícita y abre **`flametin/cineforge/`** como carpeta de trabajo de tu agente de código.

   ```bash
   git clone --branch release/cineforge-0.5.82-local --single-branch https://github.com/m4ndingo/flametin.git
   cd flametin/cineforge
   git branch --show-current
   git rev-parse HEAD
   ```

   Registra el commit exacto. El identificador de paquete y visor de esta edición es `0.5.82-core.2`; no equivale a la edición privada del laboratorio.
2. Ten instalados Node.js, Python 3 y un navegador moderno con WebGL2; para el render físico en tu propia GPU se necesita también WebGPU. Las rutas ordinarias no requieren instalar dependencias npm externas. Las pruebas de esta revisión se ejecutan con Node 24; otras versiones no están certificadas aquí.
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

En el visor principal, si el controlador admite compilación paralela KHR y la compilación inicial sigue pendiente a los 60 s, aparece un aviso sin reiniciar el trabajo. La espera de la interfaz tiene un límite de 240 s por grupo; **Cancelar carga** abandona la solicitud de vista, pero no puede detener por sí solo el compilador nativo. Si el trabajo anterior sigue pendiente, el próximo intento explícito espera su finalización antes de crear otro contexto; esa espera también se puede cancelar. No se dibuja una escena abandonada ni se inicia otra compilación automáticamente. Si no se puede constatar la finalización, reinicia la pestaña. Algunos controladores pueden bloquear al compilar o enlazar, especialmente sin KHR; no se certifica una aceleración ni cancelación nativa.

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

La opción `environment.vacuum: {}` elimina el relleno terrestre implícito, la niebla y el halo atmosférico en P y R. Mira [capacidades, pruebas y límites orbitales](./docs/orbital-capabilities.md). No incluye nubes volumétricas 3D ni un sistema planetario general. Existe una ruta opt-in separada y acotada de atmósfera esférica clara Rayleigh/Mie, descrita en el apartado experimental; no se mezcla con vacío ni con la niebla ordinaria.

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

Versión de paquete/interfaz **0.5.82-core.2**: primera estabilización del núcleo local de la línea 0.5.82. Incluye la ruta ordinaria con la skill y las herramientas locales; las rutas experimentales existentes mantienen sus límites, y no se activan automáticamente. El commit exacto distingue las revisiones; el fichero `research-status.json` describe solo el catálogo público local, no es un registro de release ni de aprobación de los experimentos. No confundir la prueba local con la edición privada del laboratorio.

### Comprobar la instalación

Desde `cineforge/`, en una copia limpia de la revisión elegida, con Node 24 y Python 3:

```bash
npm run test:core
npm run test:bench
npm run test:bench:sync
npm run bench:gpu -- --preflight --suite full
npm run serve
```

Estas pruebas comprueban código, metadatos, preparación y flujo de sincronización simulado/local; **no** publican resultados ni prueban tu GPU física. La suite completa de la versión se comprueba por separado con `npm test`. Abre la URL real devuelta por `serve`: para el ejemplo TRANSFER comprueba P (Cargar vista 3D), órbita, pan, zoom y pase temporal; después abre Mi GPU e inicia R con la misma pose. Anota backend, adaptador, resolución, spp y tiempos reales; si un backend no funciona, no presentes el otro como equivalente. Para verificar también la skill, pide al agente un pequeño objeto procedural ordinario editable y abre sus enlaces registrados; el registro de un borrador no sustituye al render revisado. La prueba estructural no certifica calidad visual, rendimiento ni animación/exportación.

Conserva las escenas de trabajo y sus pruebas fuera de la publicación del motor. El registro `examples/local-projects.js` es un archivo rastreado que el comando de registro modifica, y los nuevos módulos de `examples/` no se ignoran por defecto: usa una copia de trabajo separada y nunca añadas todo el directorio a un PR del núcleo. Revisa solo los archivos de código/documentación autorizados; no incluyas borradores, imágenes generadas, informes de IA, archivos de benchmark sin sanear ni referencias privadas. Los informes locales de IA se guardan fuera de toda la raíz Git y de la raíz servida, según [el contrato v1](docs/ai-feedback.md); no los hagas accesibles mediante enlaces.

## Agua procedural: flotación, contacto y óptica

La skill incluye automáticamente las comprobaciones físicas y visuales cuando la escena contiene agua. Los módulos de flotación/superficie libre, contacto/menisco y salpicaduras/espuma son independientes y reutilizables desde `src/engine.js`, con contrato TypeScript. La guía y ejemplo neutro están en [docs/fluid-api.md](docs/fluid-api.md). La simulación es una aproximación determinista de superficie libre, no un CFD tridimensional.

## ModelKit

Esta variante local conserva los visores y los doce estudios públicos anteriores (más escenas de código auxiliares), con módulos opt-in y probetas diagnósticas adicionales. No se añaden nuevos estudios oficiales, ni el frontend privado de laboratorio, ni se activan los experimentos por defecto. Las dependencias opt-in del núcleo son experimentales y no están certificadas para todos los dispositivos. Ejecuta `npm run test:core` para verificar el contrato local y el núcleo, o `npm run test:modelkit` para el modelado. Usa `npm run serve`; abre `modelkit.html` desde la URL devuelta y pulsa **Abrir vista 3D** cuando quieras construir y explorar la rejilla. La ficha y sus controles aparecen antes de importar el motor; durante la compilación, el controlador gráfico aún puede bloquear. Para una prueba técnica explícita y limitada a ModelKit, abre `modelkit.html?shaderProfile=modelkit-generic-opaque-v1`: usa el fragmento reducido experimental y conserva el raster completo como ruta por defecto. No equivale a certificar latencia de navegador/GPU. Consulta [docs/modelkit.md](./docs/modelkit.md). No se añaden referencias, imágenes, vídeos, capturas ni archivos históricos de pruebas. Cada invocación de la skill devuelve un [informe local v1 de modelo y limitaciones](docs/ai-feedback.md). Valídalo con `node scripts/validate_ai_feedback.mjs RUTA_DEL_INFORME --check-evidence` desde este proyecto. Guarda los recibos fuera de toda la raíz Git y del checkout HTTP servido, sin enlaces hacia ellos, y no los publiques automáticamente; un archivo ignorado por Git no queda oculto del servidor HTTP local.


El operador `extrudeSimpleProfile` está disponible para extrudir perfiles cóncavos simples de 3–64 puntos CCW, sin bisel, agujeros ni booleanas. No cambia `extrudeProfile` convexo. Consulta la [probeta L/U y límites del operador](./docs/modelkit.md#extrusión-recta-de-contorno-simple-cóncavo-opt-in). Es una API geométrica explícita y no una aprobación visual ni una aceleración de render.

## Rutas experimentales acotadas

**Materiales Shelter (opt-in):** cinco campos procedurales registrados en la [biblioteca de componentes](./experiments/component-library/README.md), con selección automática de autoría solo para geometría fija y seca apropiada, sin alterar los proyectos existentes. Consulta [materiales](./docs/shelter-materials.md) y [banco P/R](./docs/shelter-pr.md); refracción, SSS volumétrico, coordenadas locales animadas y GPU móvil permanecen pendientes.

Estas capacidades están presentes como rutas de código y ejemplos de prueba explícitos, no como materiales, iluminación o simulación universales ni como escenas oficiales recién aprobadas. No se mezclan implícitamente. Cada ruta conserva sus propias exclusiones; si la escena no encaja en ellas, informa del límite en lugar de omitir efectos o rebajarla a otro backend.

- **Luces puntuales ampliadas y Gaussian HDR:** [contrato y probetas](./docs/extended-lighting.md), incluida la combinación limitada. P es una aproximación sin sombras locales; R aplica el Gaussian explícito. Para la prueba conjunta usa `gpu.html?module=c64-light-bloom-combined.js&film=c64-lb-spot-center-gaussian&t=2`.
- **Niebla finita:** perfil opt-in `finite-aabb-single-scatter-v1`, R compatible direccional y un volumen acotado; consulta [el perfil y sus limitaciones](./docs/extended-lighting.md#bounded-finite-dry-volume-r-opt-in). No equivale a niebla volumétrica completa, y P no reproduce la contribución finita. La probeta genérica está en [examples/c65-finite-dry-chart.js](./examples/c65-finite-dry-chart.js).
- **RectLight:** un rectángulo de área y MIS en R exclusivo, no luces de área genéricas ni SpotLight. La [guía](./docs/experimental-rect-light-r.md) contiene el módulo genérico que puedes crear y registrar sin `--preview` para abrir Mi GPU; no dispone de P, Worker, animación ni exportación.
- **Color RGB continuo por vértice:** [contrato directo experimental](./docs/experimental-vertex-rgb.md) y [probeta genérica](./examples/vertex-rgb-direct.js). Solo fotograma directo P y R stock-fast, materiales secos opacos de arena/piedra y opción `vertexColorExperiment:true`. No uses registro de Films, visores generales, parámetros A/B, Worker, móvil, animación ni exportadores. Renderiza desde el código de la guía usando dos canvas separados; en R usa `WebGpuRenderer.create(renderCanvas,{traversal:'fast'})` y `setFrame(frame,{width:640,height:360,vertexColorExperiment:true})`.
- **Materiales y atmósfera:** existen variantes experimentales P/R separadas de `material.clearcoat` / `clearcoatRoughness` y `material.energySubstrate:'paired-fresnel'` para superficies secas opacas dentro del dominio cerrado de [clearcoat](./src/pbr-clearcoat-study.js) y [sustrato](./src/pbr-substrate-energy.js); no son PBR universal ni se combinan entre sí. La [atmósfera esférica clara](./src/physical-atmosphere.js) es dispersión única Rayleigh/Mie opt-in con `environment.atmosphere` (preset exportado `earthAtmosphere`), geometría seca y sol direccional de `angularRadius:0`, sin nubes, vacío, niebla legacy ni luces locales. No equivale al sistema planetario general, nubes 3D, materiales universales o aprobación visual/hardware. Consulta las validaciones del código antes de producir contenido; no se incluyen los estudios privados. Para estas tres variantes activas usa el visor WebGL2 P o Mi GPU WebGPU R: los exportadores nativos legacy (raster y smoke WGSL) no cargan sus shaders y rechazan estas rutas; el backend opcional Blender/Cycles usa un modelo distinto de materiales y cielo, y también rechaza estas tres variantes activas, incluso al renderizar JSON previamente exportado. No cuentan como verificación del efecto ni de su calidad.
- El perfil ModelKit reducido y `rpack=worker` son opciones separadas; siguen las limitaciones de sus apartados anteriores y no habilitan los demás experimentos.

Para comprobar el conjunto ejecuta `npm test` (la ruta `test:core` solo cubre un subconjunto); para RGB directo también puedes ejecutar `node --test tests/vertex-color-direct-host.test.js tests/vertex-color-v3-stock-route.test.js`. Los controles de código y las pruebas de render por software no certifican la calidad visual de cada proyecto, ni el rendimiento de GPU física/navegador.
