# Flametin · proyectos públicos

![Flametín V2, reconstrucción 3D procedural fiel al avatar](./cineforge/media/flametin-avatar-v2.jpg)

## CineForge · Motor procedural de cine

Un motor 3D diseñado para agentes que crean escenas y cortos por código. La skill se ocupa del proceso técnico: usa el motor existente, inicia automáticamente el servidor local si hace falta, genera geometría procedural, revisa el resultado y conserva el código editable. Tú solo describes lo que quieres ver. Si entregas una referencia para reproducirla, la fidelidad de proporciones, silueta, rasgos, pose y color precede a la estética.

Para probar el motor actualizado y la skill, **elige la rama explícitamente** y abre `cineforge/` con un agente de código. Mientras el PR #7 esté pendiente de fusionar, su rama de prueba es:

```bash
git clone --branch fix/pr5-compatibility --single-branch https://github.com/m4ndingo/flametin.git
cd flametin/cineforge
git rev-parse --short HEAD
```

Una vez fusionado el PR #7 en la rama de release, usa en su lugar `git clone --branch release/cineforge-0.5.82-local --single-branch https://github.com/m4ndingo/flametin.git`. Comprueba la rama y el commit con `git branch --show-current` y `git rev-parse HEAD`. No asumas que la rama predeterminada `main` contiene esta versión. El identificador de paquete/interfaz sigue siendo `0.5.82-core.1`; el commit identifica la revisión concreta.

Dile al agente, por ejemplo:

> Crea un corto de 12 segundos de una estación científica durante una tormenta de arena.

No hace falta repetir los requisitos técnicos ni arrancar el servidor a mano. `AGENTS.md` activa el contrato de la skill en esta carpeta; el agente te entrega el enlace del proyecto probado en tu servidor local, usando su puerto real. Para explorar las demos sin agente, ejecuta `npm run serve` y abre la URL que aparece.

[Guía de uso y código del motor](./cineforge/README.md) · [Skill](./cineforge/skills/procedural-cinema/SKILL.md) · [Modelo 3D de Flametín V2](./cineforge/examples/flametin-avatar-v2.js)

Portada reconstruida en CineForge con proporciones medidas del avatar y sólidos 3D biselados. Render físico 960×540 / 24 muestras, CPU software, sin modelos ni texturas externas. [Reporte](./cineforge/media/flametin-avatar-v2-render.json). La versión estilizada anterior se conserva como ejemplo independiente.

La skill incluye una ruta automática para escenas de agua con flotación, superficie libre, menisco, salpicaduras y comprobaciones de óptica. [API de agua y ejemplo neutro reproducible](./cineforge/docs/fluid-api.md). Son aproximaciones procedurales verificables, no un simulador CFD tridimensional.

### ModelKit local

Tras clonar la rama de prueba que se indique, `cd flametin/cineforge`, ejecuta `npm run test:modelkit` y `npm run serve` para abrir `/modelkit.html`. La rama conserva los visores y el catálogo público de doce estudios. Además del ModelKit, contiene rutas experimentales acotadas (no activadas automáticamente): luces ampliadas/Gaussian, niebla finita, RectLight R-only y color RGB por vértice en fotogramas directos P/R. Consulta sus límites y las probetas genéricas en la [guía del motor](./cineforge/README.md#rutas-experimentales-acotadas). No incluye el frontend ni el archivo privado del laboratorio. La skill exige un informe local del modelo y limitaciones observadas.
