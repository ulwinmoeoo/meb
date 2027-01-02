/* Server နဲ့ ပြောတဲ့ နေရာ။ index.html နဲ့ admin.html နှစ်ခုလုံး သုံးတယ်။ မအောင်မြင်ရင် {code,status} ပါတဲ့ error ပစ်တယ် */
async function api(path,body){
 let r;
 try{r=await fetch('/api/'+path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})}
 catch(e){throw Object.assign(new Error('Network'),{code:'net',status:0})}
 const d=await r.json().catch(()=>null);
 if(!r.ok)throw Object.assign(new Error(d&&d.code||'HTTP '+r.status),{code:d&&d.code||'server',status:r.status});
 return d}
const fileUrl=(kind,name)=>`/file/${kind}/${encodeURIComponent(name)}`;
const b64of=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));r.onerror=()=>no(new Error('badimg'));r.readAsDataURL(b)});
/* Push စာရင်းသွင်းဖို့ server ရဲ့ public key */
let pushKeyP=null;
const pushKey=()=>pushKeyP||(pushKeyP=api('push/key').then(x=>x.key).catch(e=>{pushKeyP=null;throw e}));
const pushAdd=(role,sub,lang,order_nos)=>{const j=sub.toJSON();return api('push/on',{role,lang,order_nos,endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth})};
