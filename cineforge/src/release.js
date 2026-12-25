/** Browser release identity is encoded in the module's immutable directory.
 * Local source/Node imports keep their original URLs for development/tests. */
const match=new URL(import.meta.url).pathname.match(/\/releases\/([A-Za-z0-9._-]+)\/src\/release\.js$/);
export const releaseId=match?.[1]||null;
export function releasePageUrl(path,query=null){
 const [base,existing='']=String(path).split('?');
 const page=base==='./'?'index.html':base.replace(/^\.\//,'');
 const allowed=['index.html','gpu.html','research.html'].includes(page);
 const params=new URLSearchParams(existing);
 if(query)for(const [k,v] of new URLSearchParams(query))params.set(k,v);
 const target=releaseId&&allowed?'./releases/'+releaseId+'/'+page:base;
 return target+(params.size?'?'+params.toString():'');
}
export function releaseAssetUrl(path){
 if(!releaseId||typeof path!=='string'||!/^\.?\/?proof\//.test(path))return path;
 const [base,existing='']=path.split('?'),params=new URLSearchParams(existing);
 params.set('v',releaseId);return base+'?'+params.toString();
}
