# Director visual: de la referencia al cine procedural

La referencia visual define una **dirección artística**, no forma parte del mundo que se renderiza. Se conserva el programa, las mallas, fórmulas, materiales, cámara y tiempo; no se usa el cuadro de referencia para sustituirlos mediante una textura, un fondo, un vídeo ni difusión. La IA de visión puede orientar la revisión cuando esté disponible; el flujo también funciona con inspección humana y sin llamadas a modelos de pago.

## Flujo reutilizable

1. **Separar encargo y aspiración.** Extraer una lista de requisitos verificables (sujeto, objetos, color, acciones, relaciones espaciales, orden de eventos, duración) y una descripción independiente del acabado (contraste, luz, material, detalle, profundidad, composición). No copiar objetos nuevos de una referencia estilística si el encargo no los pide.
2. **Fijar un punto de comparación.** Elegir un instante con la característica clave y guardar semilla, duración/FPS, cámara, apertura/FOV, aspecto, resolución y backend. El cuadro candidato y todas las iteraciones deben proceder de la misma cámara y el mismo instante, salvo una revisión cinematográfica pedida explícitamente. Si la referencia es una imagen aspiracional reinterpretada, no atribuirle coordenadas, tiempo real o focal exacta: etiquetar el emparejamiento como aproximado.
3. **Capturar.** Usar la ruta real de render. El visor WebGL2 ofrece `window.cineforge.setTime(t)`; el backend de validación puede ejecutar los shaders nativos o, cuando se implemente y esté disponible, Blender/Cycles sobre mallas exactas exportadas por el motor. Registrar cuál se usó, resolución y hardware. No deducir rendimiento del móvil del render offline.
4. **Comparar imágenes sin falsearlas.** El comando siguiente produce una hoja lado a lado, sin filtros, recortes ni gradación, y un JSON listo para rellenar. Las fuentes permanecen intactas. Las métricas se calculan sobre sus píxeles originales; la hoja solo reduce imágenes para inspección.

```bash
python scripts/visual_review.py --reference proof/alta-ai-reference.png \
  --candidate proof/alta-fullhd.png --film alta --time 2.8 \
  --framing approximate --framing-note "Referencia aspiracional, motivo equivalente; no cámara calibrada" \
  --brief "Observatorio de cobre entre riscos desérticos; anillos, esfera y pedestal" \
  --style-target "Atardecer cálido, roca erosionada, metal desgastado, reflejos coherentes, profundidad atmosférica" \
  --iteration 1 --max-iterations 3 --time-budget-min 15 \
  --candidate-renderer "Mesa EGL/GLES, render procedural" --out proof/review-alta-01
```

Para otra iteración, añade `--baseline` con el cuadro candidato anterior; utiliza una carpeta nueva. El JSON contiene dimensiones, hash de fuente, estadísticas de luminancia lineal (p1/p5/p25/p50/p75/p95/p99, media y rango p95–p5), media RGB y fracciones próximas a negro/blanco. Las estadísticas pueden señalar diferencias de exposición o clipping, pero no identifican una montaña realista, una reflexión física ni una escena convincente. No optimizar el código para igualarlas indiscriminadamente.

5. **Inspección real.** Abrir la hoja y las imágenes a tamaño útil. Para cada criterio, rellenar `status` con `pass`, `partial`, `fail`, `unverified` o `not_applicable`; incorporar evidencia visual concreta (archivo y región/instante) y un cambio acotado si procede. Rellenar también `brief.required_checks` con los requerimientos del usuario y su estado por separado. Identificar al revisor y el método. Un informe sin inspección debe conservar el estado `unreviewed`.
6. **Priorizar.** Primero resolver estructura/silueta/ausencias, luego luz y material, después microdetalle. Medir de nuevo a igual tiempo y encuadre. Mantener el candidato anterior; no sustituir toda la escena si basta ajustar una malla o material. Si el backend no soporta el fenómeno, declarar la limitación o usar un backend físicamente basado autorizado, conservando el mundo matemático.
7. **Verificar movimiento y reloj.** Un buen cuadro no demuestra una buena película. Abrir la película o una captura de varios instantes, comprobar continuidad y orden de eventos, cámara al atravesar geometría, ausencia de intersecciones injustificadas/flicker y movimiento estable. Comparar cortes a ambos lados de sus límites. Registrar el clip reproducido, tiempos concretos, FPS, frames y duración decodificada reales; para MP4 usar ffprobe y decodificación completa, no duración declarada del código. No confundir claridad de sombras o deformación visual con contactos físicamente válidos.
8. **Detenerse explícitamente.** Acordar presupuesto de iteraciones y tiempo (por defecto 3 y 15 minutos para revisión; la duración del render puede requerir otro presupuesto). Anotar tiempo de render vs planificación/revisión. Detener cuando los requisitos están satisfechos y los criterios visuales prioritarios se han revisado, o cuando se agota el presupuesto; consignar `elapsed_minutes`, `changes_since_baseline`, `stop_reason`, resultado y diferencias restantes. Entregar el último resultado verificado y no declarar calidad fotorealista o AAA automáticamente.

## Backend físicamente basado opcional: Blender/Cycles

Si Blender, Node, Python y FFmpeg están disponibles, el puente `cycles_export_scene.js` permite transferir las mallas, matrices, parámetros materiales, luz, ambiente y cámara reales al backend offline; este no cambia el modelo original de la escena. El renderer Blender interpreta esos materiales y puede calcular iluminación y reflejos físicamente basados según su implementación. No presupongas paridad con WebGL2: algunas opciones difieren y sus tiempos se miden por separado.

Para un cuadro comparativo 1080p a 2,8 s del mismo ALTA (usa destinos nuevos):

```bash
node scripts/cycles_export_scene.js alta 2.8 1 24 > alta-cycle-scene.json
blender -b -t 8 -P scripts/cycles_render.py -- --input alta-cycle-scene.json --output cycles-review --width 1920 --height 1080 --samples 24
```

Inspecciona `cycles-review/alta.png` y pásalo a `visual_review.py` como candidato; etiqueta el renderer y dispositivo reales. No afirmes que la calidad o el tiempo son de móvil. Para película silenciosa y verificación de decodificación:

```bash
python scripts/cycles_export.py --film alta --output alta-cycles.mp4 --width 1280 --height 720 --samples 24
```

La ruta es opcional; usa la versión de los scripts realmente disponible en el checkout y revisa sus argumentos, ya que el backend evoluciona. No instales dependencias ni lances un render largo no solicitado únicamente para comparar una imagen.

## Puerta de calidad: película física en movimiento

La calidad de un solo cuadro de Cycles a muchos samples no se transfiere automáticamente a una secuencia calculada con resolución y samples inferiores. El clip inicial de ALTA (archivo histórico privado `proof/alta-cycles-motion.mp4`, no distribuido en esta edición local) se registró como 384×216, 12 FPS, 5 muestras por píxel y 1 s a partir del instante 2,8 s; es una prueba de movimiento, no una prueba de acabado cinematográfico. El informe de exportación confirma 12 fotogramas decodificados, no la ausencia de ruido o desenfoque. El usuario detectó puntos y emborronamiento al reproducir: por tanto, el siguiente control debe ser la secuencia misma, no otro cuadro aislado de alta calidad.

### Protocolo

1. **Fijar comparación**: mismos objetos, cámara, tiempos, iluminación, resolución objetivo y codificador; alterar únicamente samples/denoising para aislar sus efectos. Guardar originales PNG. No reescalar una prueba pequeña para anunciar 1080p nativo.
2. **Presupuesto por evidencia**: el mínimo técnico de exportación normal (según CLI actual, 640×360, 12 spp, 24 FPS) no garantiza calidad. Para un final sin requisitos de formato alternativos, aspirar a 1080p/24 FPS. Ensayar 32–64 spp y subir si las zonas de metal, vidrio, niebla o sombra conservan ruido. Verificar los resultados antes de gastar el tiempo del film entero. Medir el tiempo real de una secuencia de prueba exigente, estimar el coste total y, si excede el presupuesto acordado, entregar un resultado parcial claramente identificado en vez de bajar la calidad sin avisar.
3. **Denoising con detalle**: utilizar la opción implementada y documentada; actualmente el exportador puede ofrecer `--guided-denoise` (filtro espacial guiado), no necesariamente denoising temporal. La fuerza del filtro no sustituye muestras suficientes. Verificar que persisten estratos, textura de piedra, perfiles metálicos, tornillos y bordes, y que no bailan, se arrastran ni parpadean. Una imagen suavizada que pierde detalle no es una mejora automática.
4. **Prueba corta antes del largo**: generar suficientes fotogramas consecutivos a la resolución/FPS y muestras objetivo, no solo tres stills. Inspección a resolución nativa del render antes y después de codificar, reproducción de la sección más difícil y muestras de inicio, centro y final. Si aparece grano temporal o emborronamiento, no promover a final. Comparar un render estático repetido con distintas muestras/semillas a idéntica cámara/pose para aislar ruido estocástico del movimiento cuando sea necesario.
5. **Inspección de vídeo reproducible**: usar el script de abajo para extraer fotogramas PNG originales y adyacentes, asociar sus tiempos de presentación decodificados a los tiempos de escena (offset inicial de cada clip), contrastar la metadata y conservar los resultados. El JSON deja las observaciones humanas/visuales pendientes: no hay certificación automática de realismo.
6. **Validación final**: la versión final debe ser un MP4 completo, a resolución/FPS convenidos y con muestras/denoiser registrados, visualmente revisado. Verifica decodificación completa, duración, frames; revisa cortes y eventos. Si solo hay una prueba de 1 s, dilo explícitamente. Comprueba el archivo que recibirá el usuario, no únicamente la secuencia PNG previa.

### Herramienta: hoja de contacto de vídeo

```bash
python scripts/sequence_review.py   --baseline proof/alta-cycles-motion.mp4 --baseline-start 2.8 --baseline-samples 5   --candidate NUEVO_CLIP.mp4 --candidate-start 2.8 --candidate-samples 32   --candidate-denoise on --times 2.9,3.2,3.6 --out proof/review-motion-02
```

Sustituye los nombres, offsets, samples y tiempos por los de los archivos reales. Los tiempos se miden desde el comienzo de la **escena**, no desde el comienzo del MP4 parcial; el script elige la imagen decodificada más cercana y registra el error. El resultado contiene `sequence-sheet.png`, PNG a resolución original (incluidos vecinos consecutivos), metadata de ambos clips y `sequence-review.json`. La hoja reduce/ajusta tamaño para comparación, por lo que siempre hay que abrir también los PNG originales o reproducir en resolución real.

Las medias de cambio RGB entre imágenes adyacentes no compensan el movimiento: una rotación de cámara puede producir un valor alto aun en una secuencia limpia. Tampoco una media de diferencias luma entre píxeles distingue textura, grano, bordes y aliasing. Usa estas cifras como pista de dónde mirar, no como una puntuación de ruido o de fotorealismo. En el informe, documenta separadamente grano/speckle, conservación del detalle, flicker, arrastre, bloques de compresión, reloj y resolución. El resultado permanece `unreviewed` hasta que alguien lo inspecciona.

## Diagnóstico inicial · ALTA (observatorio)

Comparación inspectada directamente entre **proof/alta-ai-reference.png** (imagen aspiracional de 1672×941) y **proof/alta-fullhd.png** (render 1920×1080, punto de revisión 2,8 s indicado por el visor). Se trata de encuadres visualmente comparables, no de una reconstrucción de cámara calibrada.

| Criterio | Observación de referencia vs render | Prioridad |
|---|---|---|
| Geometría | Ambos preservan anillos concéntricos, esfera, pilares y pedestal en el desfiladero. La silueta de riscos del render es mucho más lisa, sin las terrazas y fracturas volumétricas claras de la referencia. | Alta: estratificación geométrica grande y erosión. |
| Microdetalle | En la referencia se aprecian capas de sedimento, grietas, bloques biselados y cantos gastados; el render presenta texturas suaves y mayor repetición. | Alta: combinar estratos multiescala con gradientes de material, biseles y juntas. |
| Materiales | El cobre de referencia tiene especulares estrechos, desgaste y variaciones oscuras; los materiales del render son relativamente uniformes. La esfera del render es lisa con un brillo puntual. | Alta: respuesta metálica, microdetalle y rugosidad diferenciada. |
| Luz y reflejos | La referencia tiene luz cálida direccional, reflejos reconocibles de paisaje en la esfera y oscurecimiento en uniones; el render muestra sombra direccional pero ambiente más plano y reflejo genérico. El halo luminoso de referencia no prueba emisión física. | Alta: luz y reflexión real de escena donde el backend lo permita; reforzar contactos, no solo saturación. |
| Atmósfera | La referencia diferencia distancia con calima y polvo iluminado; su cielo contiene estructura tonal. El render presenta una neblina más uniforme y cielo de prácticamente un gradiente. | Media: separar planos y enriquecer cielo/volumen según capacidades reales. |
| Composición | Motivo reconocible y centrado en ambos. El camino y pedestal de la referencia crean profundidad; el render se percibe algo más frontal y plano. | Mantener cámara del candidato para comparar; no ajustar a la fuerza el recorte de IA. |
| Movimiento | Dos imágenes fijas no permiten verificarlo. | Sin verificar: revisar secuencia, duración, cambios de perspectiva y continuidad. |

Conclusión de esta iteración: la escena procedural mantiene la composición básica y los elementos principales, pero la diferencia de realismo es sustancial. El mayor salto requiere geometría estratificada creíble, iluminación/materiales más ricos, reflejos coherentes y oclusión/localidad de detalle, no simplemente añadir bloom o modificar exposición.
