# CineGPU: comprobación del backend WebGPU experimental

Este documento describe cómo comprobar **la GPU del equipo que abre la web**, con el nuevo backend experimental. Esta ruta es distinta del visor WebGL2 y del render offline físico Blender/Cycles. La fuente sigue siendo la misma película procedural: mallas, instancias, materiales, cámara, luz, ambiente y reloj de escena. El trazador aproximado WebGPU no garantiza reproducir el mismo shader o todos los fenómenos de Cycles. No se debe evaluar la interfaz como prueba de equivalencia visual.

## Entrada y contrato actual

La entrada web es `gpu.html` (en el servidor local de CineForge, por ejemplo `http://localhost:8000/gpu.html`). Desde «Mi GPU», elegir la película, resolución interna y muestras. Pulsar «Iniciar» para el fotograma progresivo; «Medir 480p · 8 muestras» y «Renderizar y exportar» son controles explícitos de trabajos distintos. No iniciar los tres para comprobar una sola cosa.

El renderer `src/webgpu-renderer.js` exporta `WebGpuRenderer.create(canvas,{onStatus})`; debe usar un canvas distinto al contexto WebGL2. La secuencia de bajo nivel es `await renderer.setFrame(film.frame(t),{width,height})`, `await renderer.sample(count)` y `await renderer.capture()` para guardar PNG. `dispose()` abandona los recursos. No guardar un canvas que no tenga muestras completas. La exportación `src/gpu-export.js` usa `exportGpuClip({renderer,film,start,duration,fps,width,height,samples,onProgress,signal,forceFrames})`. El cliente debe liberar la GPU y evitar trabajos solapados.

`src/gpu-scene.js` empaqueta triángulos del mundo y construye un BVH (estructura que acelera búsqueda de intersecciones). `setFrame()` reconstruye el BVH para un fotograma aislado, lo que añade trabajo CPU aparte del render GPU. Desde 0.4.2, la ruta de exportación usa `prepareGpuAnimation` para clasificar geometría estática y dinámica y `setAnimationFrame` para conservar los buffers estáticos cuando es válido; si no, vuelve a `setFrame()` exacto. La geometría degenerada se omite y el exceso de límite de triángulos se rechaza; no se decima automáticamente. En una prueba CPU de una sola pose de ALTA, se obtuvieron 468.168 triángulos retenidos de 469.448, con 1.280 degenerados descartados. El trabajo de empaquetado/BVH fue ~1,1 s en esta máquina de desarrollo, un dato aislado **no** extrapolable a rendimiento de GPU. Los efectos y parámetros del camino WebGPU son un subconjunto propio: no conserva todos los detalles de las otras rutas (por ejemplo `castShadow` y los planos near/far no se transfieren de forma equivalente en esta implementación). Verifica visualmente los efectos en lugar de prometer paridad.

La preparación CPU opcional de fotogramas ordinarios exactos y los tickets de un solo uso se describen en [Packed-frame fingerprint](packed-frame-fingerprint.md). Es una API explícita para consumidores que verifican su propia caché; el renderer y la exportación normales no cambian.

## 1. Activar de forma consciente, sin inferir hardware

- Abrir la web en contexto seguro (HTTPS o localhost). Comprobar si `navigator.gpu` está disponible sin iniciar trabajo gráfico pesado.
- **No** solicitar un adaptador, crear el dispositivo, cargar los buffers de escena, trazar rayos, empezar benchmarks o lanzar exportaciones pesadas al cargar la página. Iniciar el render WebGPU solo cuando el usuario pulse el control explícito. Explicar que consume recursos y puede calentar el dispositivo; poder pausar/cancelar. No lanzar otro render al volver de una pestaña oculta.
- Tras el gesto, pedir `requestAdapter({powerPreference:'high-performance'})`, comprobar retorno y pedir dispositivo. La preferencia no obliga al navegador a elegir una GPU discreta: puede seleccionar integrada, software o cualquier adaptador disponible. El dato de nombre/identidad puede estar oculto por el navegador. Si solo aparece un nombre genérico, declararlo. No deducir CUDA, fabricante, VRAM ni potencia efectiva a partir de este valor.
- Mostrar el resultado de la comprobación en la página, guardando backend, características/limites relevantes, resolución interna, spp por fotograma y tiempos medidos. Capturar `device.lost`, errores de validación/agote de recursos y falta de soporte: parar y explicar el motivo. Una selección o pérdida no debe iniciar en silencio un render remoto, otro dispositivo o una llamada de pago.

**Nota de compatibilidad:** la existencia de `navigator.gpu` no acredita trabajo gráfico. Solo una imagen efectivamente renderizada, con la ruta WebGPU activa y sin error, acredita una primera ejecución. Una máquina virtual, el navegador de pruebas o un teléfono emulado no prueban comportamiento en el PC del usuario.

## 2. Integridad de escena y refinamiento progresivo

Usar la misma definición `film.frame(t)` que en los otros backends, no una colección de esferas decorativas que simule el original. Comparar un fotograma al mismo instante de escena, semilla, cámara, encuadre/aspecto, iluminación y resolución. Si alguna propiedad física no tiene equivalencia, anotarla, sin falsear el resultado con una imagen de referencia.

La acumulación progresiva de muestras solo es válida si corresponden al **mismo estado** de la escena. Reinicializar acumulación y respetar los estados al:

- mover la cámara, zoom o rotación;
- cambiar el tiempo o cruzar un corte;
- cambiar la película seleccionada, resolución, parámetros materiales o calidad visual;
- recrear los recursos o cambiar el dispositivo.

Al pausar en una pose, las muestras sucesivas pueden refinarla. Al reproducir continuamente, las muestras de una pose anterior no deben acumularse sobre otra sin una reconstrucción temporal correcta; evitar los fantasmas y el arrastre. Mostrar muestras completadas del cuadro actual y progreso real de exportación, no contar una muestra por píxel como un nuevo fotograma de película.

El diagnóstico mínimo es: activar; abrir un cuadro conocido; esperar varias muestras; comprobar que baja ruido sin pérdida de detalle; cambiar tiempo o cámara; verificar reinicio de la acumulación en el nuevo encuadre. Después comparar con la imagen WebGL/Cycles a igual tiempo y comprobar objetos, reflejos, luz y límites de la aproximación. Si el usuario pausa/cancela, no deben quedar nuevos trabajos en cola.

## 3. Rendimiento que hay que medir

Medición de tiempo de GPU **de extremo a extremo desde el navegador**:

```js
// Dentro de la tarea de render autorizada, no ejecutar al cargar.
await device.queue.onSubmittedWorkDone();
const t0 = performance.now();
// Crear o registrar comandos para una pose de escena y N muestras,
// luego enviar el command buffer al dispositivo.
device.queue.submit([commandBuffer]);
await device.queue.onSubmittedWorkDone();
const ms = performance.now() - t0;
```

Esta medición wall-clock engloba envío, cola y finalización de la GPU: **no es una medición exclusiva del tiempo de ejecución de los shaders**. Si la implementación ofrece consultas de timestamps GPU y el dispositivo las admite, etiquetar su resultado por separado; no exigir esa característica para funcionar ni concluir que tiempo de envío JavaScript equivale a rendimiento GPU.

Para comparar configuraciones:

1. Registrar el tiempo de compilación/preparación del BVH/recursos por separado. Tras activación, dejar completar el primer cuadro de calentamiento.
2. Repetir varias poses a **resolución interna idéntica**, mismo número de muestras y misma calidad; observar el tiempo extremo a extremo por cuadro (mediana/p95, número de pruebas), captura/lectura de imagen y codificación por separado. La resolución CSS de un canvas no es su resolución de render.
3. Medir la secuencia de reproducción con marcas de tiempo de presentación reales; los cuadros perdidos y la falta de convergencia deben comunicarse. Un contador de muestras por segundo, el FPS objetivo, o la frecuencia de refresco del monitor no mide FPS reales de una película renderizada.
4. Si el navegador oculta o limita el adaptador, si la pestaña cambia de visibilidad o el dispositivo reduce frecuencia térmica, informar de esas condiciones. No extrapolar un render 320×180 a 1080p ni el coste de un still a todo el film.

Si se quiere estimar una película entera, probar un plano ligero y uno costoso al ajuste final; medir el coste total y dar un rango, sin garantizar latencia. El modo experimental puede resultar más lento que WebGL2; no es una equivalencia de Cycles ni garantía de 60/120 FPS.

## 4. Exportación de una película, no grabación del reloj real

El tiempo de película se fija por índice: `t = start + i/fps` para `i = 0...N-1` y `N = duration*fps` entero. En cada cuadro reiniciar la acumulación para esa pose y esperar las muestras solicitadas antes de capturarlo. No grabar los saltos reales del temporizador o del monitor; una exportación de 10 s puede tardar varios minutos sin acortar la duración de la película.

El exportador actual elige VP9 o VP8 dentro de **WebM**, no MP4. Cuando haya codificador WebCodecs compatible, comprobar `VideoEncoder.isConfigSupported(...)` y que la aplicación dispone de muxer del contenedor elegido. Emitir marcas temporales crecientes en microsegundos (`round(i*1e6/fps)`), cuadro por cuadro, y esperar `flush()` antes de cerrar y ensamblar el contenedor. El muxer local WebM guarda el tiempo del contenedor con precisión de milisegundos; sus timestamps codificados parten de los microsegundos, pero la granularidad WebM implica un redondeo de hasta aproximadamente medio milisegundo. Verificar decodificación y duración en el reproductor. No prometer que sea MP4; una conversión posterior es una tarea separada. Conservar evidencia de número de cuadros producidos y, si se puede decodificar el archivo resultante, FPS/duración y resolución decodificados.

Si no hay WebCodecs o una configuración de codec compatible, o si se elige expresamente la salida de imágenes, exportar un ZIP **de PNG nativos en orden**, junto con manifiesto (nombre de película, comienzo, FPS, duración, dimensiones, spp, backend y archivos). No llamar MP4 a ese ZIP; sus imágenes son la secuencia original, que se podrá codificar posteriormente. Mostrar límite de memoria/espacio para trabajos extensos, permitir cancelar y no introducir ni interpolar imágenes para alcanzar un número esperado. Una secuencia incompleta se etiqueta parcial.

## 5. Informe reproducible

Rellenar tras usar el PC real del usuario:

| Prueba | Resultado / evidencia |
|--|--|
| URL y navegador, contexto seguro | Sin verificar |
| Activación voluntaria; resultado antes/después | Sin verificar |
| Adapter concedido y descripción visible | Sin verificar |
| GPU/device perdido o errores | Sin verificar |
| Fotograma WebGPU correcto, resolución interna, spp y tiempo de escena | Sin verificar |
| Acumulación de dos o más muestras; reset al cambiar cámara/tiempo | Sin verificar |
| Mediana/p95 de tiempo wall-clock GPU a resolución/calidad fijas | Sin verificar |
| Comparación visual con WebGL2/Cycles y diferencias explícitas | Sin verificar |
| Reproducción de secuencia (ruido, estabilidad y detalle) | Sin verificar |
| Exportación: N esperado, N escrito, resolución, FPS/duración, contenedor, decodificación | Sin verificar |

Guardar captura de pantalla (o fotograma real), código de la película, configuración y reporte. Para comparar calidad temporal entre MP4 ver `docs/visual-director.md` y `scripts/sequence_review.py`. Las estadísticas por píxel son diagnósticas, no certifican fotorealismo. Este documento es un protocolo; todos los campos deben permanecer sin verificar hasta su prueba efectiva.

## Primera prueba en el equipo del usuario (2026-12-24)

El usuario confirmó que funciona y mostró una captura del visor: ALTA, t=5,39 s, 1920×1080, 16/16 muestras; el navegador informó `nvidia / lovelace`, sin indicación de fallback. El fotograma era visible; tiempo medido 1,77 s, preparación/subida 729 ms (BVH CPU 671 ms), cálculo/presentación 1,04 s, inicialización 755 ms separada, 15,43 muestras/s. Se trata de un fotograma observado, no una prueba de vídeo completo ni una identificación exacta del modelo de tarjeta. Con el ajuste mostrado, el modelo lineal de 240 fotogramas × 1,77 s da aproximadamente 425 s antes de posibles costes de captura/codificación, variación por plano y temperatura. Se debe medir un clip real en ese equipo. El usuario informó escasa diferencia visual entre 16 y 256 muestras: aumentar muestras reduce ruido de muestreo, no mejora por sí solo detalle de malla, materiales o arte; comenzar pruebas de movimiento con 16 muestras es razonable en esta escena.

### Verificación 0.4.2

El catálogo local y las páginas principal/GPU comparten selección y parámetros de proyecto; el proyecto QA de prueba (no publicado) pasó ida y vuelta conservando t=3,25 s. Se guardó y reprodujo un WebM de prueba de 1,000 s y 640×360 en IndexedDB del navegador remoto, se recuperó al volver de otra página y se borró con el control local. No era un render de la GPU física del usuario. La prueba nativa de shaders mostró igualdad de píxeles con dos BVH; no sustituye la medición del render real en su tarjeta.
