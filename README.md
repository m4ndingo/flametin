# Flametin · proyectos públicos

![Flametín 3D, personaje procedural renderizado con CineForge](./cineforge/media/flametin-avatar.jpg)

## CineForge · Motor procedural de cine

Un motor 3D diseñado para agentes que crean escenas y cortos por código. La skill se ocupa del proceso técnico: usa el motor existente, inicia automáticamente el servidor local si hace falta, genera geometría procedural, revisa el resultado y conserva el código editable. Tú solo describes lo que quieres ver.

Para probarlo, clona este repositorio y abre `cineforge/` con un agente de código:

```bash
git clone https://github.com/m4ndingo/flametin.git
cd flametin/cineforge
```

> Crea un corto de 12 segundos de una estación científica durante una tormenta de arena.

[Guía de uso y código del motor](./cineforge/README.md) · [Skill](./cineforge/skills/procedural-cinema/SKILL.md) · [Modelo 3D de Flametín](./cineforge/examples/flametin-avatar.js)

La portada fue generada con CineForge a partir de geometría matemática editable, render físico de 960×540 y 24 muestras (CPU software), sin modelos ni texturas externas. [Reporte](./cineforge/media/flametin-avatar-render.json).
