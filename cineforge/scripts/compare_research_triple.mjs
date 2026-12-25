#!/usr/bin/env node
// Shared RGB metrics with Mi GPU; file decoding via Pillow wrapper.
import { readFileSync } from 'node:fs';
import { computeRgbMetrics, compareTripleMetrics, GRUA_ROIS } from '../src/triple-analysis.js';
const cfg=JSON.parse(readFileSync(0,'utf-8'));
const regions=cfg.regions || (cfg.preset==='grua' ? GRUA_ROIS : [{id:'whole',label:'Imagen completa',P:[0,0,1,1],R:[0,0,1,1],F:[0,0,1,1]}]);
const sources=Object.fromEntries(Object.entries(cfg.sources).map(([k,v])=>[k,{...v,rgba:new Uint8Array(readFileSync(v.raw))}]));
const analysis=regions.map(region=>{
 const metrics=Object.fromEntries(['P','R','F'].map(k=>[k,computeRgbMetrics(sources[k].rgba,sources[k].width,sources[k].height,region[k])]));
 return {region,metrics,...compareTripleMetrics(metrics,{aligned:cfg.aligned===true})};
});
console.log(JSON.stringify({version:1,aligned:cfg.aligned===true,alignmentNote:cfg.alignmentNote,method:'RGB aparente de salida (no HDR ni propiedades físicas). Regiones aproximadas, resolución común si el aspecto coincide. Inspección visual necesaria.',sources:cfg.metadata,analysis},null,2));
