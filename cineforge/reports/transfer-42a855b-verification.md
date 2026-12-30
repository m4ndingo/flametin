# Informe de verificación interactiva · TRANSFER (`42a855b`)

- **Rama:** `feat/cineforge-stable-core-2`
- **Commit verificado:** `42a855b8d4c676e1372f711dcc3441e26c2bc30a` (`0.5.82-core.2`)
- **Fecha (UTC):** `2026-12-30`
- **Entorno:** Windows · Chrome 159 · NVIDIA GeForce RTX 4070 Laptop GPU (contexto de navegador aislado; no se modificó ni borró la caché personal del navegador; no se repitió `bench:gpu`)
- **Servidor local:** `npm run serve` (`http://127.0.0.1:8000/`)

## 1. Resumen de resultados y tiempos en `TRANSFER`

| Prueba | Resultado | Tiempo medido | Observaciones |
|---|---|---|---|
| **Carga inicial (caché fría)** | OK (1.er intento) | Shell `1.005,7 ms` · Vista 3D `89,80 s` (`89.803,3 ms`) | A los `60 s` mostró `Compilación gráfica lenta (60–87 s; límite 240 s por grupo). Sigue activa; puedes cancelar.` y completó sin error (`1122×630`, `RASTER · ALTA`, 0 errores GL). |
| **Carga inicial (caché caliente de sesión)** | OK | `1.207,4 ms` | Carga directa tras existir caché de shaders, 0 errores. |
| **Cancelación (en frío, durante `1/3` GLSL)** | OK | `127,4 ms` | Volvió a `pending` (`VISTA 3D · SIN CARGAR`), `ready=false`, 0 errores. |
| **Primer reintento (inmediato tras cancelar en frío)** | Fallo (`CONTEXT_LOST_WEBGL`) | ~`12 s` | Avanzó a `2/3` en el canvas clonado y disparó `WebGL: CONTEXT_LOST_WEBGL: loseContext: context lost` -> `WebGL2: contexto perdido durante compilación GLSL` (probable solapamiento de la compilación FXC huérfana del primer contexto con la del segundo en el proceso GPU de Chromium). |
| **Cancelación + Primer reintento (caché caliente)** | OK (1.er reintento) | Cancelación `42,9 ms` · Reintento `446,3 ms` | Cancelación durante carga en Worker y primer reintento limpio en `live` con 0 errores y 0 `GL_INVALID_VALUE`. |
| **Rotación (orbitar)** | OK | `338,8 ms` (`cpuMs = 0,3 ms`) | `yaw = -1.040`, `pitch = -0.400`, badge `INSPECCIÓN` activo. |
| **Pan (`#camera-pan`)** | OK | `336,6 ms` (`cpuMs = 0,6 ms`) | `aria-pressed="true"`, `pan = [1.366, 0.615, 0.566]`, desplazamiento verificado visualmente. |
| **Zoom (rueda) + Reset (`#reset-camera`)** | OK | `156,5 ms` (`cpuMs = 1,5 ms`) | `zoom = 0.626`; reset restauró `{yaw: 0, pitch: 0, zoom: 1, pan: [0, 0, 0]}`. |
| **Render WebGPU (`gpu.html`, `854×480`, `16 spp`)** | OK | Total `15,83 s` (`15,79 s` reportados · shell `323,0 ms`) | `144/144` rayos concordantes (`stack-bvh`), 0 recargas, 0 errores. |

## 2. Desglose del render WebGPU (`TRANSFER`, `854×480`, `16 spp`)

- **Inicialización de dispositivo en frío:** `14,69 s`
  - Adaptador: `156 ms` · Dispositivo: `59 ms`
  - Info WGSL trazado / post: `64 ms` / `0 ms`
  - Pipelines trazado / post: `13,95 s` / `305 ms`
- **Preparación de fotograma:** `212 ms` (Escena Worker `81 ms`, cálculo CPU `1 ms`, BVH CPU `67 ms`)
- **Muestreo y salida:** `1.ª muestra GPU 257 ms` · `1.ª visible 15,33 s` · `GPU/filtro (16 spp) 607 ms` · `verificación 31 ms` · `presentación extra 77 ms` (`7` presentaciones)
- **Comprobación de geometría:** `GPU 144/144 impactos en rayos de prueba · CPU esperaba 144 impactos · Máscara CPU/GPU 144/144 concordantes · stack-bvh`

## 3. Conclusiones y punto abierto

1. **Corregido en `42a855b`:** la carga inicial en caché fría ya no aborta a los `60 s` (retiene la compilación mostrando progreso segundo a segundo hasta completar en `89,80 s`), desaparece el `GL_INVALID_VALUE` en reintento y el desglose de arranque WebGPU en frío (`487bcb3`) separa claramente inicialización (`14,69 s`) de trazado/filtro (`607 ms`).
2. **Incidencia abierta:** cancelar una carga inicial en frío durante `Compilando shaders WebGL2: 1/3` y pulsar inmediatamente el primer reintento en la misma pestaña produjo `CONTEXT_LOST_WEBGL` (~`12 s`) en el canvas clonado.

## 4. Alcance no probado

- No se repitió la matriz completa `npm run bench:gpu`.
- No se probó exportación de vídeo WebM ni escenas adicionales fuera de `TRANSFER` en este commit.
- No se alteró ni borró la caché personal del navegador.
