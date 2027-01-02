/* ဖုန်းထဲ App လို ထည့်ခိုင်းတဲ့ ကတ်။ Browser တွေက အလိုလို install လုပ်ခွင့်မပေးလို့ လူက တစ်ချက်နှိပ်ရတယ်။
   Android/ကွန်ပျူတာ Chrome: ခလုတ်နှိပ်ရင် browser ရဲ့ install မေးခွန်း ပေါ်တယ်။ iPhone: ကိုယ်တိုင်ထည့်နည်း ပြတယ် */
(()=>{
 const TX={
  my:{h:'App ထည့်ထားပါ',d:'တစ်ချက်နှိပ်ပြီး ဖွင့်လို့ရမယ်။',b:'ထည့်မယ်',x:'ပိတ်မယ်',i:'Safari ရဲ့ Share ခလုတ်ကို နှိပ်ပြီး “Add to Home Screen” ကို ရွေးပါ။'},
  en:{h:'Install this app',d:'Open it with one tap from your home screen.',b:'Install',x:'Close',i:'Tap the Share button, then choose “Add to Home Screen”.'},
  th:{h:'ติดตั้งแอปนี้',d:'เปิดจากหน้าจอหลักได้ในแตะเดียว',b:'ติดตั้ง',x:'ปิด',i:'แตะปุ่มแชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”'},
  zh:{h:'安装此应用',d:'从主屏幕一键打开。',b:'安装',x:'关闭',i:'点按“分享”按钮，然后选择“添加到主屏幕”。'}};
 const KEY='inst:'+location.pathname.replace('index.html',''),ua=navigator.userAgent;
 const app=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const ios=(/iPhone|iPad|iPod/.test(ua)||/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)&&/Safari\//.test(ua);
 const later=()=>{try{return Date.now()-(+localStorage.getItem(KEY)||0)<7*864e5}catch(e){return false}};
 let ask=null,box=null;
 const text=()=>{if(!box)return;const t=TX[document.documentElement.lang]||TX.my;
  box.querySelector('b').textContent=t.h;box.querySelector('small').textContent=ask?t.d:t.i;
  box.querySelector('.iy').textContent=t.b;box.querySelector('.iy').hidden=!ask;box.querySelector('.ix').setAttribute('aria-label',t.x)};
 const hide=()=>{box?.remove();box=null};
 const show=()=>{if(app||later()||box||!document.body)return;
  box=document.createElement('aside');box.className='inst';
  box.innerHTML='<img alt="" width="44" height="44"><span><b></b><small></small></span><button class="iy" type="button"></button><button class="ix" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  box.querySelector('img').src=document.querySelector('link[rel=apple-touch-icon]').href;
  box.querySelector('.ix').onclick=()=>{try{localStorage.setItem(KEY,Date.now())}catch(e){}hide()};
  box.querySelector('.iy').onclick=async()=>{const a=ask;ask=null;if(!a)return;a.prompt();
   const r=await a.userChoice.catch(()=>null);if(r?.outcome!=='accepted')try{localStorage.setItem(KEY,Date.now())}catch(e){}hide()};
  document.body.prepend(box);text()};
 addEventListener('beforeinstallprompt',e=>{e.preventDefault();ask=e;if(box)text();else show()});
 addEventListener('appinstalled',hide);
 addEventListener('DOMContentLoaded',()=>{if(ios||ask)show();new MutationObserver(text).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})});
 const st=document.createElement('style');
 st.textContent='.inst{max-width:428px;margin:12px auto 0;width:calc(100% - 32px);box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:10px 6px 10px 12px;border:1px solid var(--line);border-radius:18px;background:var(--s);color:var(--ink);font-family:var(--f)}.inst img{flex:none;border-radius:11px}.inst span{flex:1;min-width:0;line-height:1.45}.inst b{display:block;font-size:.95rem}.inst small{display:block;color:var(--mut);font-size:.82rem}.inst button{font:inherit;cursor:pointer;border:0;min-height:44px}.inst .iy{flex:none;padding:5px 16px;border-radius:99px;background:var(--p);color:var(--on);font-size:.9rem}.inst .ix{flex:none;width:40px;padding:0;background:none;color:var(--mut)}.inst .ix svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;display:block;margin:auto}';
 document.head.append(st);
})();
