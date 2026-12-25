import type {Mesh,Vec3} from './types.js';
import type {FruitType,MarketPart} from './fruit-geometry.js';
export interface BotanicalFruitOptions {type?:FruitType;width?:number;height?:number;depth?:number;seed?:number;}
export interface BotanicalFruitGeometry {
  type:FruitType;seed:number;dimensions:Vec3;parts:MarketPart[];top:Vec3;bottom:Vec3;
  supportAt(height:number,angleRadians:number):number;
  envelopeAt(height:number):[number,number];sectionResolution:[number,number];
}
export function createBotanicalFruit(options?:BotanicalFruitOptions):BotanicalFruitGeometry;
/** Sampled geometric support, not exact collision or stability. */
export function sectionSupports(body:Mesh,height:number,levels?:number,directions?:number):{supportAt(height:number,angleRadians:number):number;levels:number;directions:number;};
