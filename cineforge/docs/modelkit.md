# ModelKit · biseles convexos y rejillas

API local del motor: `bevelMesh(mesh,{radius,segments:1})`, `bevelMeshAudit`, `extrudeProfile(contour,depth,opts)`, `grillePanel(opts)` y `grillePanelAudit(opts)`. `radius` significa retiro plano desde la arista, no radio circular. Solo admite un segmento y geometría convexa cerrada, consistente, de vértices triédricos; rechaza concavidad, selección parcial, valencias no triédricas y topologías no manifold o degeneradas. Radio cero preserva la malla de control; no altera otros generadores, shaders o escenas.

```js
import {box,bevelMesh,extrudeProfile,grillePanelAudit} from './src/engine.js';
const chamfered=bevelMesh(box(.60,.30,.12),{radius:.01,segments:1});
const prism=extrudeProfile([[-.29,-.15],[.16,-.15],[.30,-.025],[.18,.15],[-.23,.15],[-.30,.04]],.12,{radius:.01});
const {panel,stats}=grillePanelAudit({width:.60,height:.32,depth:.03,slats:5,frameWidth:.032,slatWidth:.018,jointGap:.0015,radius:.0015,orientation:'horizontal'});
```

La rejilla devuelve piezas y ranuras físicas separadas; no es una placa imitando huecos. La opción vertical es el valor por defecto; horizontal conserva las dimensiones exteriores elegidas. Las estadísticas incluyen `parts`, `uniqueMeshBuilds`, `reusedMeshBuilds`, `triangles` y `expandedMeshBytes`. No hay alias de memoria entre las piezas. La reutilización dentro de cada llamada ahorra construcción CPU, no garantiza acelerar el render GPU. La geometría no garantiza continuidad numérica de rayos exactamente tangentes a aristas.

`npm run test:modelkit` compara geometría, ensamblajes y empaquetado con un control procedural de prueba y comprueba el arranque bajo demanda. Ejecuta `npm run serve`, abre `/modelkit.html` y elige las opciones de la rejilla antes de pulsar **Abrir vista 3D**. No se importa el motor ni se construye la geometría hasta esa acción. Luego puedes explorar con órbita, pan, zoom y malla. La preparación de shaders es asíncrona cuando el controlador lo permite; no garantiza que el controlador no bloquee durante la compilación. La variante local conserva los visores públicos y utiliza el núcleo de render 0.5.82 y no certifica el resto de funciones posteriores, calidad estética, rendimiento real en hardware o escenas privadas.
