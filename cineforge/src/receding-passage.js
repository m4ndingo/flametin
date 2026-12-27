/** Procedural receding rectangular portal in a facade, with actual aperture,
 * wall thickness and an offset second opening. Coordinates: +Z approaches;
 * all solid extents are explicit. Materials are assigned by the scene.
 */
export function recedingPassageBoxes({x=0,frontZ, width,height,thickness=.5,openingCenter=0,openingWidth,openingHeight,
 depth,secondaryCenter=0,secondaryWidth,secondaryHeight,endDepth,sideThickness=.3,floorY=-.005,floorThickness=.08}){
 const finite=[x,frontZ,width,height,thickness,openingCenter,openingWidth,openingHeight,depth,secondaryCenter,secondaryWidth,secondaryHeight,endDepth,sideThickness,floorY,floorThickness];
 if(!finite.every(Number.isFinite)||Math.min(width,height,thickness,openingWidth,openingHeight,depth,secondaryWidth,secondaryHeight,endDepth,sideThickness,floorThickness)<=0||floorY>0|| depth<=thickness||endDepth<=depth+thickness||openingHeight>height||secondaryHeight>height||Math.abs(openingCenter)+openingWidth/2>=width/2||Math.abs(secondaryCenter)+secondaryWidth/2>=width/2)throw new RangeError('invalid receding passage');
 const out=[];const add=(role,x0,x1,y0,y1,z0,z1)=>{if(x1<=x0||y1<=y0||z1<=z0)throw new RangeError('empty passage solid');out.push({role,position:[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],size:[x1-x0,y1-y0,z1-z0]});};
 const l=x-width/2,r=x+width/2;
 const portal=(role,z,c,w,h)=>{const a=x+c-w/2,b=x+c+w/2;add(role,l,a,0,height,z-thickness,z);add(role,b,r,0,height,z-thickness,z);if(h<height)add(role,a,b,h,height,z-thickness,z);};
 portal('front',frontZ,openingCenter,openingWidth,openingHeight);
 portal('inner',frontZ-depth,secondaryCenter,secondaryWidth,secondaryHeight);
 // Leave the entire portal width clear; side walls lie outside that width.
 for(const [a,b] of [[l-sideThickness,l],[r,r+sideThickness]])add('side',a,b,0,height,frontZ-endDepth,frontZ-thickness);
 add('terminal',l,r,0,height,frontZ-endDepth-thickness,frontZ-endDepth);
 // Floor starts at the portal back because the calling scene owns approach ground.
 add('floor',l,r,floorY-floorThickness,floorY,frontZ-endDepth-thickness,frontZ-thickness);
 return out;
}
