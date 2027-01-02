/* ဖုန်းနံပါတ်နဲ့ အကောင့်နံပါတ် အမှန်ပုံစံ ဟုတ်မဟုတ် စစ်တယ်။ Customer page နဲ့ server (src/index.js) နှစ်ခုလုံးက ဒီဖိုင်ကိုပဲ သုံးတယ်။
   ပုံစံပဲ စစ်နိုင်တာ၊ အဲဒီဖုန်းကို တကယ်ကိုင်ထားလား ဆိုတာတော့ မသိနိုင်ဘူး */
globalThis.Check=(()=>{
 const plain=s=>String(s).replace(/[၀-၉]/g,c=>c.charCodeAt(0)-0x1040).replace(/[๐-๙]/g,c=>c.charCodeAt(0)-0xe50).replace(/[\s().\-–/]/g,'');
 /* 0000000000၊ 0909090990၊ 38383838၊ 12345678 လို ကစားပြီး ရိုက်ထားတာ */
 const fake=d=>new Set(d).size<3||/(\d)\1{6}|(\d\d)\2{3}|(\d{3})\3{2}|12345678|23456789|98765432|87654321/.test(d);
 const TH=/^(0|\+?66)([689]\d{8}|[2-7]\d{7})$/,MM=/^(0|\+?95)(9\d{7,9}|[1-8]\d{6,8})$/,CN=/^()(1[3-9]\d{9})$/,ANY=/^(\+(?!66|95)[1-9])(\d{7,13})$/;
 /* ပြန်ပေးတာက space တွေဖယ်ထားတဲ့ နံပါတ်၊ မမှန်ရင် '' */
 const phone=s=>{const d=plain(s).replace(/^00/,'+').replace(/^(\+?(?:66|95))0/,'$1'),m=[TH,MM,CN,ANY].map(r=>r.exec(d)).find(Boolean);return m&&!fake(m[2])?d:''};
 /* KPay နဲ့ Wave က မြန်မာဖုန်းနံပါတ်၊ Bank က ဂဏန်း ၈ လုံးကနေ ၁၈ လုံး။ ဘေးမှာ နာမည်ပါလည်း ရတယ် */
 const account=(s,method)=>{const runs=plain(s).match(/\+?\d+/g)||[];
  return method==='KPay'||method==='Wave Pay'?runs.some(d=>/^(0|\+?950?)9\d{7,9}$/.test(d)&&!fake(d.replace(/^(0|\+?950?)/,''))):method==='Bank'?runs.some(d=>/^\d{8,18}$/.test(d)&&!fake(d)):true};
 return {phone,account}})();
