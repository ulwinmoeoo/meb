/* ပုံချုံ့တာနဲ့ slip ပုံ အများကြီး ရွေးတဲ့ နေရာ။ index.html နဲ့ admin.html နှစ်ခုလုံး သုံးတယ် */
async function compress(f,o={}){
 const m0=o.m||1600,q0=o.q||.8,tg=o.t||120*1024;let bm;
 try{bm=await createImageBitmap(f)}catch(e){
  try{bm=await new Promise((ok,no)=>{const u=URL.createObjectURL(f),i=new Image();i.onload=()=>{URL.revokeObjectURL(u);ok(i)};i.onerror=()=>no(0);i.src=u})}catch(e2){throw new Error('badimg')}}
 const w=bm.width||bm.naturalWidth,h=bm.height||bm.naturalHeight;let best=null;
 for(let m=m0;m>=900;m=Math.round(m*.8)){
  const k=Math.min(1,m/Math.max(w,h),m/2/Math.min(w,h)),c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(bm,0,0,c.width,c.height);
  for(let q=q0;q>=.499;q-=.1){
   const b=await new Promise(r=>c.toBlob(r,'image/jpeg',q));
   if(b&&(!best||b.size<best.size))best=b;
   if(b&&b.size<=tg)return /^image\/(jpeg|png|webp)$/.test(f.type)&&f.size<=b.size?f:b;
  }
 }
 if(!best)throw new Error('badimg');
 return /^image\/(jpeg|png|webp)$/.test(f.type)&&f.size<=best.size?f:best}
/* Slip ပုံ ၁၀ ပုံအထိ။ တစ်ခါတည်း အများကြီး ရွေးလို့ရသလို တစ်ပုံချင်း ထပ်ထည့်လို့လည်းရတယ်။
   input: ပုံရွေးတဲ့ အကွက်၊ box: ပုံသေးတွေ ပြမယ့်နေရာ၊ on.change(အရေအတွက်)၊ on.bad() ဖွင့်မရတဲ့ပုံ၊ on.full() ၁၀ ပုံကျော်ရင် */
const MAX_PHOTOS=10;
function Photos(input,box,on){
 let list=[];
 const key=f=>[f.name,f.size,f.lastModified].join('|');
 /* ပုံများရင် တစ်ပုံချင်းကို ပိုချုံ့တယ်၊ စုစုပေါင်းက လိုင်းနှေးလည်း တင်နိုင်အောင်ပါ */
 const small=p=>{const t=(list.length>5?60:120)*1024;if(p.t!==t){p.t=t;p.b=compress(p.f,{t})}return p.b};
 const drop=p=>{if(!list.includes(p))return;URL.revokeObjectURL(p.u);list=list.filter(x=>x!==p);draw()};
 function draw(){
  box.replaceChildren(...list.map((p,i)=>{const d=document.createElement('span'),m=new Image(),x=document.createElement('button');
   m.src=p.u;m.alt='Slip '+(i+1);x.type='button';x.textContent='×';x.setAttribute('aria-label','Remove slip '+(i+1));x.onclick=()=>drop(p);d.append(m,x);return d}));
  box.hidden=!list.length;on.change(list.length)}
 input.multiple=true;
 input.onchange=()=>{
  const have=new Set(list.map(p=>key(p.f))),add=[...input.files].filter(f=>!have.has(key(f))),room=MAX_PHOTOS-list.length;
  input.value='';
  const fresh=add.slice(0,room).map(f=>({f,u:URL.createObjectURL(f)}));
  list=list.concat(fresh);draw();if(add.length>room)on.full();
  fresh.forEach(p=>small(p).catch(()=>{if(list.includes(p)){drop(p);on.bad()}}))};
 return {count:()=>list.length,keys:()=>list.map(p=>key(p.f)),clear:()=>{list.forEach(p=>URL.revokeObjectURL(p.u));list=[];draw()},
  /* server ကို ပို့မယ့် base64 စာရင်း */
  data:async()=>{const out=[];for(const p of list)out.push(await b64of(await small(p)));return out}}}
/* Order မှာ ပုံနာမည်တွေကို ကော်မာခြားပြီး သိမ်းထားတယ် */
const names=s=>s?s.split(','):[];
