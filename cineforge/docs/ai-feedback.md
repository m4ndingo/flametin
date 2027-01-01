# Informe local por invocación IA · v1

La skill exige un recibo por cada invocación **observable** (incluidos subagentes,
revisiones y solicitudes rechazadas). No intenta medir inferencias internas del
proveedor. El agente mantiene un ID único por ejecución y conserva los recibos
previos; un reintento es otro recibo. El modelo elegido/solicitado y el efectivo
son datos distintos: si el host no confirma éste, usar `null`. No consultar
sesiones restringidas, ni inventar esfuerzo, tokens, costes, tiempos o hardware.
Un render sin IA no recibe un modelo ficticio.

## Uso

Desde el directorio `cineforge/`, guardar un JSON según
[ai-feedback.schema.json](ai-feedback.schema.json), empleando el ejemplo de
`skills/procedural-cinema/SKILL.md` como **formato ilustrativo**, no como
informe ejecutado. Usar el ID del recibo como nombre y conservar un archivo
distinto por invocación. Usar una carpeta de informes independiente fuera de toda
la raíz Git (`git rev-parse --show-toplevel`) y del checkout servido.
Por ejemplo, para un clon `flametin/cineforge/`, el directorio
`../../flametin-local-receipts/feedback/` desde CineForge, si su ruta real
está fuera de ambos árboles. No crear un enlace simbólico ni un junction desde
el repositorio/checkout hacia esa carpeta. Si el entorno no permite guardarlo
fuera, informar de esa limitación y no trasladar información privada al árbol
servido. En `execution.notes` o el alcance probado anotar el
commit/branch efectivos y, cuando estén medidos, backend, dispositivo,
resolución, muestras y tiempos. Este contrato v1 no incorpora campos nuevos
para estos datos.

```bash
# Para el clon de ejemplo, tras comprobar que la ruta del recibo está fuera
# de toda la raíz Git y del checkout HTTP servido:
node scripts/validate_ai_feedback.mjs ../../flametin-local-receipts/feedback/mi-informe.json
node scripts/validate_ai_feedback.mjs ../../flametin-local-receipts/feedback/mi-informe.json --check-evidence
node --test tests/ai-feedback.test.js
```

El comando trabaja con un solo archivo de informe indicado explícitamente,
no escribe ni actualiza registros, no consulta servicios/modelos ni ejecuta los
comandos de evidencia. Comprueba la forma v1 con el validador semántico (sin dependencia de un motor de JSON Schema en tiempo de ejecución) y sus reglas
(identidad/procedencia, resultado, duración, evidencia, etc.). Rechaza JSON con
claves repetidas, incluso si una aparece escapada, y limita la entrada a
16 MiB de UTF-8 y 32 niveles. El código de salida es 0 si es válido o 1 si no lo
es. Los mensajes de error no reproducen los contenidos recibidos.
`--check-evidence` comprueba existencia y pertenencia al árbol del proyecto
actual de los archivos relativos; **no** lee su contenido ni ejecuta comandos.
Sin esta opción la validación es estructural/semántica. No buscar ni abrir
automáticamente otras rutas, ni asumir que los datos escritos son verdaderos.

## Qué registrar

- `scope.tested` / `scope.notTested`: alcance real, no promesas. Si no se evaluó
  el motor, decirlo; `limitations: []` no afirma que no existan límites.
- `execution`: selección explícita/heredada/no informada; modelo y fuente
  confirmados o nulos; esfuerzo solicitado/confirmado separado. Duración:
  inicio y fin UTC, diferencia coherente, o los tres nulos. Contadores y coste
  solo con telemetría y fuente. Una solicitud rechazada es `failed` y no tiene
  consumo de agente ejecutado; una posterior ejecución es otro recibo.
- `limitations`: origen motor/host/flujo/desconocido, categoría, descripción,
  severidad, prioridad, verificación, estado, evidencia local reproducible,
  siguiente acción. Un hallazgo observado requiere archivo relativo o comando;
  una hipótesis no equivale a hecho ni puede cerrar una limitación. Un arreglo
  provisional se registra como `workaround`. No confundir falta de GPU o modelo
  con fallo del motor.

## Privacidad y límites

Guardar los informes fuera de la raíz Git completa y del checkout servido,
sin ninguna ruta mediante enlace simbólico o junction desde estos árboles.
`feedback/` dentro de CineForge está ignorado por Git solo como defensa si
quedan archivos heredados, **pero** esto no impide inclusiones forzadas,
archivos ya rastreados ni oculta archivos al servidor HTTP local, que sirve
todo el checkout en 127.0.0.1, incluso a través de enlaces. No guardar secretos, rutas privadas, credenciales, prompts privados
ajenos ni datos personales ni siquiera allí. Curar texto y evidencias antes de
compartirlos manualmente; no publicar ni sincronizar los recibos/pruebas por
defecto. La edición pública no contiene el archivo de informes privado ni una
herramienta para incorporarlos.

El validador acepta la forma individual v1 usada en CineForge. No certifica
veracidad, exhaustividad de privacidad, identidad real del modelo, calidad
visual, corrección física ni rendimiento; es una validación de estructura y
coherencia, y opcionalmente de existencia de archivos de evidencia. No prueba
la unicidad entre distintos archivos; el agente conserva IDs únicos.
