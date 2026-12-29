# ModelKit · biseles convexos, extrusión y rejillas

API local del motor: `bevelMesh(mesh,{radius,segments:1})`, `bevelMeshAudit`, `extrudeProfile(contour,depth,opts)`, `grillePanel(opts)` y `grillePanelAudit(opts)`. `radius` significa retiro plano desde la arista, no radio circular. Solo admite un segmento y geometría convexa cerrada, consistente, de vértices triédricos; rechaza concavidad, selección parcial, valencias no triédricas y topologías no manifold o degeneradas. Radio cero preserva la malla de control; no altera otros generadores, shaders o escenas.

```js
import {box,bevelMesh,extrudeProfile,grillePanelAudit} from './src/engine.js';
const chamfered=bevelMesh(box(.60,.30,.12),{radius:.01,segments:1});
const prism=extrudeProfile([[-.29,-.15],[.16,-.15],[.30,-.025],[.18,.15],[-.23,.15],[-.30,.04]],.12,{radius:.01});
const {panel,stats}=grillePanelAudit({width:.60,height:.32,depth:.03,slats:5,frameWidth:.032,slatWidth:.018,jointGap:.0015,radius:.0015,orientation:'horizontal'});
```

La rejilla devuelve piezas y ranuras físicas separadas; no es una placa imitando huecos. La opción vertical es el valor por defecto; horizontal conserva las dimensiones exteriores elegidas. Las estadísticas incluyen `parts`, `uniqueMeshBuilds`, `reusedMeshBuilds`, `triangles` y `expandedMeshBytes`. No hay alias de memoria entre las piezas. La reutilización dentro de cada llamada ahorra construcción CPU, no garantiza acelerar el render GPU. La geometría no garantiza continuidad numérica de rayos exactamente tangentes a aristas.

`npm run test:modelkit` compara geometría, ensamblajes y empaquetado con un control procedural de prueba y comprueba el arranque bajo demanda. Ejecuta `npm run serve`, abre `/modelkit.html` y elige las opciones de la rejilla antes de pulsar **Abrir vista 3D**. No se importa el motor ni se construye la geometría hasta esa acción. Luego puedes explorar con órbita, pan, zoom y malla. La preparación de shaders es asíncrona cuando el controlador lo permite; no garantiza que el controlador no bloquee durante la compilación. La variante local conserva los visores públicos y utiliza el núcleo de render 0.5.82 y no certifica el resto de funciones posteriores, calidad estética, rendimiento real en hardware o escenas privadas.

### Extrusión recta de contorno simple cóncavo (opt-in)

`extrudeSimpleProfile(contour,depth,opts?)` crea un prisma recto, sin bisel, de un único contorno XY simple CCW (3–64 vértices), con tapas trianguladas, caras laterales y normales planas. No sustituye a `extrudeProfile`, que sigue siendo el operador convexo separado. No permite agujeros, booleanas, autointersecciones, autocontactos, esquinas colineales consecutivas, curvas ni bisel cóncavo; rechaza datos no representables o mal condicionados en lugar de aproximarlos. Solo admite las opciones neutras `{radius:0,width:0,segments:1,angleThreshold:0}` (opcionalmente omitidas).

```js
import {extrudeSimpleProfile} from './src/engine.js';
const profile=extrudeSimpleProfile([[0,0],[1,0],[1,.4],[.4,.4],[.4,1],[0,1]],.15);
```

El contorno está expresado en las unidades de escena, con tapas a `z=±depth/2`. La extensión máxima XY debe estar entre `1e-4` y `1e4`, los valores absolutos de coordenada no exceder `1e6`, `depth` ser positivo ≤ `1e4` y la razón profundidad/extensión estar entre `1e-6` y `1e6`. Hay guardas adicionales de cuantización `Float32`, separación de aristas y área de las tapas. Los signos de orientación usan un filtro conservador y determinantes enteros exactos cuando no puede certificarse el signo; la cobertura de las tapas usa una comprobación exacta.

La probeta genérica editable [`examples/modelkit-simple-profile.js`](../examples/modelkit-simple-profile.js) exporta dos films, no estudios cinematográficos registrados. Tras `npm run serve`, abre en la URL real devuelta:

- L: `index.html?module=modelkit-simple-profile.js&film=modelkit-simple-profile-l&t=1`; o `gpu.html?module=modelkit-simple-profile.js&film=modelkit-simple-profile-l&t=1`.
- U: `index.html?module=modelkit-simple-profile.js&film=modelkit-simple-profile-u&t=1`; o `gpu.html?module=modelkit-simple-profile.js&film=modelkit-simple-profile-u&t=1`.

Abre la vista 3D y el render R normal respectivamente. No uses el perfil de shader reducido de ModelKit para estos films. `npm run test:modelkit` incluye pruebas de topología soldada, volumen, cobertura geométrica, BVH CPU, datos empaquetados deterministas, rutas y rechazos del operador. Las pruebas CPU/empaquetado no certifican calidad visual, GPU física ni rendimiento móvil.

### Prueba opcional de shader reducido (solo ModelKit)

Abre `modelkit.html?shaderProfile=modelkit-generic-opaque-v1` y pulsa **Abrir vista 3D**. El modo se etiqueta como experimental y no se activa al abrir otras escenas ni en la URL normal. Conserva la misma geometría, lámparas, cámara, muestreo de sombras y resolución del visor; solo elimina dos bloques GLSL de materiales/agua inalcanzables para el subconjunto de material opaco genérico. El fragmento pasa de 80.335 a 38.849 bytes; la prueba nativa de software EGL/GLES del fotograma estándar de ModelKit (128×72, sombra 512, PCF2) produjo los 9.216 píxeles RGB exactos respecto al shader normal y su repetición. Es una prueba limitada, sin certificación visual de todas las vistas ni del rendimiento en un navegador/GPU real.

Si el perfil no admite el fotograma o no se puede preparar/renderizar, muestra un error etiquetado sin sustituir el resultado por el shader completo, malla 2D o una captura anterior. Las consultas duplicadas/desconocidas también se rechazan. Quita el parámetro de la URL para volver al raster completo normal. No uses este perfil para materiales especiales, agua, exteriores atmosféricos, luces ampliadas, sombras volumétricas ni otras escenas.
