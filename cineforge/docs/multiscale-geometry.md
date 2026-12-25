# Geometría procedural a varias escalas

Esta API es un cambio de **representación geométrica** (no un preset de material). Las coordenadas, radios y desplazamientos son unidades de mundo; las frecuencias se expresan como ciclos relativos por unidad de mundo. No carga modelos, imágenes ni texturas externas. Los perfiles existentes y los shaders permanecen intactos.

## Construcción por jerarquía

1. Definir la macroforma y su silueta, incluyendo asimetrías y relaciones físicas (1–3 m en una gruta). Elegir explícitamente dónde crece o se erosiona la forma; no sumar ruido arbitrario en toda la superficie.
2. Definir estratos y relieves medios anisótropos: capas, biseles, labios, cavidades, crestas y fracturas de 10–50 cm. Los campos `macro`, `meso`, `micro` son independientes y se pueden desactivar por separado. Una frecuencia vectorial alarga las formas según el eje y el campo `warp` evita repeticiones regulares.
3. Crear rasgos localizados (`pit`, `ridge`, `chip`, `crevice`) con centro, eje, normal, radios y profundidad. Se pueden diseñar a mano o dispersar mediante semilla sobre una malla existente; no se asigna un color según triángulo. El detalle que no cabe en la malla se atenúa usando el tamaño local de sus aristas. El microdetalle subpíxel no debe modelarse como triangulación adicional indiscriminada.
4. Modelar regiones de varias profundidades (voladizos, agujeros, uniones y sustracciones) como una función escalar implícita, negativa dentro/positiva fuera. `implicitSurface` extrae una malla indexada por aristas compartidas mediante tetraedros, con límites explícitos y normales de gradiente corregidas si contradicen sus caras. El muestreo es una rejilla acotada; no es una simulación física ni un extractor adaptativo universal. En producción escoger resolución y límites según tamaño visible y presupuesto. No afirmar que una comprobación local de normales prueba ausencia de toda autointersección.
5. Colocar objetos en contacto con suelo/otras superficies; no dejar fragmentos suspendidos. Usar `fracturedChunk` para sólidos definidos por planos de fractura reales, desgaste y depresiones cóncavas, o `snowDrift` para una envolvente irregular cerrada de montículos y valles con apoyo plano.

## Ejemplo reutilizable

```js
import { sphere, createMultiscaleField, scatterSculptFeatures, sculptMesh, implicitSurface, fracturedChunk, snowDrift } from '../src/engine.js';

const base = sphere(1, 56, 36);
const field = createMultiscaleField({
  seed: 734,
  macro: { amplitude: .19, frequency: [.7,.45,.6] },
  meso: { amplitude: .085, frequency: [2,3.8,1.3] },
  micro: { amplitude: .012, frequency: [6,7,5] },
  strata: { amplitude: .065, frequency: 2, normal: [.16,1,.08], warp: .12 },
  features: scatterSculptFeatures(base, {count: 8, seed: 15, radiusRange: [.12,.26], depthRange: [.04,.08], kind: 'chip'}),
});
const sculpted = sculptMesh(base, field, { maxDisplacement: .32 });
// sculpted.mesh has the same triangle indices/count, actual displaced positions.
// sculpted.stats measures RMS/max displacement and orientation backtracking.

// A real hole, not a texture. Field negative inside, positive outside.
const excavated = implicitSurface(([x,y,z]) => {
  const body = Math.hypot(x, y, z) - .85;
  const hole = Math.hypot(x, y) - .24;
  return Math.max(body, -hole);
}, {min:[-1,-1,-1], max:[1,1,1], resolution: 40, maxTriangles: 50000});

const iceBlock = fracturedChunk({size:[.8,.46,.58], seed:31, detail:2, kind:'ice', fractures:12, roughness:.09});
const snow = snowDrift({size:[1.2,.26,.8], seed:95, detail:2, lobes:11});
// Ice/snow solids are centred in x/z and have a y=0 support plane.
```

## Verificación y límites

- Comparar también material neutro sin grano o texturas para distinguir la geometría de un patrón pintado. Profundidad, silueta, sombras, oclusión y paralaje son pruebas más útiles que el número de triángulos por sí solo.
- `proof/research/cryos/multiscale-demo` contiene un control neutro: esfera básica y misma topología desplazada (3.920 triángulos cada una), junto con un sólido implícito realmente excavado.
- `proof/research/cryos/geological-solids` contiene renders físicos del mismo conjunto de sólidos con materiales habituales y material neutro. El modelado es geométrico, incluso sin color ni textura.
- `sculptMesh` limita la amplitud y puede retroceder para conservar la orientación local de las caras; ello no acredita ausencia de toda autointersección ni garantiza una buena dirección artística. `implicitSurface` usa presupuestos de celdas y triángulos y comprueba la topología cerrada cuando se solicita.
- Las pruebas guardadas en el laboratorio son nativas CPU llvmpipe salvo indicación expresa. No constituyen una medición de GPU del usuario.
- CRYOS oficial conserva la revisión v4 elegida por el usuario. La variante multiescala es una propuesta por separado, no una escena nueva del recuento 100 ni una sustitución automática. Revisar resultados antes de promocionarla.

El archivo `solids-neutral-labeled.jpg` muestra, con el mismo material neutro sin texturas, la roca de generación anterior frente a los nuevos sólidos de fractura, erosión y nieve. La etiqueta es una hoja de prueba separada, no se introduce en el render final.
