# API de interacción procedural con el agua

Los tres módulos son reutilizables e independientes de cualquier escena o referencia. No cargan escenas ni calculan una simulación al importarse. La API pública está en `src/engine.js`; los tipos están disponibles tanto al importar directamente ese archivo como al usar `cineforge-procedural` como paquete local.

```js
import {
  bakeCoupledFloatingSphere, createSplashSystem,
  createSphereWaterContact, radialWaterBoundary, buildSphereContactWaterMesh,
} from './src/engine.js';

// Dominio, batimetría y coordenadas del objeto de TU escena, en metros.
const contains = (x,z) => Math.hypot(x / 2.3,z / 1.77) < 1;
const options = {
  radius:.34, ballX:0, ballZ:0, densityRatio:.45,
  basinRadiusX:2.3, basinRadiusZ:1.77,
  duration:10, domainContains:contains, depthAt:()=>.75,
};
const first = bakeCoupledFloatingSphere(options);
if (first.contact === null) throw new Error('La esfera no llega al agua');
const spray = createSplashSystem({
  impactTime:first.contact, impactSpeed:first.at(first.contact).vy,
  ballRadius:options.radius, centerX:options.ballX, centerZ:options.ballZ,
  densityRatio:options.densityRatio, surfaceAt:first.surfaceAt,
});
const water = bakeCoupledFloatingSphere({...options, landingEvents:spray.landingEvents});

// En frame(t): construir superficie y salpicadura con idéntico instante.
function fluidFrame(t) {
  const body = water.at(t);
  const contact = createSphereWaterContact({
    center:[options.ballX,body.y,options.ballZ],
    radius:options.radius,
    sample:(x,z)=>water.surfaceAt(t,x,z), time:t,
  });
  const surfaceMesh = buildSphereContactWaterMesh(contact,{
    outerRadius:radialWaterBoundary(contact.center,contains,3),
  });
  return {body, surfaceMesh, sprayObjects:spray.sample(t,water.surfaceAt,water.at).objects};
}
```

### Contrato y límites

- `bakeCoupledFloatingSphere(options)` calcula de forma síncrona a paso fijo `dt` (1/240 s por defecto), y guarda campos de altura a `fps`. Validación CFL y presupuesto. `at(t)` interpola el estado; `contact` e `impact` son segundos absolutos o `null`; `at(t).impact` es tiempo transcurrido tras el primer contacto. `surfaceAt(t,x,z)` es la Y absoluta, `sample(...).height` el desplazamiento respecto al nivel base. `sample()` también ofrece pendientes y velocidad vertical aproximada.
- `CoupledWaterLandingEvent` admite los eventos de `SplashSystem.landingEvents`: posición, tiempo, radio, volumen, altura y energía disponibles. La perturbación es conservativa (volumen neto cero), no añade masa de agua ficticia. `metrics` documenta estabilidad, conservación, energía de la onda, equilibrio y límites aplicados. No modificar los buffers de `frames` ni `grid`.
- `createSphereWaterContact` aplica un cálculo de contacto/menisco sobre la altura de agua que recibe. `buildSphereContactWaterMesh` genera la superficie con recorte de la esfera; el centro debe estar dentro de un dominio estrellado si se usa `radialWaterBoundary`. No depende de la cámara. La opción de agua clara admite `grain` para micro-normales: cero desactiva el microrelieve explícito. Para animarlo de forma coherente, genera `surfacePhase` en la malla (un escalar procedural por vértice, dependiente del tiempo cuando proceda); conserva el campo y el instante entre P y R.
- `createSplashSystem` genera lámina cerrada, gotas balísticas, espuma aproximada y eventos de aterrizaje. `sample()` evalúa estos elementos en función de la superficie y la posición actuales. No hay un solver de lámina turbulenta, cambio de fase o conservación del volumen aéreo acoplado.
- Son aproximaciones de superficie libre de poca profundidad (altura lineal, flujo amortiguado, capilaridad local y salpicadura analítica), no un CFD Navier–Stokes tridimensional. Comprueba visualmente la escala de la onda, contacto, penetración, espuma y gotas en todos los planos y estados; con `metrics` también comprueba conservación de volumen, estabilidad y equilibrio.

### Rendimiento y preparación

El catálogo carga módulos opcionales sólo al seleccionar un proyecto. Evita calcular grandes simulaciones al importar un catálogo común. Un bake de paso fijo puede bloquear la interfaz: mide el coste en el dispositivo y, si merece la pena, separa los datos de las funciones de consulta, ejecuta el cálculo en un Web Worker de módulo (que importe las funciones de dominio y batimetría, no intente transferirlas como closures) y transfiere los buffers de altura. Conserva el camino síncrono como fallback Node/CLI y pruebas.

Si generas eventos de salpicadura a partir de un primer bake, puedes calcular únicamente el prefijo necesario para obtener los nacimientos de gotas, seguido del bake completo con sus aterrizajes. Comprueba que cada consulta del primer pase queda dentro del prefijo y verifica que eventos y resultado completo coinciden con la versión de dos pases completos antes de adoptar la optimización. No reduzcas el paso ni la resolución en secreto para ahorrar tiempo.

El cupón `examples/water-interaction-coupon.js` permite comprobar un impacto y flotación en una poza geométrica neutra, con los mismos fotogramas para controles de óptica/contacto. No contiene archivos de referencia, texturas, recursos descargados ni datos de estudios. No demuestra una simulación CFD completa ni una nota visual aprobada.

### Verificación

`node --test tests/fluid-public-api.test.js` prueba ambos puntos de entrada y compone en una poza diferente todas las APIs y tipos de malla de la escena, sin importar una escena predefinida. La muestra TypeScript es `tests/fluid-public-api-types.ts`; desde una instalación con TypeScript disponible: `tsc --noEmit --strict --skipLibCheck --module nodenext --target ES2022 tests/fluid-public-api-types.ts`.

Desde el proyecto local, abre el cupón con `http://localhost:8000/index.html?module=water-interaction-coupon.js&film=water-interaction-coupon&t=1`. Cambia `index.html` por `gpu.html` para el render físico y usa el puerto real retornado por `scripts/serve_local.py`. Los submodos `water-interaction-no-meniscus`, `water-interaction-no-splash`, `water-interaction-no-foam`, `water-interaction-no-reflection`, `water-interaction-no-caustics`, `water-interaction-no-absorption`, `water-interaction-no-normals` mantienen cámara, pose, geometría base y simulación. Para añadirlos a tu catálogo local ejecuta `node scripts/register_project.mjs --module water-interaction-coupon.js --port PUERTO_REAL`. Los ejemplos se mantienen fuera del contador oficial de estudios.
