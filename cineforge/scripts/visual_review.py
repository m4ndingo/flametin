#!/usr/bin/env python3
"""Read-only image comparison for Cineforge's visual director.

Creates a labeled comparison sheet and a JSON review form. Metrics describe
decoded pixels, never prompt fidelity, scene physics, or photorealism.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps
import numpy as np


CRITERIA = [
    ("geometry", "Formas, proporciones, siluetas y estructura reconocibles."),
    ("microdetail", "Estratos, erosión, biseles, juntas y detalle superficial a la escala correcta."),
    ("materials", "Diferenciación de piedra, metal, vidrio, emisivos, rugosidad y desgaste."),
    ("lighting_reflections", "Dirección y calidad de luz, sombras, oclusión, reflexión coherente de la escena. Identificar efectos aproximados."),
    ("atmosphere", "Profundidad, separación de planos, polvo, niebla y dispersión sin cubrir el sujeto."),
    ("composition", "Encuadre, focal, distribución tonal, legibilidad del protagonista y escala."),
    ("motion_consistency", "Una secuencia real: continuidad, parpadeos, deslizamientos, contacto, orden de eventos y tiempo."),
]


def inspect(path: Path):
    with Image.open(path) as source:
        original_mode = source.mode
        rgb = ImageOps.exif_transpose(source).convert("RGB")
    pixels = np.asarray(rgb, dtype=np.float64) / 255.0
    lin = np.where(pixels <= .04045, pixels / 12.92, ((pixels + .055) / 1.055) ** 2.4)
    luminance = lin @ np.array([.2126, .7152, .0722])
    display_luminance = pixels @ np.array([.2126, .7152, .0722])
    p = np.percentile(luminance, [1, 5, 25, 50, 75, 95, 99])
    metrics = {
        "path": str(path),
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "dimensions_px": list(rgb.size),
        "source_mode": original_mode,
        "decoded_rgb_assumption": "Interpret RGB as display sRGB; no reference color calibration.",
        "linear_luminance": {
            "mean": float(luminance.mean()),
            "stddev": float(luminance.std()),
            "percentiles": {f"p{i}": float(v) for i, v in zip((1,5,25,50,75,95,99), p)},
            "p95_minus_p5": float(p[5]-p[1]),
        },
        "near_black_display_luminance_fraction_le_0_01": float((display_luminance <= .01).mean()),
        "near_white_display_luminance_fraction_ge_0_99": float((display_luminance >= .99).mean()),
        "any_channel_ge_0_99_fraction": float((pixels >= .99).any(axis=2).mean()),
        "mean_rgb_display": [float(x) for x in pixels.mean(axis=(0, 1))],
    }
    return rgb, metrics


def comparison_sheet(entries, width=900, height=550):
    # The source files are never modified. Resizing here is solely for the
    # inspection layout; no grading, filters, crops or annotations on pixels.
    header, gutter = 48, 12
    tile_width = width + gutter * 2
    canvas = Image.new("RGB", (tile_width * len(entries), height + header + gutter * 2), "#181b20")
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default(size=20)
    for i, (title, img) in enumerate(entries):
        x = i * tile_width
        draw.text((x+gutter, gutter), title, fill="#ffffff", font=font)
        thumb = ImageOps.contain(img, (width, height), Image.Resampling.LANCZOS)
        at = (x + gutter + (width-thumb.width)//2, header + gutter + (height-thumb.height)//2)
        canvas.paste(thumb, at)
    return canvas


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--candidate", type=Path, required=True)
    parser.add_argument("--baseline", type=Path, help="Optional previous rendered revision.")
    parser.add_argument("--out", type=Path, required=True, help="Fresh report directory.")
    parser.add_argument("--film", required=True)
    parser.add_argument("--time", type=float, required=True, help="Exact time of the procedural frame.")
    parser.add_argument("--framing", choices=["matched", "approximate", "unverified"], required=True)
    parser.add_argument("--framing-note", required=True, help="Evidence of match, or explicit difference.")
    parser.add_argument("--brief", required=True, help="User's scene requirements.")
    parser.add_argument("--style-target", required=True, help="Aesthetic target distinct from scene requirements.")
    parser.add_argument("--iteration", type=int, default=1)
    parser.add_argument("--max-iterations", type=int, default=3)
    parser.add_argument("--time-budget-min", type=float, default=15)
    parser.add_argument("--candidate-renderer", default="unknown", help="Actual verified backend and device, or unknown.")
    args = parser.parse_args()
    if not math.isfinite(args.time) or args.time < 0:
        parser.error("--time must be finite and nonnegative")
    if (args.iteration < 1 or args.max_iterations < args.iteration
            or not math.isfinite(args.time_budget_min) or args.time_budget_min <= 0):
        parser.error("invalid iteration or time budget")
    paths = [("reference", args.reference), ("candidate", args.candidate)]
    if args.baseline is not None:
        paths.insert(1, ("baseline", args.baseline))
    entries, metrics = [], {}
    for kind, path in paths:
        rgb, stats = inspect(path)
        entries.append(({"reference":"REFERENCE / STYLE ONLY","baseline":"BASELINE / PREVIOUS RENDER",
                         "candidate":"CANDIDATE / PROCEDURAL RENDER"}[kind], rgb))
        metrics[kind] = stats
    if args.out.exists():
        parser.error("output directory already exists; preserve earlier reviews and choose a new one")
    args.out.mkdir(parents=True)
    comparison_sheet(entries).save(args.out / "comparison.png")
    report = {
        "schema_version": 1,
        "film": args.film,
        "time_seconds_candidate": args.time,
        "framing": {"state": args.framing, "note": args.framing_note},
        "candidate_renderer": args.candidate_renderer,
        "brief": {"original": args.brief, "required_checks": []},
        "style": {"target": args.style_target},
        "provenance": {"reference_only_not_scene_asset": True, "sheet": "comparison.png"},
        "iteration": {"current": args.iteration, "maximum": args.max_iterations,
                      "time_budget_minutes": args.time_budget_min,
                      "elapsed_minutes": None, "changes_since_baseline": [],
                      "next_priority": [], "stop_reason": None},
        "metrics": metrics,
        "metrics_note": "Pixel measurements only; no visual score or photorealism metric. Luminance differences can reflect intentional composition or exposure choices. A single still cannot show motion or physics.",
        "visual_review": {
            "reviewer": "",
            "method": "",
            "status": "unreviewed",
            "checks": [{"id": name, "criterion": desc, "status": "unreviewed", "evidence": [], "gap": "", "action": ""}
                       for name, desc in CRITERIA],
            "motion": {"status": "unreviewed", "clip_or_frame_strip": "", "actual_time_seconds": [],
                       "requested_duration_seconds": None, "decoded_duration_seconds": None,
                       "expected_frames": None, "decoded_frames": None, "evidence": []},
            "remaining_gaps": [],
            "verdict": "unreviewed"
        }
    }
    (args.out/"review.json").write_text(json.dumps(report, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")
    print(f"Review sheet and unreviewed report: {args.out}")
    print("Inspect the actual images/video and fill review.json; this command never marks a check as passed.")


if __name__ == "__main__":
    main()
