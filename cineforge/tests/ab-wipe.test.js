import test from 'node:test';
import assert from 'node:assert/strict';
import {createABWipe} from '../src/ab-wipe.js';
class Element{
 constructor(){this.hidden=false;this.events=new Map();this.attrs={};this.style={values:{},setProperty:(k,v)=>this.style.values[k]=v};}
 addEventListener(name,fn){this.events.set(name,fn)}
 removeEventListener(name){this.events.delete(name)}
 setAttribute(name,value){this.attrs[name]=String(value)}
 getBoundingClientRect(){return {left:20,width:200}}
 fire(name,event={}){this.events.get(name)?.(event)}
 focus(){this.focused=true}
}
function surface(){
 const c=new Element();c.width=0;c.height=0;c.copies=[];c.getContext=type=>{assert.equal(type,'2d');return {drawImage(source,x,y,w,h){c.copies.push([source.pixel,x,y,w,h]);}}};c.toBlob=cb=>cb(new Blob([String(c.copies.at(-1)?.[0])],{type:'image/png'}));return c;
}
test('real wipe copies separately rendered A and B at identical dimensions, caches A, reacts to touch and keyboard',async()=>{
 const root=new Element(),stage=new Element(),range=new Element(),status=new Element(),a=surface(),b=surface();
 const wipe=createABWipe({root,stage,range,status,canvasA:a,canvasB:b});
 const source={pixel:null},draws=[];
 const draw=(name,value)=>()=>{source.pixel=value;draws.push(name);return name};
 const opts={source,width:768,height:432,aKey:'A|film|2.8',bKey:'B|film|2.8',renderA:draw('A',1),renderB:draw('B',2),time:2.8,identity:'film|2.8'};
 assert.equal(root.hidden,true);assert.equal(wipe.renderPair(opts).draws,2);assert.equal(root.hidden,false);
 assert.deepEqual(a.copies,[[1,0,0,768,432]]);assert.deepEqual(b.copies,[[2,0,0,768,432]]);
 assert.match(status.textContent,/Vista 3D aproximada.*2.80 s/);
 assert.equal(wipe.renderPair({...opts,bKey:'B-edit|film|2.8',renderB:draw('B2',3)}).draws,1);
 assert.deepEqual(draws,['A','B','B2']);assert.equal(a.copies.length,1);assert.equal(b.copies.at(-1)[0],3);assert.equal(await (await wipe.snapshot('A')).text(),'1');assert.equal(await (await wipe.snapshot('B')).text(),'3');
 assert.equal(wipe.markPending('film|2.8'),true);assert.equal(root.hidden,false);assert.match(status.textContent,/actualizando/);assert.equal(await wipe.snapshot('B'),null);
 assert.equal(wipe.markPending('film|3'),false);assert.equal(root.hidden,true);
 wipe.hide();assert.equal(root.hidden,true);assert.equal(wipe.renderPair({...opts,bKey:'B-edit|film|2.8'}).draws,0);
 stage.fire('pointerdown',{pointerId:1,clientX:70,preventDefault(){}});assert.equal(wipe.position,25);assert.equal(range.focused,true);
 stage.fire('pointermove',{pointerId:1,clientX:170});assert.equal(wipe.position,75);
 stage.fire('pointerup',{pointerId:1});range.value='42';range.fire('input');assert.equal(wipe.position,42);assert.equal(range.attrs['aria-valuetext'],'A 42 %, B 58 %');
 assert.equal(stage.style.values['--wipe-position'],'42%');
 assert.equal(wipe.renderPair({...opts,aKey:'A|film|3',bKey:'B|film|3',time:3}).draws,2);
 assert.throws(()=>wipe.renderPair({...opts,aKey:'different',bKey:'different',renderB(){throw Error('GPU unavailable')}}),/GPU unavailable/);
 assert.equal(root.hidden,true);wipe.dispose();
});
