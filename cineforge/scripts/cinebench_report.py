"""Diagnóstico descriptivo por dispositivo y ruta, sin comparar costes anidados."""
import csv
import json
import statistics
from collections import Counter, defaultdict
from pathlib import Path

STAGES = {
    'frameMs': ('Generación de escena', 'Perfilar frame(t), geometría procedural y simulación.'),
    'prepMs': ('Preparación', 'Contrastar buildMs, triángulos y subidas. Separar compilación de los pases calientes.'),
    'renderMs': ('Dibujo raster sincronizado', 'Repetir a media resolución. Revisar drawCalls, subidas y sombras.'),
    'traceMs': ('Trazado', 'Repetir al doble de spp a tamaño fijo y después a media resolución con las spp originales.'),
    'filterMs': ('Filtrado y postproceso', 'Comparar Gaussian con OFF en la misma carta y comprobar los buffers.'),
    'verifyMs': ('Verificación', 'Inspeccionar latencia de lectura de la máscara y sincronización.'),
    'presentMs': ('Presentación', 'Revisar copias al lienzo y compositor.'),
    'captureMs': ('Lectura y PNG', 'Separar captura de diagnóstico de la codificación de vídeo real.'),
    'diskMs': ('Escritura', 'Repetir en almacenamiento local y revisar tamaño de PNG.'),
}
def ranking(group):
    # Each pose gets one vote. One median per pose per stage, not one pooled p95.
    backend=group[0]['b']
    names=[s for s in STAGES if s not in (
        {'renderMs'} if backend=='R' else {'traceMs','filterMs','verifyMs','presentMs'})]
    costs=[]
    for field in names:
        valid=[r for r in group if field+'_p50' in r]
        if len(valid)!=len(group):continue
        slow=max(valid,key=lambda r:r[field+'_p50'])
        costs.append((field,statistics.median(r[field+'_p50'] for r in valid),slow))
    return sorted(costs,key=lambda x:x[1],reverse=True)

def telemetry_lines(path):
    devices=defaultdict(list)
    if not path.exists():return []
    with path.open(encoding='utf8') as fp:
        for r in csv.DictReader(fp):
            devices[(r['index'],r['name'],r['driver_version'])].append(r)
    lines=[]
    for (index,name,driver),observations in devices.items():
        lines.append(f'\nGPU {index} · {name} · driver {driver} · {len(observations)} sondeos del sistema.')
        for field,label,unit in [('memory.used','Memoria usada','MiB'),('memory.total','Capacidad','MiB'),
                                 ('utilization.gpu','Utilización','%'),('temperature.gpu','Temperatura','°C'),
                                 ('clocks.sm','Frecuencia SM','MHz')]:
            values=[]
            for row in observations:
                try:values.append(float(row[field]))
                except (TypeError,ValueError):pass
            if values:lines.append(f'\n{label} entre {min(values):g} y {max(values):g} {unit}.')
    if lines:lines.append('\nSondeo global, incluye otros procesos. No asigna VRAM a CineForge ni demuestra saturación o limitación térmica.')
    return lines

def write_report(out,log,summary,review,errors):
    out=Path(out)
    status='Diagnóstico parcial o con incidencias' if errors else 'Matriz completada'
    lines=['# CineForge · Diagnóstico local', '',f'**{status}** · {len(summary)} series completas.',
           f"\nCommit `{log.get('commit','desconocido')}` · navegador {log.get('channel','sin iniciar')} {log.get('browser','')}.",
           '\nTiempos de pared con esperas. La identificación del hardware es orientativa.']
    if not log.get('referenceEngine'):
        lines.append('\nCódigo local o sin verificar. No atribuir estos resultados al motor del PR 7.')
    if errors:
        reasons=Counter(str(e.get('reason','sin detalle')).splitlines()[0][:220] for e in errors if e.get('reason'))
        lines+=['','## Incidencias','']+[f'- {n} × {reason}' for reason,n in reasons.most_common(6)]
        lines+=['','Consulta los casos en `errors.json`. Una serie incompleta queda fuera de las prioridades.']
    invalid={(e.get('key'),e.get('b')) for e in errors if e.get('reason')=='Imagen uniforme, revisar'}
    groups=defaultdict(list)
    for pair,r in summary.items():
        if pair not in invalid and r['kind']=='hardware_probable':
            groups[(r['b'],r['adapter'],r['size'],r['spp'])].append(r)
    if not any(k[0]=='R' for k in groups):
        lines+=['','**Sin mediciones WebGPU atribuibles a hardware probable.** No se infiere rendimiento R desde P ni desde software.']
    for (b,adapter,size,spp),group in groups.items():
        api='WebGPU R' if b=='R' else 'WebGL2 P'
        label=f'{spp} spp' if b=='R' else 'raster'
        lines+=['',f'## {api} · {size} · {label}', '',f'Adaptador `{adapter}`',
                f'\n{len(group)} poses. Hasta cinco fases por mediana de las medianas de cada pose. La última columna identifica el caso más lento de esa fase.',
                '', '| Fase | Mediana entre poses (ms) | Caso | p50 / p95 del caso (ms) |',
                '|---|---:|---|---:|']
        priorities=ranking(group)[:5]
        for field,cost,slow in priorities:
            lines.append(f"| {STAGES[field][0]} | {cost:.3f} | {slow['key']} | {slow[field+'_p50']:.3f} / {slow[field+'_p95']:.3f} |")
        if priorities:
            stage,cost,_=priorities[0]
            print(f'{api} · {label} · {STAGES[stage][0]} · {cost:.3f} ms entre poses')
            lines+=['',f'**Primera comprobación**. {STAGES[stage][1]}']
        slow=max(group,key=lambda r:r['frameWallMs_p95'])
        lines+=['',f"Mayor p95 de fotograma hasta presentación en `{slow['key']}`, {slow['frameWallMs_p95']:.3f} ms, con mediana {slow['frameWallMs_p50']:.3f} ms y n={slow['n']}.",
                'Con menos de 20 repeticiones el p95 coincide con el máximo. Confirma los indicios invirtiendo el orden.']
        if all('initMs' in r for r in group):
            starts=[r['initMs'] for r in group]
            lines+=['','### Arranque por caso (separado de la tabla anterior)','',
                    f'Un renderer nuevo por caso; mediana {statistics.median(starts):.3f} ms, rango {min(starts):.3f}–{max(starts):.3f} ms (n={len(starts)}).',
                    'No es coste por fotograma. El navegador/controlador puede reutilizar cachés aun con dispositivo nuevo.']
            if b=='R':
                phases=[('adapterMs','Adaptador'),('deviceMs','Dispositivo'),('contextMs','Contexto/constructor'),
                        ('shaderSourceMs','Fuente/ruta WGSL'),('shaderModuleMs','Módulos WGSL'),('traceInfoMs','Info WGSL de trazado'),
                        ('presentInfoMs','Info WGSL de presentación'),('tracePipelineMs','Pipeline de trazado'),('presentPipelineMs','Pipeline de presentación')]
                complete=[(f,label) for f,label in phases if all('startup_'+f in r for r in group)]
                if complete:
                    lines+=['','| Espera secuencial de host | Mediana entre arranques (ms) |','|---|---:|']
                    for f,label in complete:
                        lines.append(f"| {label} | {statistics.median(r['startup_'+f] for r in group):.3f} |")
                    lines+=['','No sumar las medianas ni agregarlas a initMs: ya están incluidas. La compilación diferida de rutas especiales puede aparecer en el primer calentamiento.']
        for field,name in [('frameStorageBytes','Buffers de fotograma R'),('sceneBytes','Escena R'),('meshBytes','Caché de mallas P')]:
            candidates=[r for r in group if field+'_max' in r]
            if candidates:
                peak=max(candidates,key=lambda r:r[field+'_max'])
                lines.append(f"\n{name} · máximo declarado {peak[field+'_max']/2**20:.3f} MiB en `{peak['key']}`. No mide la VRAM residente.")
        keys={r['key'] for r in group}
        pairs=[c for c in review.get('controls',[]) if c['b']==b and {c['before'],c['after']}<=keys]
        if pairs:
            lines+=['','### Controles con mayor cambio de tiempo','',
                    '| Antes → después | Δ p50 fotograma (ms) | Δ luma ROI (0–255) |','|---|---:|---:|']
            for c in sorted(pairs,key=lambda c:abs(c['deltaMedian']['frameWallMs_p50']),reverse=True)[:5]:
                lines.append(f"| {c['before']} → {c['after']} | {c['deltaMedian']['frameWallMs_p50']:+.3f} | {c['pixels']['roiDeltaLuma']:+.3f} |")
            lines+=['','Repite el par con `--only` y `--reverse`. Los cambios entre medianas pueden incluir fluctuaciones de carga y temperatura.']
    if review:
        lines+=['','## Estabilidad visual','',
                'P omite sombra local y volumen finito. Su bloom puede ser aproximado o faltar. Una diferencia P/R no establece un defecto.']
        for title,values in [
            ('Repeticiones de la misma pose',[(k,v) for k,vs in review['repeat'].items() for v in vs]),
            ('Comparación P/R',list(review['P_to_R'].items())),
            ('R frente a su referencia de más muestras',list(review['noise'].items())),
            ('Cambio del residuo temporal R',[(c['after'],c['residualChange']) for c in review['motion'] if 'residualChange' in c])]:
            if values:
                key,v=max(values,key=lambda x:x[1]['maeRGB'])
                lines.append(f"\n{title} · mayor error absoluto medio RGB de pantalla {v['maeRGB']:.4f} sobre 255 en `{key}`.")
        lines+=['','Revisa PNG y hojas regionales antes de decidir. Las referencias comparten prefijo de muestras. El residuo puede contener movimiento y ruido.']
    gpu=telemetry_lines(out/'nvidia.csv')
    if gpu:lines+=['','## Telemetría NVIDIA',*gpu]
    lines+=['','Las cartas no predicen el coste de un corto. Verifica los hallazgos con el plano de producción y mide su codificación por separado.']
    report=out/'diagnostico.md'
    report.write_text('\n'.join(lines)+'\n',encoding='utf8')
    print('Informe local:',report)
