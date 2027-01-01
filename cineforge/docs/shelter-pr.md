# Banco visual de materiales · P y R

Este módulo depende de la [implementación y comparación de generadores](shelter-materials.md).
Desde `cineforge/`, con Node, Python 3 y Playwright para Node con Chromium instalado,
ejecutar `npm run test:shelters`. Para usar un Chromium existente se puede definir
`CHROMIUM_PATH`. Si faltan las dependencias de navegador, instalarlas localmente
con `npm install --no-save --package-lock=false playwright` y `npx playwright install chromium`.
No se requieren texturas ni acceso a red durante la captura.

- Por defecto se usa WebGL2 P y WebGPU R en navegador, en dos lienzos separados.
- `npm run test:shelters -- --software --native-r` habilita SwiftShader para
  la preview de Chromium y usa el verificador WGSL nativo de CineForge para R.
  Requiere `wgpu`, `numpy` y `Pillow` en Python. Elegir el ejecutable con
  `PYTHON` y, si procede, el backend nativo con `WGPU_BACKEND_TYPE`. Para
  repetir la medición Linux se usó `OpenGL` sobre Mesa llvmpipe. Consultar el
  adaptador registrado antes de interpretar el resultado.
- El programa inicia o reutiliza el servidor local y escribe en el directorio
  temporal que imprime al arrancar. Se guardan ocho PNG y `report.json`.
  La variable `SHELTER_SPP` admite 1 a 256 muestras. Mantener el valor
  predeterminado de 12 para repetir estos controles. Revisar a 32 o más para
  separar ruido residual y detalle antes de aprobar primeros planos.
- Para revisar en los visores habituales, ejecutar
  `node scripts/register_project.mjs --module shelter-materials.js --time 1`.
  El registro del borrador es local. No incluirlo en un commit.

## Qué se compara

Las piezas de izquierda a derecha son mineral, cerámica, caliza, membrana
y musgo. Se mantienen los mismos vértices, cámara, fondo, exposición y tonos.
La luz frontal es oblicua para revelar el relieve. La toma de cielo conserva
la dirección del contraluz y pone la intensidad solar a cero. La respuesta
del fondo puede variar con la dirección solar.

| Segundo | Par | Cambio controlado | Inspección |
| --- | --- | --- | --- |
| 0 | P0 / R0 | Materiales anteriores | Referencia local de CineForge, sin imágenes de Blender |
| 1 | P1 / R1 | Solo cambia el tipo de cada material | Registrar detalle, contraste y diferencias de color |
| 2 | P2 / R2 | Sol detrás de las piezas | Revisar bordes, continuidad de celdas y luz transmitida |
| 3 | P3 / R3 | Sol apagado | Las láminas deben perder luminosidad y conservar pigmento |

## Criterios de aceptación para esta carta

El programa falla si falta una captura, falla la verificación de geometría R
o no coinciden las 144 sondas de primer impacto. Sobre cada ventana central de
52 × 56 píxeles de la toma 1 calcula Y′ = 0,2126 R + 0,7152 G + 0,0722 B en
RGB de pantalla de 8 bits. Los umbrales son de regresión para esta cámara.

- Diferencia absoluta entre medias P/R ≤ 35 niveles por muestra.
- P95 − P5 ≥ 15 en P y R. Como máximo el 2 % con Y′ ≤ 3 o ≥ 252.
- En las dos láminas, incremento de media al encender el contraluz ≥ 25
  respecto a la toma 3, tanto en P como en R.

Revisar también a escala 1:1 y alternar 0/1 y 2/3 en el mismo backend.
Rechazar si se ven cuadrículas de ruido, contornos dentados dominantes,
brillos planos sin detalle o discontinuidad de la forma entre P y R.

| Material | Señal que debe conservarse | Motivo de rechazo |
| --- | --- | --- |
| Mineral | Bandas curvas y cambio de tono gradual | Blanco uniforme, emisión aparente sin sol o arcoíris abrupto |
| Cerámica | Reflejo de esmalte, mancha y picaduras localizadas | Aspecto metálico o desgaste homogéneo |
| Caliza | Depósito claro, estratos y cavidades mate | Poros cuadrados repetidos o altas luces recortadas |
| Membrana | Red celular continua sobre la curva y luz en los paños | Nervios que desaparecen a contraluz o cambian de sitio entre P y R |
| Musgo | Masas de distinta escala bajo frondas reales | Base plana o vegetación que parece flotar |

La prueba no mide realismo frente a una fotografía, estabilidad temporal,
velocidad de GPU física ni paridad óptica completa. Los tiempos incluyen la
preparación y pueden incluir compilación en frío. No son un benchmark.

## Resultado observado en el banco por software

Chromium 158 con SwiftShader en P y wgpu-native sobre OpenGL de Mesa llvmpipe
en R. Fotogramas de 640 × 360, 12 muestras R, 19 895 triángulos. La máscara
de primeros impactos coincidió en 144 de 144 sondas por toma. Las medias de
las ventanas centrales se redondean a una décima.

| Muestra | P frontal | R frontal | Diferencia absoluta | R contraluz | R sin sol |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mineral | 158,9 | 164,4 | 5,5 | 171,4 | 59,0 |
| Cerámica | 133,9 | 136,4 | 2,6 | 35,2 | 35,2 |
| Caliza | 211,1 | 213,0 | 1,9 | 60,8 | 60,8 |
| Membrana | 157,4 | 165,8 | 8,4 | 201,8 | 65,6 |
| Musgo | 120,7 | 120,8 | 0,1 | 23,9 | 23,0 |

La primera pasada mostró poros alineados con los ejes. La revisión gira el
campo fino y transforma su gradiente de vuelta al mundo. En la carta final
la luz atraviesa las dos láminas y se conservan las zonas oscuras de los
sólidos. En R se suavizan el color angular del mineral y los nervios más
delgados. Las frondas ocupan pocos píxeles y el borde del musgo merece una
toma macro antes de usarlo en un plano de detalle. La ruta WebGPU completa
del navegador quedó pendiente por el tiempo de compilación con SwiftShader.

## Ruta R WebGPU de dominio seco (selección explícita)

La ruta general necesita compilar el trazador universal antes de seleccionar el
material. En Chromium 158 con SwiftShader, la orden original
`npm run test:shelters -- --software` agotó el límite de 300 s en el primer
compilador de cómputo, después de P1 y **sin producir R1**. Dawn había validado
la sintaxis del trazador de 85 559 caracteres sin errores. Tampoco terminó en
300 s la compilación aislada del trazador Shelter completo (89 392 caracteres,
sin errores de sintaxis). No es un fallo medido de una GPU física.

Para probar por navegador la ruta separada:

```sh
npm run test:shelters -- --software --dry-domain-r
```

En una GPU física de escritorio, omitir `--software` para comprobar el adaptador
real. El programa sigue ejecutando los cuatro pares, 640×360 y las 12 muestras
por defecto, y aplica los mismos umbrales de color, contraste, recorte,
contraluz y verificación de geometría. No utiliza el render nativo ni reduce la
resolución, muestras o calidad. No combinar con `--native-r`.

El factory experimental `WebGpuRenderer.createDryDomain(canvas,{onStatus})`
aplaza las compilaciones hasta disponer del fotograma admitido. Se selecciona
el dominio desde la tabla de material **realmente empaquetada**, no a partir
del nombre de una escena. Se admiten subconjuntos no vacíos del dominio
stock `{0,10,12,26,29,35}`, o subconjuntos de `{0,12,51,52,53,54,55}`
con al menos uno de los cinco materiales Shelter. Cada shader de superconjunto
conserva todas las ramas posibles de sus subconjuntos y comparte su pipeline;
el recibo distingue los materiales realmente presentes. Un solo objeto
Shelter acompañado de material por defecto es un caso válido, sin depender de
la carta. No se admiten mezclas entre familias fuera de esos dominios. Eliminar
ramas inalcanzables conserva las expresiones de transporte, muestreo,
transmisión de láminas y posprocesado de la ruta original. La comparación
nativa llvmpipe 192×108/4 muestras en los cuatro tiempos fue bit a bit idéntica
en acumulación, guías y auxiliar.

La ruta no admite opacidades fraccionales, medios distintos del aire, agua,
inspecciones, volúmenes o rutas ópticas experimentales, ABI extendida,
reutilización de geometría por clave del llamante, Worker/animación ni
adaptadores detectados como compatibles/Android/Adreno. Si el dominio es
distinto, se rechaza: el llamante puede seleccionar conscientemente el
renderizador general en otro lienzo o esperar una ampliación verificada; no
hay degradación automática ni falsa salida. La opción no altera por defecto
el player, el render distribuido, los clips existentes ni sus identidades.
El caché de pipeline pertenece únicamente al dominio y código especializados.
El recibo del fotograma contiene hashes exactos de las fuentes y bytes
empaquetados, y permite identificar la generación vigente, no reutilizar
frames publicados. La ruta sigue siendo experimental hasta verificar hardware
real y su eventual integración en la experiencia general.
