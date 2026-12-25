/** Convert actual native diagnostic readback buffers using the same display
 * transforms as Mi GPU. Output raw RGBA files and metadata; PNG encoding is
 * done by the offline Python companion. */
import fs from 'node:fs/promises';import path from 'node:path';import {visualizeDiagnosticBuffers} from '../src/diagnostic-visualization.js';
const out=path.resolve(process.argv[2]??'proof/diagnostics');
const report=JSON.parse(await fs.readFile(path.join(out,'report.json'),'utf8'));
const [width,height]=report.resolution;
const floats=async(name)=>{const a=await fs.readFile(path.join(out,name));if(a.byteLength%4)throw Error('Invalid byte length');return new Float32Array(a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength));};
const data=visualizeDiagnosticBuffers({width,height,samples:report.samples,guides:await floats('guides.bin'),aux:await floats('aux.bin')});
for(const v of data.views)await fs.writeFile(path.join(out,v.id+'.rgba'),v.pixels);
await fs.writeFile(path.join(out,'atlas.json'),JSON.stringify({width,height,samples:data.samples,stats:data.stats,views:data.views.map(({pixels,...meta})=>meta)},null,2)+'\n');
