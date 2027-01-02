// Service worker — notification (Android Chrome က service worker ကနေပဲ ပြခွင့်ပေးတယ်) + Web Push လက်ခံဖို့
// index.html / admin.html နဲ့ တူညီတဲ့ folder ထဲမှာ ထားပါ
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));

// server က push ပို့လာရင် (browser ပိတ်ထားလည်း ဒီကုဒ်က အလုပ်လုပ်တယ်)
self.addEventListener('push',e=>{
  let d={};
  try{d=e.data?e.data.json():{}}catch(_){d={body:e.data?e.data.text():''}}
  e.waitUntil(self.registration.showNotification(d.title||'Notification',{
    body:d.body||'',tag:d.tag||undefined,renotify:!!d.tag,requireInteraction:!!d.ring,vibrate:d.ring?[600,200,600,200,600,200,600]:[200,100,200],data:{url:d.url||'./'}}));
});

self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=new URL((e.notification.data&&e.notification.data.url)||'./',self.registration.scope).href;
  const base=u=>u.split('#')[0].split('?')[0];
  e.waitUntil((async()=>{
    const cs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const c of cs){if(base(c.url)===base(url)&&'focus' in c){await c.focus();return}}
    await self.clients.openWindow(url);
  })());
});
