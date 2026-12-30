# Verificación de cancelación en frío + reintento inmediato · TRANSFER (`03013cd`)

- **Rama:** `feat/cineforge-stable-core-2`
- **Commit verificado:** `03013cd0d92b212414055925c6add32f62644adf` (`Viewer: serialize abandoned native startup compilation before retry`)
- **Fecha (UTC):** `2026-12-30`
- **Entorno:** Windows · Chrome 159 · NVIDIA GeForce RTX 4070 Laptop GPU (contexto de navegador aislado en frío; no se modificó ni borró la caché personal del navegador; no se repitió `npm run bench:gpu`)
- **Servidor local:** `npm run serve` (`http://127.0.0.1:8000/`)
- **Veredicto:** **PASS** — La pérdida de contexto (`CONTEXT_LOST_WEBGL`) observada en `42a855b` queda resuelta.

## 1. Secuencia medida y tiempos exactos (`TRANSFER`)

| Fase | Tiempo medido | Estado en UI / Detalle |
|---|---:|---|
| **Carga de shell (sin WebGL)** | `659,4 ms` | Shell interactiva lista (`Cargar vista 3D`) |
| **Cancelación en frío (durante `1/3` GLSL)** | A los `1.513,7 ms` | `VISTA 3D · PREPARANDO` · `Compilando shaders WebGL2: 1/3` |
| **Respuesta a la cancelación** | `62,3 ms` | `VISTA 3D · SIN CARGAR` (`mode: "pending"`, `ready: false`, `err: ""`, `fail: null`) · *"La compilación anterior puede seguir activa en el controlador. Si reintentas, esperaremos a que termine antes de crear otra vista."* |
| **Reintento inmediato · espera de drenaje** | `0,0 s → ~107,7 s` | `VISTA 3D · PREPARANDO` · *"Esperando que termine la compilación gráfica anterior. Puedes cancelar esta espera."* |
| **Reintento inmediato · nueva vista WebGL2** | `107,7 s → 108,7 s` (`~1,0 s`) | `Compilando shaders WebGL2: 2/3` → `WEBGL 2 · RASTER EN DIRECTO` · *"Shaders WebGL2 preparados."* |
| **Total reintento hasta `live`** | **`108.728,2 ms` (`108,73 s`)** | `ready: true`, `mode: "live"`, `quality: "cine"`, `error: ""`, `liveFailure: null` |

## 2. Estado final y diagnóstico de consola/render

- **Errores WebGL / consola durante el reintento:** `0` (`retryLogs: []`). Sin `CONTEXT_LOST_WEBGL`, sin `GL_INVALID_VALUE` ni fallos de compilación (únicamente el `404` benigno inicial de `favicon.ico` al abrir la shell).
- **Canvas y estadísticas en directo:**
  - Resolución de canvas: `1122×630` (`RASTER · ALTA`)
  - `drawCalls: 58` · `triangles: 12948` · `visibleObjects: 33/33` · `shadowMap: 2048` · `uploadedMeshes: 3` (`23.160 B`)
- **Inspección visual:** render limpio de `TRANSFER` (péndulo de Newton con bola azul elevada, esferas metálicas y dorada, sombras y leyenda `CÓMO SE HIZO`), sin artefactos ni frames negros.

## 3. Conclusión

El mecanismo de serialización de compilaciones nativas abandonadas introducido en `03013cd` evita el solapamiento de compilaciones FXC/D3D11 en el proceso GPU de Chromium: retiene explícitamente el inicio del nuevo contexto mientras drena la compilación previa con feedback claro al usuario y, al concluir el drenaje, levanta la nueva vista WebGL2 de `TRANSFER` en ~`1,0 s` sin pérdida de contexto ni errores.

## 4. Alcance no probado en esta comprobación

- Solo se verificó **cancelar `TRANSFER` durante una compilación en frío (`1/3`) y reintentar inmediatamente** en la misma pestaña.
- No se repitió la matriz `npm run bench:gpu`, ni render WebGPU, ni otras escenas fuera de `TRANSFER`.
- No se alteró ni limpió la caché personal del navegador.
