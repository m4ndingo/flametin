# Flametin · proyectos públicos

![Flametín V2, reconstrucción 3D procedural fiel al avatar](./cineforge/media/flametin-avatar-v2.jpg)

## CineForge · Motor procedural de cine

Un motor 3D diseñado para agentes que crean escenas y cortos por código. La skill se ocupa del proceso técnico: usa el motor existente, inicia automáticamente el servidor local si hace falta, genera geometría procedural, revisa el resultado y conserva el código editable. Tú solo describes lo que quieres ver. Si entregas una referencia para reproducirla, la fidelidad de proporciones, silueta, rasgos, pose y color precede a la estética.

Para probar la versión integrada del motor y la skill, elige la rama de release y abre `cineforge/` con tu agente.

```bash
git clone --branch release/cineforge-0.5.82-local --single-branch https://github.com/m4ndingo/flametin.git
cd flametin/cineforge
git rev-parse --short HEAD
```

Para [medir la GPU y analizar los cuellos de botella](cineforge/docs/cinebench.md) ejecuta `npm run bench:gpu` desde esa carpeta. Los resultados se guardan en local. La versión del núcleo local es `0.5.82-core.2`; registra también el commit exacto. El alcance estable es el flujo local ordinario de edición, registro y render, no la aprobación general de los perfiles experimentales ni la calidad cinematográfica de todas las escenas.

Dile al agente, por ejemplo:

> Crea un corto de 12 segundos de una estación científica durante una tormenta de arena.

No hace falta repetir los requisitos técnicos ni arrancar el servidor a mano. `AGENTS.md` activa el contrato de la skill en esta carpeta; el agente te entrega el enlace del proyecto probado en tu servidor local, usando su puerto real. Para explorar las demos sin agente, ejecuta `npm run serve` y abre la URL que aparece.

[Guía de uso y código del motor](./cineforge/README.md) · [Skill](./cineforge/skills/procedural-cinema/SKILL.md) · [Modelo 3D de Flametín V2](./cineforge/examples/flametin-avatar-v2.js)

Portada reconstruida en CineForge con proporciones medidas del avatar y sólidos 3D biselados. Render físico 960×540 / 24 muestras, CPU software, sin modelos ni texturas externas. [Reporte](./cineforge/media/flametin-avatar-v2-render.json). La versión estilizada anterior se conserva como ejemplo independiente.

La skill incluye una ruta automática para escenas de agua con flotación, superficie libre, menisco, salpicaduras y comprobaciones de óptica. [API de agua y ejemplo neutro reproducible](./cineforge/docs/fluid-api.md). Son aproximaciones procedurales verificables, no un simulador CFD tridimensional.

### ModelKit local

Tras clonar la rama de prueba que se indique, `cd flametin/cineforge`, ejecuta `npm run test:modelkit` y `npm run serve` para abrir `/modelkit.html`. La rama conserva los visores y el catálogo público de doce estudios. Además del ModelKit, contiene rutas experimentales acotadas (no activadas automáticamente): luces ampliadas/Gaussian, niebla finita, RectLight R-only y color RGB por vértice en fotogramas directos P/R. Consulta sus límites y las probetas genéricas en la [guía del motor](./cineforge/README.md#rutas-experimentales-acotadas). No incluye el frontend ni el archivo privado del laboratorio. La skill exige un informe local del modelo y limitaciones observadas.
