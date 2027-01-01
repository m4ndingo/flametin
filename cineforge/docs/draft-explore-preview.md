# Vista previa de exploración (opcional)

Añade `&view=free&quality=draft` al enlace del **visor 3D** de un proyecto, por ejemplo:

```text
index.html?film=kinema&t=2.345&w=1920&h=1080&view=free&quality=draft
```

La página muestra primero sus controles, sin calcular geometría automáticamente. Pulsa **Cargar vista 3D**. Este modo limita los píxeles de la vista raster interactiva al área visible (hasta 960 píxeles de lado largo y 518.400 píxeles en total). La resolución y el cursor del enlace a Mi GPU no cambian. Puedes seleccionar **Alta** o fijar explícitamente una resolución para salir del límite. La calidad y los controles siguen dependiendo de la GPU y del navegador; reducir píxeles no garantiza tiempos de compilación de shaders o FPS concretos.

El modo no modifica las rutas normales, de exportación (`ui=0`), reproducción automática, física ni handoffs especiales. Se mantiene la carga diferida de los proyectos del paquete público. Si falta WebGL2, el visor muestra el motivo sin simular una vista interactiva; nunca descarga las capturas históricas omitidas del paquete. Una imagen aportada localmente, cuando existe, sigue etiquetada como no verificada y no interactiva.

**Explorar escena 3D** en Mi GPU abre la misma selección registrada, cursor y resolución física con el modo de borrador adaptativo. No arranca WebGL hasta pulsar Cargar vista 3D. El botón Pan alterna órbita/desplazamiento, también funciona con Shift o arrastre medio/derecho; dos dedos acercan y desplazan. La cámara se desplaza en el visor sin mutar el plano original: al cambiar el tiempo sigue la cámara cinematográfica con el desplazamiento aplicado. Volver a Cámara restaura la pose original. Mi GPU continúa renderizando el plano original del proyecto al cursor elegido; no es un traslado de pose libre ni una ruta óptica nueva.

### Inicialización fría de Mi GPU

La vista raster de Mi GPU conserva una única inicialización fría de sus tres programas base durante ediciones sucesivas del mismo proyecto conocido. Las preparaciones de fotograma sí se cancelan y sólo se dibuja la última solicitud válida. Cambiar proyecto/modo, cancelar, suspender, perder contexto o cerrar la página descarta el trabajo obsoleto; un error real no reintenta automáticamente. No cambia shaders, dimensiones ni render WebGPU. Los controles reproducibles de Node/Worker con GL/KHR simulado verifican la secuencia de compilación y recursos, no la latencia o los FPS del navegador/GPU físico.
