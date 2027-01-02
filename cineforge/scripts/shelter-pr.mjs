/** Browser P/R regression. Optional Playwright, no online assets or screenshots. */
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ensureLocalServer} from './local_server.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const software=process.argv.includes('--software');
const native=process.argv.includes('--native-r');
const dryDomain=process.argv.includes('--dry-domain-r');
if(native&&dryDomain)throw Error('Choose either --native-r or --dry-domain-r');
const samples=Number(process.env.SHELTER_SPP??12);
if(!Number.isInteger(samples)||samples<1||samples>256)throw Error('SHELTER_SPP must be 1–256');
const width=640,height=360;
const out=await mkdtemp(join(tmpdir(),'shelter-pr-'));
console.log(out);
const {url}=ensureLocalServer();
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH||undefined,
  args:software?['--enable-unsafe-webgpu','--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-vulkan=swiftshader']:[]
});
const report={native,dryDomainRequested:dryDomain,width,height,samples,softwareRequested:software,chromium:browser.version(),frames:[],failures:[]};
try{
  const page=await browser.newPage();
  page.on('pageerror',e=>report.failures.push(String(e)));
  await page.goto(url+'src/engine.js');
  await page.evaluate(async({width,height,samples,dryDomain})=>{
    const {Renderer}=await import('/src/engine.js');
    const {WebGpuRenderer}=await import('/src/webgpu-renderer.js');
    const {film}=await import('/examples/shelter-materials.js');
    const canvas=Object.assign(document.createElement('canvas'),{width,height});
    const preview=await Renderer.createAsync(canvas);
    const copy=Object.assign(document.createElement('canvas'),{width,height});
    const ctx=copy.getContext('2d',{willReadFrequently:true});
    let tracer,frame;
    window.capture=async(time,mode,reading)=>{
      const start=performance.now();
      let probe=null,source;
      if(mode==='P'){
        frame=film.frame(time);
        await preview.prepareFrameAsync(frame);
        preview.render(frame,{quality:'cine'});
        source=canvas;
      }else if(reading){
        source=new Image();
        source.src=reading.png;
        await source.decode();
        probe=reading.probe;
      }else{
        tracer??=dryDomain?await WebGpuRenderer.createDryDomain(document.createElement('canvas')):await WebGpuRenderer.create(document.createElement('canvas'),{traversal:'fast'});
        await tracer.setFrame(frame,{width,height});
        for(let i=0;i<samples;i+=4)await tracer.sample(Math.min(4,samples-i));
        probe=await tracer.verifyFrame();
        source=await tracer.captureCanvas();
      }
      if(source.width!==width||source.height!==height)throw Error('Image size mismatch');
      ctx.drawImage(source,0,0);
      const data=ctx.getImageData(0,0,width,height).data;
      // Central windows stay inside each silhouette for all four poses.
      const regions=frame.objects.slice(0,5).map((obj,i)=>{
        const x=Math.round(width*(.5+(i-2)/5.38)),y=height/2;
        const values=[];let clipped=0;
        for(let dy=-28;dy<28;dy++)for(let dx=-26;dx<26;dx++){
          const j=4*((y+dy)*width+x+dx);
          const luma=.2126*data[j]+.7152*data[j+1]+.0722*data[j+2];
          if(luma<=3||luma>=252)clipped++;
          values.push(luma);
        }
        values.sort((a,b)=>a-b);
        const mean=values.reduce((a,b)=>a+b)/values.length;
        return {id:obj.id,mean,spread:values[Math.floor(values.length*.95)]-values[Math.floor(values.length*.05)],clipped:clipped/values.length};
      });
      return {time,mode,regions,probe,dryDomainReceipt:mode==='R'&&dryDomain?tracer?.getDryDomainReceipt():null,adapter:reading?.adapter??tracer?.info.adapter,ms:reading?.ms??(performance.now()-start),png:copy.toDataURL()};
    };
  },{width,height,samples,dryDomain});
  for(const time of [1,2,3,0])for(const mode of ['P','R']){
    console.log('Rendering',mode,time);
    const reading=native&&mode==='R'?await nativeStill(time):null;
    let timer;
    const deadline=new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Browser frame exceeded 300 s')),300000);
    });
    const {png,...result}=await Promise.race([
      page.evaluate(args=>window.capture(...args),[time,mode,reading]),deadline
    ]).finally(()=>clearTimeout(timer));
    await writeFile(join(out,mode+time+'.png'),Buffer.from(png.split(',')[1],'base64'));
    report.frames.push(result);
    console.log(Math.round(result.ms)+' ms',result.regions.map(r=>Math.round(r.mean)));
    if(mode==='R'&&(result.probe.status!=='ok'||result.probe.maskStatus!=='match'||dryDomain&&!result.dryDomainReceipt))report.failures.push(mode+time+' geometry');
  }
  const get=(mode,time,i)=>report.frames.find(f=>f.time===time&&f.mode===mode).regions[i];
  for(let i=0;i<5;i++){
    const p=get('P',1,i),r=get('R',1,i);
    if(Math.abs(p.mean-r.mean)>35)report.failures.push(p.id+' P/R luminance');
    for(const mode of ['P','R']){
      const row=get(mode,1,i);
      if(row.spread<15||row.clipped>.02)report.failures.push(mode+' '+row.id+' contrast/clipping');
      if([0,3].includes(i)&&get(mode,2,i).mean-get(mode,3,i).mean<25)
        report.failures.push(mode+' '+row.id+' backlight');
    }
  }
  if(report.failures.length)throw Error(report.failures.join(', '));
  console.log('Numerical checks passed. Inspect all four P/R pairs.');
}catch(e){
  report.error=String(e);
  throw e;
}finally{
  await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));
  await browser.close();
}

async function nativeStill(time){
  const dir=join(out,'wgpu-'+time),start=performance.now();
  const script=fileURLToPath(new URL('./gpu_native_smoke.py',import.meta.url));
  const child=spawnSync(process.env.PYTHON||'python3',[script,'--module','shelter-materials.js',
    '--film','shelter-materials','--time',String(time),'--width',String(width),'--height',String(height),
    '--samples',String(samples),'--batch','4','--output',dir],{timeout:600000,encoding:'utf8'});
  if(child.error||child.status!==0)throw child.error??Error(child.stderr);
  const r=JSON.parse(await readFile(join(dir,'report.json'),'utf8'));
  const {pixelCount,matches,gpuHitPixels}=r.geometryProbe;
  if(!r.finite_accum||!r.exact_sample_count||r.samples!==samples||r.time!==time)
    throw Error('Native accumulation or cursor mismatch');
  const png='data:image/png;base64,'+(await readFile(join(dir,'frame.png'))).toString('base64');
  return {png,ms:performance.now()-start,adapter:r.adapter,probe:{...r.geometryProbe,
    status:gpuHitPixels>0?'ok':'empty',maskStatus:matches===pixelCount?'match':'mismatch'}};
}
