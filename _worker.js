import page from './index.html';
import hero from './hero.webp';
import stage from './stage.webp';
import logo from './logo.webp';
const IMG={'/hero.webp':hero,'/stage.webp':stage,'/logo.webp':logo};
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
const sha=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const low=s=>String(s||'').trim().toLowerCase();
const F=['child','surname','dob','parent','phone','email','about','allergies','photo','photoOk'];
function clean(k,keys=F){const o={};for(const f of keys)if(f in k){const v=k[f];o[f]=f=='photoOk'?!!v:String(v).slice(0,f=='photo'?250000:600)}
if(o.photo&&!o.photo.startsWith('data:image/'))delete o.photo;return o}
export default{async fetch(req,env){
const u=new URL(req.url);
if(IMG[u.pathname])return new Response(IMG[u.pathname],{headers:{'content-type':'image/webp','cache-control':'public,max-age=86400'}});
if(u.pathname!='/api')return u.pathname=='/'?new Response(page,{headers:{'content-type':'text/html;charset=utf-8'}}):new Response('Not found',{status:404});
if(req.method!='POST')return J({error:'Not allowed'},405);
try{return await api(await req.json(),req,env.DB)}catch(e){console.log(e);return J({error:'Something went wrong. Please try again.'},500)}}};
async function api(b,req,DB){
const q=(s,...v)=>DB.prepare(s).bind(...v);
await DB.batch([q('CREATE TABLE IF NOT EXISTS h4_kids(id INTEGER PRIMARY KEY,d TEXT)'),q('CREATE TABLE IF NOT EXISTS h4_ev(id INTEGER PRIMARY KEY,kid INT,t TEXT,at INT,who TEXT,x TEXT)'),q('CREATE TABLE IF NOT EXISTS h4_set(k TEXT PRIMARY KEY,v TEXT)')]);
const S=Object.fromEntries((await q('SELECT * FROM h4_set').all()).results.map(r=>[r.k,r.v]));
const set=(k,v)=>q('INSERT INTO h4_set VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=?',k,v,v).run();
const ev=(kid,t,who,x='')=>q('INSERT INTO h4_ev(kid,t,at,who,x) VALUES(?,?,?,?,?)',kid,t,Date.now(),who,String(x).slice(0,800)).run();
const code=S.code||'thp2000',a=b.auth||{};
const ip=(await sha('thp'+req.headers.get('cf-connecting-ip'))).slice(0,16);
const n=async t=>(await q('SELECT COUNT(*) n FROM h4_ev WHERE t=? AND who=? AND at>?',t,ip,Date.now()-9e5).first()).n;
if(await n('fail')>=10)return J({error:'Too many attempts. Wait 15 minutes.'},429);
const no=async m=>{await ev(-1,'fail',ip);return J({error:m},401)};
if(b.a=='register'){const k=clean(b.kid||{});
if(!k.child||!k.parent||!k.email||!k.dob||(k.phone||'').replace(/\D/g,'').length<10||!b.consent)return J({error:'Fill in every starred box and tick the consent box.'},400);
if(await n('reg')>=8)return J({error:'Too many sign-ups. Try again shortly.'},429);
k.approved=false;k.consentAt=new Date().toISOString();
await q('INSERT INTO h4_kids(d) VALUES(?)',JSON.stringify(k)).run();await ev(-1,'reg',ip);return J({ok:1})}
const all=async()=>(await q('SELECT * FROM h4_kids').all()).results.map(r=>({...JSON.parse(r.d),id:r.id}));
let role=a.role,who,mine;
if(role=='admin'){
if(!S.pw){if((a.pw||'').length<10)return J({error:'First time: choose an admin password of 10+ characters.'},401);S.salt=crypto.randomUUID();await set('salt',S.salt);await set('pw',await sha(S.salt+a.pw))}
else if(await sha(S.salt+a.pw)!=S.pw)return no('Wrong password.');who='Admin'}
else if(role=='staff'){if(!S.vcode||low(a.code)!=low(S.vcode)||!a.name)return no('Check your name and volunteer code.');who=String(a.name).slice(0,40)}
else{role='parent';const last=String(a.last4||'');
mine=(await all()).filter(k=>k.approved&&low(k.child)==low(a.child)&&low(k.parent)==low(a.parent)&&k.phone.replace(/\D/g,'').slice(-4)==last);
if(low(a.code)!=low(code)||!mine.length)return no('No match. Check the details, or ask the team to approve your registration.');who=mine[0].parent}
const staff=role!='parent';
const own=id=>staff||mine.some(k=>k.id===id);
const id=Number(b.id)||0;
if(['save','note','in','out'].includes(b.a)&&!own(id))return J({error:'Not allowed'},403);
if(b.a=='save'){const r=await q('SELECT d FROM h4_kids WHERE id=?',id).first();if(r)await q('UPDATE h4_kids SET d=? WHERE id=?',JSON.stringify({...JSON.parse(r.d),...clean(b.kid,staff?F:['surname','dob','email','about','allergies','photo','photoOk'])}),id).run()}
if(b.a=='note'&&b.text)await ev(id,staff&&b.obs?'obs':'note',who,b.text);
if(b.a=='in'||b.a=='out')await ev(id,b.a,who);
if(b.a=='lesson'&&staff&&b.text)await ev(0,'lesson',who,b.text);
if(role=='admin'){
if(b.a=='approve')await q("UPDATE h4_kids SET d=json_set(d,'$.approved',json('true')) WHERE id=?",id).run();
if(b.a=='delete')await DB.batch([q('DELETE FROM h4_kids WHERE id=?',id),q('DELETE FROM h4_ev WHERE kid=?',id)]);
if(b.a=='codes'){for(const k of['code','vcode'])if(b[k]&&b[k].length>=6){await set(k,b[k].trim());S[k]=b[k].trim()}}}
let kids=await all();if(!staff)kids=kids.filter(k=>own(k.id));
const ids=kids.map(k=>k.id);
const events=(await q("SELECT * FROM h4_ev WHERE kid>=0 ORDER BY at DESC LIMIT 5000").all()).results.filter(e=>e.kid==0||ids.includes(e.kid));
return J({role,kids,events,codes:role=='admin'?{code:S.code||'thp2000',vcode:S.vcode||''}:undefined})}
