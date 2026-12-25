# CineForge · Procedural Cinema

![Flametín, personaje 3D procedural renderizado con CineForge](./media/flametin-avatar-v2.jpg)

Portada: reconstrucción V2 procedural de Flametín, proporciones y silueta ajustadas a la identidad del avatar, 7.160 triángulos, render físico WebGPU offline 960×540 / 24 muestras (adaptador CPU software). [Código editable](./examples/flametin-avatar-v2.js) y [reporte](./media/flametin-avatar-v2-render.json).

Motor de cine procedural para agentes de código. Convierte una descripción en una escena 3D editable: el agente escribe geometría matemática, materiales, iluminación, cámara y animación sobre una API común. El motor lo renderiza en WebGL2 o WebGPU en tu dispositivo. No requiere modelos 3D descargados, difusión como resultado ni una API de pago para ejecutar los ejemplos.

## Probarlo en dos minutos

1. Clona o descarga este repositorio y abre una terminal en su carpeta.
2. Necesitas Python 3, Node.js y un navegador moderno con WebGL2/WebGPU y aceleración gráfica.
3. Sirve los ficheros localmente:

```bash
python scripts/serve_local.py
```

En Windows: `py scripts/serve_local.py`. El agente lo ejecuta automáticamente, reutiliza un servidor CineForge existente o inicia uno local, e indica el puerto real. Abre [el visor](http://localhost:8000/) y [Mi GPU](http://localhost:8000/gpu.html). Prueba [ARCUS](http://localhost:8000/?film=arcus&module=research-arcus-active.js&t=4). No abras el HTML mediante `file://`. Empieza con 480p/1 spp en el trazador para ajustar iluminación, después sube resolución y muestras.

## Usar la skill con un agente

Abre la carpeta del proyecto en tu agente de código. `AGENTS.md` le indica que lea `skills/procedural-cinema/SKILL.md`, el contrato `src/types.d.ts`, `src/engine.js` y los ejemplos. Si tu cliente admite skills de proyecto, puedes copiar `skills/procedural-cinema/` a `.agents/skills/procedural-cinema/`.

Ejemplo de prompt (solo el resultado creativo):

> Crea un corto de 12 segundos de una estación científica durante una tormenta de arena.

Eso es todo. La skill arranca o reutiliza el servidor local y te entrega la URL. Impone automáticamente el contrato técnico: motor existente, geometría procedural, módulo editable, cámara y luces, fotograma real temprano, revisión por piezas, P/R/F cuando esté disponible y verificación del movimiento antes de exportar. No necesitas repetir esas indicaciones. Si aportas una referencia para reproducirla, la skill exige medir y comparar proporciones, silueta, rasgos, pose y color antes de aceptar el modelo; la fidelidad precede a la estética.

El agente produce el código y comprueba las imágenes; no tiene que reescribir el renderer. Cada proyecto nuevo exporta `film` o `films[]`, con `frame(t)`, cámara, luz, materiales y objetos. El agente registra automáticamente el borrador local al generar el primer fotograma válido: aparece en la página principal, Mi GPU y Estudios, sin cambiar los doce estudios oficiales. La página principal abre el último proyecto local por defecto. Además, entrega enlaces directos. Si ya tenías una escena creada antes de esta actualización, desde `cineforge/` ejecuta:

```bash
node scripts/register_project.mjs --module estacion-orbital.js --port 8000
```

Sustituye el módulo/puerto si corresponde. Recarga el navegador. El control de calidad de imagen también es obligatorio: compara P y R, conserva contraste, color y detalle, y diagnostica antes de cambiar luces o exposición. `scripts/image_quality_review.py` genera una hoja y un informe regional auditable, con o sin referencia, sin asignar puntuaciones de calidad falsas.

## Escenas orbitales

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

Versión 0.5.41.

## Agua procedural: flotación, contacto y óptica

La skill incluye automáticamente las comprobaciones físicas y visuales cuando la escena contiene agua. Los módulos de flotación/superficie libre, contacto/menisco y salpicaduras/espuma son independientes y reutilizables desde `src/engine.js`, con contrato TypeScript. La guía y ejemplo neutro están en [docs/fluid-api.md](docs/fluid-api.md). La simulación es una aproximación determinista de superficie libre, no un CFD tridimensional.
