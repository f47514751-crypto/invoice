// 在背景找 QR Code，避免畫面卡住
importScripts('jsQR.js');
// 主力：ZXing（拍斜、光線差也比較讀得到）；讀不到再用 jsQR 補
let ZX=null;
try{importScripts('zxing-reader.js');ZX=self.ZXingWASM;ZX.prepareZXingModule({overrides:{locateFile:(p,prefix)=>p.endsWith('.wasm')?new URL('zxing_reader.wasm',self.location.href).href:prefix+p},fireImmediately:true})}catch(e){ZX=null}
async function zxRead(px,W,H){
  if(!ZX)return[];
  try{
    const res=await ZX.readBarcodes(new ImageData(new Uint8ClampedArray(px),W,H),{formats:['QRCode'],tryHarder:true,tryRotate:true,tryInvert:true,tryDownscale:true,maxNumberOfSymbols:4});
    return res.filter(r=>r.isValid&&r.bytes&&r.bytes.length).map(r=>({data:Array.from(r.bytes,b=>String.fromCharCode(b)).join(''),binaryData:Array.from(r.bytes)}));
  }catch(e){return[]}
}
function crop(src,W,x,y,w,h,k){
  const ow=Math.round(w*k),oh=Math.round(h*k),out=new Uint32Array(ow*oh);
  const xs=new Int32Array(ow);for(let i=0;i<ow;i++)xs[i]=x+Math.min(w-1,(i/k)|0);
  for(let j=0;j<oh;j++){const sy=(y+Math.min(h-1,(j/k)|0))*W,o=j*ow;for(let i=0;i<ow;i++)out[o+i]=src[sy+xs[i]]}
  return{px:new Uint8ClampedArray(out.buffer),ow,oh};
}
function scanAt(src,W,H,x,y,w,h,k,inv){
  x=Math.max(0,x|0);y=Math.max(0,y|0);w=Math.min(w|0,W-x);h=Math.min(h|0,H-y);
  if(w<40||h<40)return null;
  k=Math.max(1,Math.min(k,1600/Math.max(w,h)));
  const c=crop(src,W,x,y,w,h,k);
  const r=jsQR(c.px,c.ow,c.oh,{inversionAttempts:inv?'attemptBoth':'dontInvert'});
  if(!r||!r.binaryData)return null;
  const L=r.location,P=['topLeftCorner','topRightCorner','bottomLeftCorner','bottomRightCorner'].map(p=>({x:x+L[p].x/k,y:y+L[p].y/k}));
  return{r,P};
}
const HEAD=/^([A-Z]{2}\d{8})(\d{7})(\d{4})([0-9A-Fa-f]{8})([0-9A-Fa-f]{8})(\d{8})(\d{8})/;
const latin1=b=>String.fromCharCode(...b.slice(0,120));
const hasL=out=>out.some(o=>HEAD.test(latin1(o.binaryData)));
const hasR=out=>out.some(o=>latin1(o.binaryData).startsWith('**'));
onmessage=async e=>{
  const{id,W,H,buf}=e.data,src=new Uint32Array(buf),out=[];
  const zx=await zxRead(new Uint8ClampedArray(buf),W,H);
  for(const z of zx)if(!out.some(o=>o.data===z.data))out.push(z);
  if(hasL(out)&&hasR(out)){postMessage({id,out});return}
  try{
    const wins=[[0,0,W,H,1,1],[0,0,W,H*.55,1,0],[0,H*.45,W,H*.55,1,0]];
    for(let i=0;i<2;i++)for(let j=0;j<3;j++)wins.push([i*W/2-W*.1,j*H/3-H*.08,W/2+W*.2,H/3+H*.16,1.6,0]);
    for(let n=0;n<4;n++){
      let hit=null;
      for(const[x,y,w,h,k,inv]of wins){hit=scanAt(src,W,H,x,y,w,h,k,inv);if(hit)break}
      if(!hit)break;
      const bd=hit.r.binaryData,ds=String.fromCharCode(...bd);if(!out.some(o=>o.data===ds||o.data===hit.r.data))out.push({data:ds,binaryData:bd});
      const xs=hit.P.map(p=>p.x),ys=hit.P.map(p=>p.y),x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(...xs)-x0,h=Math.max(...ys)-y0,m=Math.max(w,h)*.15;
      const ax=Math.max(0,(x0-m)|0),ay=Math.max(0,(y0-m)|0),bx=Math.min(W,(x0+w+m)|0),by=Math.min(H,(y0+h+m)|0);
      for(let yy=ay;yy<by;yy++)src.fill(0xFFFFFFFF,yy*W+ax,yy*W+bx);
      if(hasL(out)&&hasR(out))break;
    }
  }catch(err){}
  postMessage({id,out});
};
