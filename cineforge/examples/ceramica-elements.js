import {ceramicElementFilm} from './ceramica-scene.js';
const group=id=>o=>o.id?.startsWith('ceramica-'+id);
export const films=[
 ceramicElementFilm('ceramica-vase-neutral',group('vase'),[-.02,.37,.45],[-.16,.14,-.045],36),
 ceramicElementFilm('ceramica-cup-neutral',o=>group('cup')(o)||group('saucer')(o),[.25,.17,.35],[.17,.052,.055],36),
 ceramicElementFilm('ceramica-linen-neutral-base',group('linen'),[.41,.4,.56],[.16,.018,.08],50,{clothRevision:'baseline'}),
 ceramicElementFilm('ceramica-linen-neutral-refined',group('linen'),[.41,.4,.56],[.16,.018,.08],50,{clothRevision:'refined'})
];
