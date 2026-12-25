# Diagnóstico de ruido, defectos y rendimiento de muestreo

**Objetivo:** comprobar por qué un render tarda o presenta puntos/borrones aun al subir las muestras por píxel (SPP). Un contador de muestras alto no garantiza calidad y una gran diferencia entre WebGPU y Cycles no demuestra ruido por sí sola. El resultado depende también de geometría, normales, material, luz, filtros y aliasing.

## Prueba controlada y reproducible

1. Fijar película, tiempo exacto, transformaciones, cámara, semilla, resolución nativa, exposición, filtro, material y backend. Registrar versión del shader y cualquier diferencia deliberada (p.ej. nuevo muestreador o corrección de normal). No reescalar ni recortar para comparar métricas. Asegurar que ambas imágenes son del mismo cuadro real.
2. Obtener una referencia del mismo renderer a más SPP (por ejemplo 64 o 128 si el presupuesto lo permite), un cuadro con menos muestras (ejemplo 8), y un segundo cuadro a las mismas pocas muestras tras corregir la causa sospechada. Los valores son objetivos de experimento, no una recomendación universal. La referencia de alto SPP sigue siendo una aproximación y sus muestras pueden compartir un prefijo determinista con los cuadros pequeños, correlacionando el error.
3. Guardar PNG y sus JSON de render, tiempos de preparación/compilación/CPU/GPU/captura por separado, hardware y dimensiones. En la ruta nativa, usar un directorio diferente en cada prueba; el adaptador de software llvmpipe no demuestra rapidez en la GPU física del usuario.
4. Si el problema es de continuidad, además renderizar una pareja a misma pose y semillas independientes **cuando existan controles de semilla** (pista de variabilidad estocástica), una repetición con la misma semilla (repetibilidad), o fotogramas consecutivos con su tiempo real (revisión temporal visual, incluye movimiento legítimo).

Ejemplo para pruebas nativas compatibles:

```bash
python scripts/gpu_native_smoke.py --film alta --time 2.8 --width 320 --height 180 --samples 8 --output proof/noise-low
python scripts/gpu_native_smoke.py --film alta --time 2.8 --width 320 --height 180 --samples 64 --output proof/noise-reference
```

Después de un cambio específico, renderizar `proof/noise-after` con los mismos ajustes de la primera prueba. Si cambió el shader, la iluminación o el objeto, describirlo explícitamente; la discrepancia frente a la referencia anterior ya no mide solo convergencia.

## Medición independiente

```bash
python scripts/noise_review.py \
  --reference proof/noise-reference/frame.png --reference-report proof/noise-reference/report.json --reference-spp 64 \
  --baseline proof/noise-low/frame.png --baseline-report proof/noise-low/report.json --baseline-spp 8 \
  --candidate proof/noise-after/frame.png --candidate-report proof/noise-after/report.json --candidate-spp 8 \
  --film alta --time 2.8 --seed-note "Misma secuencia determinista de muestreo, prefijo compartido" \
  --match-note "Misma pose y cámara a 320x180; revisión: describir cambio concreto del shader" \
  --out proof/noise-review-01
```

El comando exige dimensiones idénticas. Si se adjuntan informes, verifica película, tiempo, dimensiones y SPP documentados. No puede verificar atributos que la metadata no registra: cámara, versión del shader y semilla requieren declaración del operador y comparación de artefactos.

Resultados: `comparison.png` (hoja de comparación, no sustituye PNG nativos), `noise-review.json` (hash/dimensiones, MAE, RMSE, sesgo firmado y p50/p90/p95/p99 del error absoluto en RGB y luminancia **display-coded [0,1]**, todos los píxeles y una máscara candidata de zonas estables). Los valores no son una medida HDR, una puntuación estética ni un índice de realismo.

La máscara estable limita el rango de luminancia local 3×3 en la referencia, excluye bordes y extremos saturados/oscuros; opcionalmente usar `--roi X Y W H` una o más veces en píxeles originales para evaluar zonas de piedra, cielo o superficie estable elegidas visualmente. El informe indica cuántos píxeles pertenecen a la máscara. Si ninguno cumple, no inventar resultado.

Un **firefly candidato** es aquí un píxel significativamente más luminoso que la referencia y que la mediana de sus vecinos, dentro de una zona estable. El criterio es reproducible, pero no identifica inequívocamente radiancia estocástica: un reflejo fino auténtico, bordes, aliasing o un cambio de material podrían contar. Abrir la imagen nativa y examinar las coordenadas `points_xy` de los casos destacados. Umbrales predeterminados 0,14 de exceso frente a referencia y 0,10 frente a mediana de vecinos, ajustables. No alterar umbrales entre revisión base/candidata para fabricar una mejora.

**Puntos persistentes incluso con muchas muestras.** Una referencia de alto SPP puede contener el mismo defecto, por lo que un MAE bajo y cero outliers *frente a esa referencia* no prueban una imagen limpia. El informe también aporta `flat_surrounding_local_peak_proxy`: compara la prominencia de cada píxel sobre su propia mediana vecina, utilizando una máscara de vecinos planos de referencia que excluye el centro; cuenta en la referencia, candidato y coincidencias. Su umbral 0,04 se puede fijar antes de medir. Es un indicador de puntos localmente brillantes, no de su causa. Puede detectar reflejos auténticos, pero permite localizar una textura de puntos persistente que no desaparece con SPP. Para confirmar, inspeccionar ambas imágenes y materiales en regiones equivalentes.

Para añadir una pareja temporal, usar `--temporal-a PNG --temporal-b PNG --temporal-mode fixed_pose_independent_seeds|fixed_pose_same_seed|adjacent_moving --temporal-note "..." `. No etiquetar diferencias entre cuadros de movimiento auténtico como ruido. Para MP4 usar también `sequence_review.py` y reproducir el archivo final; una secuencia puede mostrar arrastre a pesar de MAE bajo en una imagen fija.

## Distinguir síntomas

| Síntoma observado | Hipótesis a separar | Prueba decisiva |
|---|---|---|
| Puntos brillantes/ruido que cambian al aumentar SPP o entre semillas con pose fija | Varianza estocástica, muestras con contribuciones extremas, mala estrategia de muestreo | Misma pose y apariencia a distintas muestras/semillas; comprobar fireflies candidatos y regiones estables. |
| Bordes finos dentados o parpadeos subpíxel | Aliasing geométrico, cobertura insuficiente y detalle por encima de resolución | Misma pose/resoluciones o jitter distintos, inspección de contornos a tamaño nativo; no atribuirlo a materiales. |
| Picos, superficies atravesadas o bandas que persisten a SPP alto | Geometría, intersecciones, normales o BVH erróneos | Vista malla, inspección de silueta y test geométrico/cámara; mejorar malla/normales con invariantes preservadas. |
| Metal/plástico con aspecto plano, brillo inadecuado siempre en la misma superficie | BRDF, rugosidad, luz o semántica/material mal definidos | Control a igual pose con una sola propiedad de material/luz modificada y revisar reflejos de escena. |
| Borrón/arrastre al mover cámara incluso cuando la pose fija es buena | Acumulación de poses incompatibles, denoiser espacial fuerte, baja resolución o filtro temporal mal aplicado | Reproducir segmento, comparar cuadros consecutivos y reinicios de acumulación, contrastar PNG antes de codificar. |
| Bloques o bordes aplastados solo tras exportar | Compresión de vídeo o conversión de color | Comparar PNG de la escena con el cuadro del MP4/WebM decodificado a igual tiempo. |

Para declarar avance: cuantificar cambios de error y puntos candidatos en la misma máscara y configuración, **verificar visualmente** que no se ha borrado microdetalle, medir rendimiento real y conservar capturas. No dar por resuelto un defecto que persiste en la imagen nativa aunque la estadística haya mejorado.
