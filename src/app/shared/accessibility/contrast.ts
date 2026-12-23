export type Rgb = readonly [number,number,number];
export function luminance(color:Rgb):number {
  const [r,g,b]=color.map(c=>{const v=c/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
  return .2126*r+.7152*g+.0722*b;
}
export function contrastRatio(a:Rgb,b:Rgb):number {
  const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
export function readableColor(source:Rgb,backgrounds:readonly Rgb[],minimum=4.5):Rgb {
  const score=(color:Rgb)=>Math.min(...backgrounds.map(bg=>contrastRatio(color,bg)));
  if(!backgrounds.length||score(source)>=minimum)return source;
  const white:Rgb=[255,255,255],black:Rgb=[0,0,0],end=score(white)>=score(black)?white:black;
  // Some collections of surfaces admit no single ink at the requested ratio.
  // Do not claim this fallback solves arbitrary artwork or gradients.
  if(score(end)<minimum)return end;
  let low=0,high=1;
  for(let i=0;i<18;i++){const weight=(low+high)/2;const mix=source.map((c,j)=>Math.round(c+(end[j]-c)*weight)) as unknown as Rgb;if(score(mix)>=minimum)high=weight;else low=weight;}
  return source.map((c,j)=>Math.round(c+(end[j]-c)*high)) as unknown as Rgb;
}
export function rgbHex(color:Rgb):string{return '#'+color.map(c=>Math.round(c).toString(16).padStart(2,'0')).join('');}

/** Keep authored surfaces unless their combination makes a readable ink
 * impossible for the current algorithm. Repair only the rendered surfaces;
 * the first (canvas) color and stored user palette are retained. */
export function stabilizeSurfaces(source:Rgb,surfaces:readonly Rgb[]):{ink:Rgb;surfaces:readonly Rgb[]} {
  if(!surfaces.length)return {ink:source,surfaces};
  const candidate=readableColor(source,surfaces,4.5);
  if(surfaces.every(bg=>contrastRatio(candidate,bg)>=4.5))return {ink:candidate,surfaces};
  const ink=readableColor(source,[surfaces[0]],4.5);
  return {ink,surfaces:surfaces.map(bg=>contrastRatio(ink,bg)>=4.5?bg:readableColor(bg,[ink],4.5))};
}
