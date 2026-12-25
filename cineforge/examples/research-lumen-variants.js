import {createLumenFilm} from './lumen-scene.js';
const make=(id,description,options)=>createLumenFilm({id:'lumen-'+id,title:'LUMEN · '+description,description,...options});
export const films=[
 make('tower','Geometría del faro', {tower:'refined'}),
 make('coast','Geometría del promontorio', {coast:'refined',shoreRevision:'baseline'}),
 make('waves','Geometría del oleaje', {ocean:'refined'}),
 make('foam','Espuma procedural selectiva', {ocean:'refined',foam:'both'}),
 make('storm','Cielo estratocúmulo', {sky:'storm'}),
 make('ensemble','Ensamble experimental', {tower:'refined',coast:'refined',ocean:'refined',foam:'both',sky:'storm'})
];export const film=films[0];export default film;
