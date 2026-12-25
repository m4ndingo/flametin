#!/usr/bin/env python3
"""Read-only, timestamp-aligned video inspection with lossless decoded samples.

Reports frame-to-frame change, not isolated stochastic render noise.
Candidate and baseline start offsets specify scene time of their first frame.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
from fractions import Fraction
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps


def ffprobe(path):
    cmd = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_frames", "-show_streams",
           "-show_entries",
           "stream=index,codec_name,width,height,avg_frame_rate,r_frame_rate,duration,nb_frames,pix_fmt:frame=best_effort_timestamp_time",
           "-of", "json", str(path)]
    data = json.loads(subprocess.check_output(cmd))
    if not data.get("streams") or not data.get("frames"):
        raise ValueError(f"No decoded frame timing in {path}")
    ts = [float(f["best_effort_timestamp_time"]) for f in data["frames"]]
    if len(ts) < 1 or any(not math.isfinite(t) for t in ts) or any(b < a for a,b in zip(ts, ts[1:])):
        raise ValueError(f"Invalid presentation timestamps in {path}")
    elapsed = np.array(ts) - ts[0]
    return data["streams"][0], elapsed


def extract(path, indices, folder):
    folder.mkdir()
    select = "+".join(f"eq(n\\,{i})" for i in indices)
    args = ["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:v:0",
            "-vf", f"select={select}", "-fps_mode", "passthrough", "-an",
            "-c:v", "png", "-threads", "1", "-start_number", "0", str(folder/"decoded-%03d.png")]
    subprocess.run(args, check=True)
    found = sorted(folder.glob("decoded-*.png"))
    if len(found) != len(indices):
        raise RuntimeError(f"Expected {len(indices)} decoded images, got {len(found)}")
    output = {}
    for i, original in zip(indices, found):
        meaningful = folder/f"frame-{i:06d}.png"
        original.rename(meaningful)
        output[i] = meaningful
    return output


def metrics(frames, i):
    rgb = np.asarray(Image.open(frames[i]).convert("RGB"), dtype=np.float32)/255
    luma = rgb @ np.array([.2126, .7152, .0722], dtype=np.float32)
    dx = np.abs(np.diff(luma, axis=1))
    dy = np.abs(np.diff(luma, axis=0))
    data = {"display_luma_adjacent_pixel_abs_change_mean":
            float((dx.mean()+dy.mean())/2),
            "interframe_display_rgb_abs_change_mean_unaligned": {}}
    for j in (i-1, i+1):
        if j in frames:
            other = np.asarray(Image.open(frames[j]).convert("RGB"), dtype=np.float32)/255
            if other.shape == rgb.shape:
                data["interframe_display_rgb_abs_change_mean_unaligned"][str(j)] = float(np.abs(rgb-other).mean())
    return data


def prepare(path, start, times, out, samples, denoise):
    stream, elapsed = ffprobe(path)
    chosen = []
    for t in times:
        rel = t-start
        if rel < -1e-6 or rel > float(elapsed[-1])+1e-6:
            raise ValueError(f"Scene timestamp {t} is outside decoded frames of {path} (start {start}, last {start+elapsed[-1]})")
        chosen.append(int(np.argmin(np.abs(elapsed-rel))))
    indices = sorted({n for i in chosen for n in (i-1,i,i+1) if 0 <= n < len(elapsed)})
    frames = extract(path, indices, out)
    records = []
    for target, i in zip(times, chosen):
        actual = float(start+elapsed[i])
        records.append({"target_scene_seconds":target, "actual_scene_seconds":actual,
                        "offset_seconds":actual-target, "decoded_index":i,
                        "image":str(frames[i]), "neighbors":[{"decoded_index":n,"actual_scene_seconds":float(start+elapsed[n]),
                           "image":str(frames[n])} for n in (i-1,i+1) if n in frames],
                        **metrics(frames,i)})
    rate = float(Fraction(stream["avg_frame_rate"])) if stream.get("avg_frame_rate") not in (None,"0/0") else None
    return {"path":str(path), "sha256":hashlib.sha256(path.read_bytes()).hexdigest(),
            "scene_start_seconds":start, "decoded_frame_count":len(elapsed),
            "stream":stream, "average_fps":rate, "last_frame_elapsed_seconds":float(elapsed[-1]),
            "render_settings_declared_by_operator":{"samples_per_pixel":samples,"denoise":denoise},
            "sampled_frames":records}


def contact_sheet(reports, times, destination):
    w,h,header = 720,405,48
    columns = len(reports)
    canvas=Image.new("RGB",(columns*(w+16), len(times)*(h+header+16)),"#15171a")
    draw=ImageDraw.Draw(canvas)
    font=ImageFont.load_default(size=17)
    for col,(label,report) in enumerate(reports):
        for row,rec in enumerate(report["sampled_frames"]):
            x=col*(w+16)+8; y=row*(h+header+16)+8
            image=Image.open(rec["image"]).convert("RGB")
            tile=ImageOps.contain(image,(w,h),Image.Resampling.LANCZOS)
            draw.text((x,y), f"{label} | t={rec['actual_scene_seconds']:.3f}s | {image.width}x{image.height} | frame {rec['decoded_index']}",font=font,fill="#fff")
            canvas.paste(tile,(x+(w-tile.width)//2,y+header+(h-tile.height)//2))
    canvas.save(destination)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--candidate",required=True,type=Path)
    p.add_argument("--baseline",type=Path)
    p.add_argument("--candidate-start",type=float,default=0)
    p.add_argument("--baseline-start",type=float,default=0)
    p.add_argument("--times",required=True,help="Comma-separated scene timestamps inside both clips")
    p.add_argument("--out",required=True,type=Path)
    p.add_argument("--candidate-samples",type=int)
    p.add_argument("--baseline-samples",type=int)
    for label in ("candidate","baseline"):
        p.add_argument(f"--{label}-denoise",choices=["on","off","unknown"],default="unknown")
    args=p.parse_args()
    times=[float(v) for v in args.times.split(",")]
    if not times or len(times)>12 or any(not math.isfinite(t) or t<0 for t in times):
        p.error("provide 1–12 nonnegative finite scene timestamps")
    if any(not math.isfinite(v) for v in [args.candidate_start,args.baseline_start]):
        p.error("clip starts must be finite")
    if args.out.exists():
        p.error("choose a fresh output directory")
    args.out.mkdir(parents=True)
    candidate=prepare(args.candidate,args.candidate_start,times,args.out/"candidate",args.candidate_samples,args.candidate_denoise)
    reports=[]
    if args.baseline:
        baseline=prepare(args.baseline,args.baseline_start,times,args.out/"baseline",args.baseline_samples,args.baseline_denoise)
        reports.append(("BASELINE",baseline))
    reports.append(("CANDIDATE",candidate))
    contact_sheet(reports,times,args.out/"sequence-sheet.png")
    report={"schema_version":1,
            "note":"Decoded pixels only. High spatial difference can be genuine texture, aliasing, noise or encoding artifacts. Adjacent-frame differences include camera motion and moving objects; not a temporal denoising score. Playback and full-resolution inspection are required.",
            "clip_offsets_are_operator_declared":True,
            "clips":{label.lower():data for label,data in reports},
            "review":{"status":"unreviewed","playback_inspected":False,"resolution_native_confirmed":False,
                      "matching_shot_confirmed":False,"sample_settings_verified_from_renderer":False,
                      "checks":[{"id":id,"status":"unreviewed","evidence":[]}
                                for id in ["grain_speckle","detail_preservation","temporal_flicker","motion_blur_or_smearing","compression_blocks","duration_and_frame_count"]],
                      "remaining_gaps":[],"verdict":"unreviewed"}}
    (args.out/"sequence-review.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    print(f"Decoded neighboring frames, sequence-sheet.png, sequence-review.json: {args.out}")
    print("Inspect playback and native-resolution PNGs; script cannot approve cinematic quality.")

if __name__=="__main__":
    main()
