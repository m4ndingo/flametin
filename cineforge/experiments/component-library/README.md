# Biblioteca de componentes procedurales — registro fuente, v1

No se publica todavía ni incrementa el contador de estudios. Esta primera capa
hace utilizable lo que ya se ha modelado o probado en el laboratorio de CineForge,
sin duplicar generadores, geometría, imágenes ni shaders. `registry.json` es un
manifiesto pequeño, JSON puro apto para la futura UI. `index.mjs` expone un API
local de composición y comparación. Cada entrada enlaza fuentes, tests, pruebas
visuales ya existentes (rutas canónicas de **fuente**, con SHA-256; no asumir que
se sirven como media pública), parámetros y límites. No se asigna ninguna nota
visual nueva; `qualityApproval` es `null`. Los rangos son de autoría y seguridad,
no cubiertos exhaustivamente por pruebas estéticas.

## Estado de 12 componentes

- **Producción:** fruto botánico (FRUCTUS), vasija/taza/platillo huecos, lino de
  pliegues orgánicos y esmalte (CERÁMICA), microfaceta mineral (LITHOS), grano
  sedimentario (LUMEN), metal cepillado GGX (HOROLOGIUM). "Producción" significa
  que se usa en alguna escena activa de la versión 0.5.35, comprobado observando
  objetos y material de los descriptores reales, no que sea un componente
  certificado para cualquier plano o una escena aprobada 7/10.
- **Experimental:** sólido geológico cerrado fracturado y montículo de nieve.
  Existe render nativo del espécimen con material normal y neutro; CRYOS oficial
  no se ha sustituido por el POC.
- **Pendiente:** arco natural de arenisca, con detalle geométrico local probado
  (se conserva la versión de fractura rechazada como variante explícita). ARCUS
  aún no publicado en el snapshot. La forma macro sigue fija. No debe convertirse
  en falsa promesa de reconstrucción geométrica arbitraria.

## Consumir componentes

```js
import {
  listComponents, getComponent, createGeometryComponent,
  createMaterialComponent, geometrySpecimenPair, materialFramePair,
} from './experiments/component-library/index.mjs';

// Mostrar propiedades en la UI sin cargar los proyectos complejos.
const candidates = listComponents({kind:'geometry',status:'production'});
const contract = getComponent('ceramic-vase'); // incluye cada schema/default

// Construir el elemento con medidas y semilla reales; devuelve SceneObject[].
const vase = createGeometryComponent('ceramic-vase',{
  id:'market-vase',height:.31,radius:.11,profile:'full-belly',seed:123,
});
// Material por pieza, no geometría nueva. Opcional: conservar los materiales
// asignados por el generador para interior/foot y revestir sólo el body.
const body = vase.objects.find(o=>o.part==='body');
const glaze = createMaterialComponent('tactile-glaze',{
  color:[.38,.39,.2],roughness:.24,grain:.68,
},body.mesh);
const glazedBody = {...body,material:glaze.material,mesh:glaze.mesh};
// En material cepillado, la malla devuelta conserva las posiciones/índices
// y añade el canal surfacePhase requerido por los dos renderizadores.
const brushed=createMaterialComponent('brushed-metal',{
  mode:'parallel',axis:[1,0,0],pitch:.075,grain:.40,
},actualMetalMesh);
```

La UI puede interpretar `type`, `default`, `min`, `max`, `values`, `multipleOf` y
`descriptionEs` para controles numéricos, color/vector, enum, booleano, etc. La
API rechaza claves desconocidas, tipos fuera de contrato, IDs que parezcan rutas,
parámetros incompatibles de vasija/platillo y eje de cepillado nulo. No importa
módulos indicados por el usuario, no ejecuta texto de terceros y no modifica las
escenas y materiales de origen. Se conserva `supportAt` para el fruto botánico,
una estimación de secciones disponible para colocación, no una física certificada.

## Probar aislado antes de ensamblar

```js
const {films,metadata} = geometrySpecimenPair('fractured-solid',
  {seed:2,roughness:.03},{seed:2,roughness:.16});
// films[0/1].frame(t) son descriptores reales de motor, con la misma
// normalización, material gris, luz y cámara; segunda vista t>=1.
const view = films[0].frame(0);
const facts = metadata(); // geometría SHA, triángulos, partes, cámara, bounds

// Variación de material en una malla real ya seleccionada, sin regenerarla:
const ab = materialFramePair('brushed-metal', actualFrame, {
  objectId:'steel-part-05',candidateParameters:{grain:.4},
});
// ab.control y ab.candidate tienen mismas transformaciones, cámara, luz,
// exposición y objetos no elegidos. Si se comparan dos ajustes del mismo
// componente, pasar también controlParameters. El control original debe
// conservar sus propios atributos del shader, incluida fase si corresponde.
```

La comparación neutra usa `examples/neutral-element-study.js`, que ya se ha
usado para pruebas visuales de CineForge. Se puede montar estos descriptores en
un módulo de diagnóstico en `examples/` al publicar y renderizar con el flujo
actual de preview/physical/AOV. El módulo presente no añade ningún paso a la
aplicación ni renderiza por sí solo: prepara datos de motor. Las pruebas guardadas
son las existentes de cada componente, no nuevas capturas generadas por el test
JS. En materialFramePair no se puede normalizar/cambiar el tamaño arbitrariamente
si se pretende comparar una frecuencia en unidades de mundo; se usa el mismo
frame real. Un aislamiento A/B geométrico acredita el detalle visible y/o el
cambio de huella; no prueba ausencia de intersecciones salvo comprobación aparte.

### Pruebas y próximos pasos

Ejecutar `node --test experiments/component-library/registry.test.mjs` desde la
raíz. Pruebas: integridad de archivos de evidencia, estado y metadatos; contratos
válidos/invalidaciones; construcción y empaquetado WebGPU real de los ocho
componentes geométricos; ABI de cuatro materiales, fase de malla requerida y
conservación de sus arrays; cámara/normalización neutras A/B; comparación de
material sin modificar el resto del frame. Empaquetar WebGPU en CPU no es medir
una GPU real ni sustituye un render físico visual. El catálogo no cambia y
`public/`/`dist/` no se tocan. Para que la próxima fase sea visible al usuario:

1. Congelar el espécimen, variante A y referencia F independiente, definir la
   hipótesis de una familia. Añadir a la ficha fuente los resultados por objeto
   y en planos a escala real. No evaluar sólo un cambio de textura en la escena
   completa; probar neutral, plausibilidad óptica y contactos aparte.
2. Renderizar P/R de la **misma** pose/resolución, con A/B de una familia, AOV
   medidos y regresiones de escenas anteriores. No simular P/R/F usando imágenes
   del generador ni declarar una captación real desde el móvil si sólo llvmpipe.
3. Registrar mejoras visuales y tiempos reales, exposición, escala, semilla,
   opciones, hashes de prueba y limitaciones. Preservar evidencia en el archivo
   privado; sólo promocionar un componente si mejora sin regresión, y probar el
   ensamblaje completo aparte. La primera revisión sugerida es estratos/pigmento
   de arenisca sobre ARCUS (actual score material 4/10, según revisión existente
   de esa escena, no una nota del componente).
4. Después publicar una vista Biblioteca dentro de CineForge con filtros por
   familia, generador y evidencia A/B; reutilizar el registro JSON y manejar
   estados fuente, candidato, producción y pendiente sin confundirlos con las
   aprobaciones de escenas. No cambiar el catálogo de 100 ni crear otro sitio.

### Primer ensayo material nuevo (no promovido)

`sedimentary-stone/` contiene un POC opt-in de arenisca estratificada,
3 variantes reproducibles y comparativas físicas/preview reales. La V3
elimina el patrón cuadriculado evidente en el cupón neutral y añade estratos;
en ARCUS el cambio visible es leve y el material aún necesita trabajo. No
se registra como componente activo ni se cambia el motor publicado; véase
`sedimentary-stone/experiment.json` y `README.md` para evidencia, límites y
pruebas. El motor y la escena anteriores se verificaron byte a byte.

### Integración 0.5.36

La versión candidata registra ARCUS con la luz elegida y el arco como décimo
componente empleado (no aprobado); dos experimentales, 12 bancos interactivos.
48 registros de evidencia, todos mapeados a rutas exactas/compacción verificada.
La UI se fijó al grafo inmutable de release v0.5.36-84cad1e3374b. El ensayo
`arcus-light-study/` conserva comparaciones por familias y evaluación
independiente 33→34, seleccionada solo tras revisión y replay exacto del alias.

## Cinco materiales Shelter, opcionales

El registro incorpora `mineral-translucent`, `aged-ceramic`,
`porous-limestone`, `crystal-membrane` y `moss-cushion` como **experimentales**:
sin uso publicado ni aprobación visual. Son campos del motor, no modelos ni
texturas externas. Consulta [contrato y límites](../../docs/shelter-materials.md)
y [banco P/R](../../docs/shelter-pr.md).

Para una nueva autoría, la skill llama al selector con hechos comprobados del
plano; no aplica el nuevo shader a objetos animados ni a rutas no verificadas:

```js
import {recommendShelterMaterial,createMaterialComponent} from './experiments/component-library/index.mjs';
const choice = recommendShelterMaterial('aged-ceramic',{
  fixedGeometry:true, ordinaryDry:true, device:'desktop',
});
// Solo esta recomendación permite usar la nueva familia:
if(choice.shelter){
  const aged = createMaterialComponent(choice.kind,{grain:.8},actualCeramicMesh);
  // Incorporar material y malla al objeto fijo del nuevo proyecto.
}
```

Para mineral y membrana, exige además `openInterface:true` solo si la lámina
real tiene una interfaz abierta; el sólido cerrado necesita otro tipo de
material. `choice.kind` en una negativa es el perfil existente recomendado,
no un reemplazo automático ni una promesa de paridad física. Mantén intactos
los proyectos anteriores. El móvil, el anclaje local de objetos móviles, la
refracción y el SSS físico siguen pendientes.
