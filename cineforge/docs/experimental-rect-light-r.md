# RectLight · emisor rectangular acotado para fotograma R

**Disponibilidad:** el contrato descrito solo es utilizable si la versión instalada y aprobada incluye el descriptor, empaquetado, host WebGPU y entradas R-only completas. Tener las declaraciones TypeScript, unos tests, un parche o una versión de investigación no significa que la función esté publicada ni validada en un dispositivo real. Verifica los módulos instalados `src/rect-light-route.js`, `src/rect-light-wgsl.js`, `src/rect-light-entry.js`, `WebGpuRenderer` y `RectAreaLight` en `src/types.d.ts`. Si falta la ruta completa, informa del límite, no inventes una implementación ni sustituyas por luz puntual.

## Autoría y límites

`Frame.areaLights?: readonly RectAreaLight[]`. Ausencia o `[]` mantiene el camino OFF; propiedad explícita `undefined`, `null`, arrays dispersos, más de un rectángulo, campos extra, propiedades heredadas, ocultas o getters se rechazan. El módulo capaz de activar esta ruta anuncia su propia propiedad de datos enumerable `hasAreaLights:true`, incluso en sus poses OFF. `Film.world.areaLights` admite el array estático o una función temporal que lo devuelve; `Film.descriptor()` declara el metadato sin evaluar la función.

El único descriptor contiene exactamente:

| Campo | Alcance |
| --- | --- |
| `kind` | Literal `'rect'` |
| `id` | Cadena no vacía, ≤256 caracteres; distinta de IDs de objetos suministrados |
| `center` | XYZ mundial finito, cada componente −10.000…10.000 |
| `axisU`, `axisV` | Tripletes unitarios ortogonales, tolerancia 1e−6; emite por U×V |
| `width`, `height` | Cada dimensión 0,005…100 unidades |
| `color` | Triplete sRGB normalizado 0…1 |
| `radiance` | Factor 0…16; el motor convierte color a lineal para `Le` |

La geometría f32 de esquinas debe representar ese mismo rectángulo; dimensiones pequeñas en coordenadas extremas pueden rechazarse. No desplazar/ampliar la fuente para ocultarlo. El packer crea automáticamente dos triángulos reales con material ordinario no emisivo ABI8 y dos tags internos. Muestreo MIS combina fuente explícita y BSDF. No añadir una duplicación emisiva ni portadora puntual. Emitir solo por su cara U×V no equivale a un cono puntual ni a una luz de disco.

- Fotograma completo ordinario **WebGPU R**; cámara pinhole de aire, sin cámara libre, guiada, diagnóstico, DOF, shutter ni inspección. Cámara original finita, exposición y cielo ordinarios auditados.
- `sun.intensity:0`, `environment.fogDensity:0` explícitos; omite `lights` o usa `[]`. Sin luces puntuales/conos/extendidas, shafts, niebla finita, atmósfera, nubes, vacío, agua/transmisión, cáusticas, bloom o reconstrucción activos; no añadir otros campos experimentales aunque parezcan inertes.
- Mallas indexadas con posiciones/normales Float32Array e índices Uint32Array, `kind:'default'` explícito, color normalizado, opacidad 1 u omitida, rugosidad 0,11…1, metalizado 0…1, grano 0…0,06, emisión cero. Objetos visibles con sombras (`castShadow:true` o por defecto); no objetos ocultos, `castShadow:false`, otros kinds/materialName, clearcoat/substrate, transmisión/SSS, phase/brushed/edge wear. Valores omitidos permitidos mantienen defaults.
- Hasta 2.048 objetos de autor, 65.536 triángulos incluidos los dos de la fuente y extensión mundial empaquetada ±10.100 unidades. La lista cerrada exacta está en `src/rect-light-route.js`. Estos límites no garantizan calidad o velocidad arbitrarias.

## Probeta genérica local

Crea tú `examples/rect-still.js` en una instalación autorizada; no es una escena preinstalada ni un registro de estudio oficial. Es un pequeño ejemplo procedural independiente, no una referencia de calidad cinematográfica.

```js
import { Film, box } from '../src/engine.js';

const f = new Film({id:'rect-still',title:'Rect · sombra de área',duration:1,fps:24});
f.world.sun = {direction:[0,1,0],color:[1,1,1],intensity:0};
f.world.environment = {
  skyTop:[0,0,0],skyHorizon:[0,0,0],fogColor:[0,0,0],
  fogDensity:0,ambient:.12,exposure:1
};
const matte = {kind:'default',color:[.4,.4,.4],roughness:.65,metallic:0,grain:0};
f.world.add(box(3,.1,3),matte,{position:[0,-.05,0],castShadow:true});
f.world.add(box(.4,.8,.4),matte,{position:[.25,.4,.1],castShadow:true});
f.world.areaLights = [{
  kind:'rect',id:'panel',center:[0,2,0],axisU:[1,0,0],axisV:[0,0,1],
  width:1.6,height:1.2,color:[1,.8,.6],radiance:1.4
}];
f.shot(0,1,{eye:[0,1.1,3.8],target:[0,.9,-.15],fov:48});
export const film = f.descriptor();
```

Para un módulo manual con `frame(t)`, declara explícitamente `hasAreaLights:true`. Conserva un ID único. Registra el módulo local desde `cineforge/` con un instante real seleccionado:

```sh
node scripts/register_project.mjs --module rect-still.js --time 0.5 --json
```

**Sin `--preview`**: el registro Rect lo rechaza para no confundir una imagen aportada con una captura física. El registro conserva `hasAreaLights:true`, comprueba el descriptor/fotograma estructural y obtiene el servidor o URL local real. Usa el enlace Mi GPU devuelto, con su origen y puerto efectivos; por ejemplo, su ruta será `gpu.html?module=rect-still.js&film=rect-still&t=0.5`. No presupongas el puerto. Pulsa **Iniciar** y verifica el fotograma R en la resolución/spp solicitados. La ficha P puede informar del límite pero no mostrar una aproximación. Si capturas una imagen R real tras verificar el render, consérvala como evidencia local separada del registro. No añadas probetas al catálogo oficial ni publiques archivos automáticamente.

## Qué se puede comprobar y qué no

El host selecciona explícitamente el uniforme Rect MIS de 512 B (prefijo legado 448 B + 64 B), material ABI8, post 16 B y dos tags. El control OFF no crea panel. La escena/parametrización se rederiva y verifica frente al Frame original; el host conserva el fotograma anterior ante rechazos de preparación/compilación. Si se cambia tiempo, exposición, resolución o ajustes, la vista anterior no es un resultado nuevo. Comprueba el render final y su máscara geométrica verificada, no solo el shell de metadatos ni los tests.

**Sin P, preview rápido, A/B, comparación física, inspección/cámara libre, diagnósticos, Worker (incluido `rpack=worker`) ni reproducción/exportación de vídeo.** Solo ajuste de exposición en la ruta admitida. No uses `scripts/gpu_native_smoke.py`, `scripts/export_scene.js`, `scripts/cycles_export_scene.js`, los exportadores CLI que los emplean ni exportación de clip WebGPU para esta ruta: se rechaza deliberadamente el Rect activo/anunciado en estos caminos en lugar de producir un render de stock engañoso. No habilites un fallback propio. Si el usuario exige P o vídeo, explica que este alcance no lo satisface.

Compara un R válido con el control geométrico y físico pertinente, misma pose/cámara/resolución/exposición/spp. Si comparas un punto axial, `I=Le×área` iguala el eje lejano, no la potencia isotrópica total; declara diferencias geométricas. Evalúa cara emisora, sombra y penumbra, reflejo consistente, ausencia de panel duplicado y fugas. No califiques un digest, un mock, un control de bytes ni una única toma como calidad cinematográfica, rendimiento GPU real o un vídeo verificado. El trazador conserva sesgos existentes de transporte indirecto; no es GI general sin sesgo. Mide preparación/compilación/trazado y dispositivo real; una ejecución software no equivale al GPU del usuario.

Usa el contrato de **Mandatory AI invocation feedback** de `skills/procedural-cinema/SKILL.md`: cada llamada observable, también delegada o fallida, devuelve su recibo local `feedback/<id>.json` con modelo efectivo y procedencia (o `null`), esfuerzo solicitado/confirmado, alcance probado/no probado, resultados y mediciones disponibles, limitaciones motor/host/flujo/desconocido con severidad/prioridad, evidencia local y siguiente acción. No infieras identidad de modelo, tokens, costes, FPS o calidad. No compartas recibos privados automáticamente.
