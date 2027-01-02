# Cinco materiales procedurales para CineForge

Estudio de [The Living Shelters · Generators](https://github.com/pradeepxkapoor/the-living-shelters/tree/4ff0b6a5c6d237f88a9da9673d5cf8e47450e39f/Generators)
sobre `release/cineforge-0.5.82-local`, base `5e1d2446ea2ef227c96cf6cceacfefbf9a454a79`.
Se adaptan ideas y parámetros de los nodos Python a campos matemáticos de CineForge.
[Licencia MIT original y atribución](../licenses/the-living-shelters-MIT.txt).
Al redistribuir la adaptación se debe conservar ese aviso completo. El alcance se
limita a los generadores. No se incorpora la película, imágenes, audio, escenas
Blender ni datos de textura.

## Comparación

En Blender, `atelier.py::patina` vincula rampas de pigmento, variación de
rugosidad, altura, poros y un Principled BSDF. Las funciones adicionales de cada
especie sustituyen o modulan esos campos. Aquí se reutilizan el hash entero, el
gradiente, el filtrado por huella y la protección de normales de CineForge.
La escala se ha ajustado para piezas de aproximadamente una unidad de ancho.

| Generador y rasgo estudiado | Base de CineForge | Nueva opción y diferencias |
| --- | --- | --- |
| `coil.py::aragonite`, `stonework.py::shard_mat` y `cathedral.py::shutter_mat`. Color angular, brillo y paso de luz | `shell-nacre` interpreta fase de crecimiento. `mineral-microfacet-varied` ofrece relieve opaco | `mineral-translucent` añade bandas onduladas, tinte angular RGB y transmisión difusa del 31 % en una lámina. No necesita fase de malla |
| `aqueduct.py::ceramic`. Manchas oscuras, motas claras y picaduras mates | `glazed-ceramic`, `speckled-glaze` y `tactile-glaze` ya modelan esmaltes y grano | `aged-ceramic` separa mancha amplia, cuerpo y picadura. Las picaduras oscurecen y elevan la rugosidad local |
| `aqueduct.py::foundation` y `cathedral.py::calcite`. Toba, poros y depósitos | `weathered-limestone` comparte ID 26 con roca sedimentaria. `weathered-cut-stone` trabaja a escala fina | `porous-limestone` combina estratos deformados, depósitos claros y poro correlacionado con el relieve. Es una interpretación de caliza porosa |
| `pinna.py::sail`. Celdas, nervios, transparencia y difusión | `leaf-thin-parity` transmite con tinte de clorofila | `crystal-membrane` usa la diferencia de distancias F2−F1 de una vecindad 3D y el peso difuso 0,489 del original. Es una aproximación del borde celular |
| `littoral.py::moss_mat`, `moss_leaf` y `moss_star`. Cojín y hojas separados | `moss` y las geometrías de `createBryophyteCarpet` y `expandMossCanopy` | `moss-cushion` crea la base rugosa verde oliva. Las frondas geométricas existentes se pueden superponer para cambiar la silueta |

## Uso y límites

```js
import {material} from './src/engine.js';
const mica = material('#8ec6c6',{kind:'mineral-translucent',roughness:.29,grain:1});
```

Para nuevas escenas, aplica la recomendación de autoría a cada pieza antes de
crear su material. La admisión no es una comprobación automática de la malla
ni del dispositivo: estos indicadores deben proceder de la inspección de todo
el plano y del backend seleccionado.

```js
import {material} from './src/engine.js';
import {recommendShelterMaterial, createMaterialComponent}
  from './experiments/component-library/index.mjs';

// Una lámina abierta, inmóvil durante todo el plano, con ruta ordinaria
// seca ya comprobada en un navegador de escritorio.
const scope = {
  fixedGeometry: true, ordinaryDry: true,
  openInterface: true, device: 'desktop'
};
const choice = recommendShelterMaterial('mineral-translucent', scope);
const color = [0.557, 0.776, 0.776];
const props = {color, roughness: 0.29, metallic: 0, grain: 1};
const sheetMaterial = choice.shelter
  ? createMaterialComponent(choice.kind, props).material
  : material(color, {kind: choice.kind, roughness: 0.29, grain: 1});
```

Usa `createMaterialComponent` únicamente para la recomendación Shelter admitida;
los tipos alternativos son tipos del motor, no necesariamente entradas de la
biblioteca de componentes. La segunda rama es una elección explícita para una
pieza nueva (inspecciona su dominio y ajusta la autoría); nunca reemplaza un
material que el usuario ya haya pedido ni modifica una escena al renderizarla.

Usar RGB sRGB, `metallic:0`, `opacity:1` y `grain` entre 0 y 1. Con grano cero
desaparecen las variaciones de superficie y permanece la transmisión de las
dos láminas. Para volver al original se restaura el tipo anterior.
Los patrones se evalúan en espacio de mundo, de modo que pueden deslizarse al
mover la pieza. Se recomienda cámara móvil y geometría fija. Antes de promover
estos materiales para cortos con piezas móviles se necesita una coordenada
local estable compartida entre P/R y pruebas de traslación, rotación y escala.
Usar siempre `material.kind` explícito; un alias nuevo mediante `materialName`
sin un `kind` coincidente se rechaza para preservar la coherencia P/R. La atenuación por
huella reduce el detalle fino a distancia. Las cavidades son de sombreado.

Mineral y membrana se diseñan para **una interfaz abierta**, con transmisión
difusa por el reverso. En sólidos cerrados la otra pared puede bloquear el
sol. La partición de energía reutiliza la selección de hemisferio de las hojas
en R y la visibilidad de sombra directa en P. No modela espesor, refracción,
dispersión volumétrica, película espectral ni sombra coloreada sobre un receptor.
P aproxima la iluminación ambiental y carece de sombras de luces locales.
No hay emisión añadida. El tinte angular del mineral es artístico.

Usar los visores WebGL2 P y WebGPU R ordinarios con luz solar y hasta ocho luces
puntuales simples, en seco. Se conserva ABI8 y los shaders originales para
escenas previas. Las variantes se compilan bajo demanda y se almacenan en
cada renderer. El primer uso tiene coste de compilación. Evitar combinaciones
con agua, luces extendidas, atmósfera especial, perfiles de inspección o
materiales experimentales. El plan de animación vuelve al empaquetado completo.
El verificador nativo `scripts/gpu_native_smoke.py` carga la misma variante
WGSL en modo estático. El empaquetado experimental `rpack=worker` de R ordinario no admite los tipos Shelter (ni en la entrada de autoría ni en el resultado empaquetado); usa R normal o la fábrica explícita admitida. El Worker de preparación de escenas sin empaquetado especial no cambia. La P nativa antigua y Cycles rechazan estos materiales
para evitar una sustitución silenciosa.

Ejecutar `node --test tests/shelter-materials.test.js` y `npm test` desde
`cineforge/`. Estas pruebas cubren los IDs, datos empaquetados, montaje de los
shaders, aislamiento y cambios de tipo. La evaluación visual requiere pares
de imágenes reales del navegador.

## Pendientes de evolución y límites de activación

- **Refracción física y espesor:** interfaces dobles, IOR y absorción con longitud de recorrido; comprobar P/R en láminas y sólidos cerrados frente a un control físico. La transmisión difusa actual no los representa.
- **SSS volumétrico:** transporte en volumen con escala y color de dispersión; medir energía/estabilidad y comparación P/R. El camino delgado no se presenta como SSS.
- **Coordenadas locales animadas:** estabilizar pigmento, relieve y covectores bajo traslación, rotación, escala y deformación, con identidad de shader y caché correcta. Mientras tanto, solo uso automático de autoría con mallas y TRS fijos en todo el plano.
- **Móvil:** medir arranque, memoria, temperatura y continuidad de P/R en GPU física móvil; no asumir que llvmpipe/SwiftShader representan Android ni que la ruta queda validada en móvil.

La ruta viva rechaza combinaciones con agua, alpha, transporte especial, luces extendidas, gaussianas experimentales y capas físicas opcionales en vez de calcular un shader incorrecto. Un material Shelter debe ser dieléctrico, no emisivo y estar anclado al mundo. Consulta la guía de autoría del catálogo: elegir un perfil existente para una nueva petición fuera del dominio no equivale a sustituir automáticamente un material ya solicitado o authored. La carta visual conserva las mismas mallas y transformaciones en las cuatro tomas, por eso es una probeta válida; no demuestra movimiento de objetos.
