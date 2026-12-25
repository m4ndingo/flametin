import type {Mesh,Vec3} from './types.js';
export type FruitType='apple'|'pear'|'orange';
export type GeometryRevision='baseline'|'refined';
export type MarketPartRole='skin'|'stem'|'leaf'|'calyx'|'wicker'|'rim'|'base'|'wood'|'backwood'|'fabric'|'ceramic'|'hardware';
export interface MarketPart {part:string;role:MarketPartRole;mesh:Mesh;position:Vec3;rotation:Vec3;scale:Vec3;}
export interface FruitOptions {type?:FruitType;width?:number;height?:number;depth?:number;seed?:number;revision?:GeometryRevision;}
export interface FruitGeometry {parts:MarketPart[];envelopeAt(y:number):[number,number];dimensions:[number,number,number];type:FruitType;}
export interface BasketOptions {width?:number;depth?:number;height?:number;seed?:number;revision?:GeometryRevision;}
export interface BasketGeometry {parts:MarketPart[];dimensions:[number,number,number];bottomY:number;rimY:number;}
export interface StallOptions {seed?:number;revision?:GeometryRevision;}
export function createFruit(options?:FruitOptions):FruitGeometry;
export function createBasket(options?:BasketOptions):BasketGeometry;
export function createStall(options?:StallOptions):{parts:MarketPart[]};
