/* လူဟုတ်မဟုတ် စစ်တဲ့ အကွက် (Cloudflare Turnstile)။ index.html နဲ့ admin.html နှစ်ခုလုံး သုံးတယ်။
   ဒီမှာ ရတဲ့ token ကို server က Cloudflare နဲ့ ပြန်စစ်တယ်။ Token တစ်ခုကို တစ်ခါပဲ သုံးလို့ရပြီး ၅ မိနစ် ခံတယ် */
const Human=(()=>{
 /* ကိုယ့်စက်ထဲ စမ်းတဲ့အခါ Cloudflare ရဲ့ အမြဲအောင်တဲ့ စမ်းသပ် key ကို သုံးတယ် */
 const KEY=/^(localhost|127\.0\.0\.1)$/.test(location.hostname)?'1x00000000000000000000AA':'0x4AAAAAAHOI2sJT7vVGoq4z';
 const LANG={my:'en',en:'en',th:'th',zh:'zh-cn'},W={};let lib=null;
 const load=()=>lib||(lib=new Promise((ok,no)=>{const s=document.createElement('script');
  s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.onload=ok;
  s.onerror=()=>{s.remove();lib=null;no(new Error('turnstile'))};document.head.append(s)}));
 /* အကွက်ကို ပြတယ်။ ပြပြီးသားဆို ဘာမှမလုပ်ဘူး၊ လိုင်းကြောင့် မဖွင့်ရသေးရင် နောက်တစ်ခါခေါ်ရင် ထပ်ကြိုးစားတယ် */
 async function show(id,lang){
  try{await load();if(W[id]===undefined)W[id]=turnstile.render('#'+id,{sitekey:KEY,size:'flexible',language:LANG[lang]||'auto','response-field':false,'error-callback':c=>{console.warn('human',c);return true}})}
  catch(e){console.warn('human',e.message)}}
 const token=id=>W[id]===undefined?'':turnstile.getResponse(W[id])||'';
 const again=id=>{if(W[id]!==undefined)turnstile.reset(W[id])};
 return {show,token,again}})();
