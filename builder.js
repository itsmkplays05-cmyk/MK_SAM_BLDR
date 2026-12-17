// Minecraft Builder: command (OP), creative (haath se), survival (gather+craft+build), auto
const http=require('http'),fs=require('fs'),path=require('path');
const {Vec3}=require('vec3');
// ---------- core (pehle lib/ folder me tha) ----------
const __mods={},__cache={};
const __load=n=>{if(!__cache[n]){const m=__cache[n]={exports:{}};__mods[n](m,m.exports)}return __cache[n].exports};

// ===== nbt =====
__mods['nbt']=(module,exports)=>{
// Chhota NBT reader (gzip ya plain). Koi dependency nahi. Long = BigInt.
const zlib=require('zlib');
function parseNbt(buf){
  if(buf[0]===0x1f&&buf[1]===0x8b)buf=zlib.gunzipSync(buf);
  let p=0;
  const rd={
    b:()=>buf.readInt8(p++),s:()=>{const v=buf.readInt16BE(p);p+=2;return v},i:()=>{const v=buf.readInt32BE(p);p+=4;return v},
    l:()=>{const v=buf.readBigInt64BE(p);p+=8;return v},f:()=>{const v=buf.readFloatBE(p);p+=4;return v},d:()=>{const v=buf.readDoubleBE(p);p+=8;return v},
    str:()=>{const n=buf.readUInt16BE(p);p+=2;const v=buf.toString('utf8',p,p+n);p+=n;return v}};
  const val=t=>{switch(t){
    case 1:return rd.b();case 2:return rd.s();case 3:return rd.i();case 4:return rd.l();case 5:return rd.f();case 6:return rd.d();
    case 7:{const n=rd.i(),v=buf.subarray(p,p+n);p+=n;return v}
    case 8:return rd.str();
    case 9:{const t2=rd.b(),n=rd.i(),a=[];for(let k=0;k<n;k++)a.push(val(t2));return a}
    case 10:{const o={};for(;;){const t2=rd.b();if(t2===0)break;const k=rd.str();o[k]=val(t2)}return o}
    case 11:{const n=rd.i(),a=new Int32Array(n);for(let k=0;k<n;k++)a[k]=rd.i();return a}
    case 12:{const n=rd.i(),a=new Array(n);for(let k=0;k<n;k++)a[k]=rd.l();return a}
    default:throw Error('NBT: unknown tag '+t)}};
  const t=rd.b();if(t!==10)throw Error('NBT: root compound nahi hai');rd.str();return val(10);
}
module.exports={parseNbt};
};

// ===== litematic =====
__mods['litematic']=(module,exports)=>{
// .litematic reader -> {size:[w,h,d], get(x,y,z)->'minecraft:stone[facing=north]' | null, palette-free}
const {parseNbt}=__load('nbt');
const AIR=/^minecraft:(air|cave_air|void_air)$/;
function bs(e){const n=e.Name,p=e.Properties;if(!p)return n;const k=Object.keys(p).sort().map(x=>x+'='+p[x]).join(',');return k?n+'['+k+']':n}
function readLitematic(buf){
  const root=parseNbt(buf),regs=root.Regions;
  if(!regs)throw Error('Litematic: Regions nahi mili');
  const parts=[];let minX=1e9,minY=1e9,minZ=1e9,maxX=-1e9,maxY=-1e9,maxZ=-1e9;
  for(const name of Object.keys(regs)){
    const r=regs[name],sz=r.Size,pos=r.Position;
    const sx=sz.x,sy=sz.y,sz2=sz.z,ax=Math.abs(sx),ay=Math.abs(sy),az=Math.abs(sz2);
    // negative size: region pos se peeche ki taraf jaata hai
    const ox=pos.x+(sx<0?sx+1:0),oy=pos.y+(sy<0?sy+1:0),oz=pos.z+(sz2<0?sz2+1:0);
    const palette=r.BlockStatePalette.map(bs);
    const bits=Math.max(2,Math.ceil(Math.log2(palette.length)));
    parts.push({ox,oy,oz,ax,ay,az,palette,bits,longs:r.BlockStates});
    minX=Math.min(minX,ox);minY=Math.min(minY,oy);minZ=Math.min(minZ,oz);
    maxX=Math.max(maxX,ox+ax-1);maxY=Math.max(maxY,oy+ay-1);maxZ=Math.max(maxZ,oz+az-1);
  }
  const W=maxX-minX+1,H=maxY-minY+1,D=maxZ-minZ+1;
  const grid=new Array(W*H*D).fill(null);const mask=(1n<<0n);
  for(const p of parts){
    const {bits,longs,palette}=p,m=(1n<<BigInt(bits))-1n,total=p.ax*p.ay*p.az;
    for(let i=0;i<total;i++){
      const bit=i*bits,li=Math.floor(bit/64),off=bit%64;
      let v=BigInt.asUintN(64,longs[li])>>BigInt(off);
      if(off+bits>64&&li+1<longs.length)v|=BigInt.asUintN(64,longs[li+1])<<BigInt(64-off);
      const idx=Number(v&m),name=palette[idx];
      if(!name||AIR.test(name))continue;
      const x=i%p.ax,z=Math.floor(i/p.ax)%p.az,y=Math.floor(i/(p.ax*p.az));
      grid[((p.oy+y-minY)*D+(p.oz+z-minZ))*W+(p.ox+x-minX)]=name;
    }
  }
  return{size:[W,H,D],get:(x,y,z)=>grid[(y*D+z)*W+x]};
}
module.exports={readLitematic};
};

// ===== memory =====
__mods['memory']=(module,exports)=>{
// Har bot ka apna memory file: DATA/mem/<naam>.json
const fs=require('fs'),path=require('path');
class Memory{
  constructor(dir,name){this.file=path.join(dir,'mem',name.replace(/[^\w.-]/g,'_')+'.json');this.t=null;
    this.d={spawn:null,home:null,depot:null,deaths:[],spots:{},explored:[],bad:[],stats:{kills:0,deaths:0,mined:0,placed:0,crafted:0,rescues:0},last:null};
    try{this.d={...this.d,...JSON.parse(fs.readFileSync(this.file,'utf8'))}}catch{}}
  save(){clearTimeout(this.t);this.t=setTimeout(()=>{try{fs.mkdirSync(path.dirname(this.file),{recursive:true});fs.writeFileSync(this.file,JSON.stringify(this.d))}catch{}},1500)}
  // spots: {ore/tree naam: [[x,y,z],...]} (max 40 har naam)
  remember(kind,p){const a=this.d.spots[kind]=this.d.spots[kind]||[];if(a.some(q=>Math.abs(q[0]-p[0])+Math.abs(q[1]-p[1])+Math.abs(q[2]-p[2])<6))return;a.push(p);if(a.length>40)a.shift();this.save()}
  forget(kind,p){const a=this.d.spots[kind];if(!a)return;this.d.spots[kind]=a.filter(q=>!(q[0]===p[0]&&q[1]===p[1]&&q[2]===p[2]));this.save()}
  spotsFor(kind,from){return(this.d.spots[kind]||[]).slice().sort((a,b)=>d3(a,from)-d3(b,from))}
  markExplored(p){const k=[Math.round(p[0]/24),Math.round(p[2]/24)].join(',');if(!this.d.explored.includes(k)){this.d.explored.push(k);if(this.d.explored.length>400)this.d.explored.shift();this.save()}}
  wasExplored(p){return this.d.explored.includes([Math.round(p[0]/24),Math.round(p[2]/24)].join(','))}
  addBad(p){this.d.bad.push(p);if(this.d.bad.length>30)this.d.bad.shift();this.save()}
  stat(k,n=1){this.d.stats[k]=(this.d.stats[k]||0)+n;this.save()}
}
const d3=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
module.exports={Memory};
};

// ===== login =====
__mods['login']=(module,exports)=>{
// AuthMe etc.: chat /register /login, 1.21.6+ login dialogs, anvil password window, GUI/PIN login (server.js se liya)
const crypto=require('crypto');
let NBT=null;try{NBT=require('prismarine-nbt')}catch{}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

function plainText(x){try{if(typeof x==='string'){try{x=JSON.parse(x)}catch{return x.replace(/§./g,'')}}
  const o=[],w=n=>{if(n==null)return;if(typeof n==='string'||typeof n==='number'){o.push(String(n));return}if(Array.isArray(n)){n.forEach(w);return}
    if(n.text)o.push(n.text);else if(n.translate)o.push(n.translate);if(n.with)w(n.with);if(n.extra)w(n.extra)};w(x);
  return(o.join('')||JSON.stringify(x)).replace(/§./g,'').trim()}catch{return String(x)}}
const simp=x=>{try{return NBT&&x&&typeof x==='object'&&x.type&&x.value!==undefined?NBT.simplify(x):x}catch{return x}};
function findDlg(o,d=0){if(!o||typeof o!=='object'||d>6)return null;
  if(o.type&&o.value!==undefined&&!Array.isArray(o))o=simp(o);
  if(!o||typeof o!=='object'||Array.isArray(o))return null;
  if(o.inputs||o.actions||o.yes||o.action||o.body||o.title)return o;
  for(const k of Object.keys(o)){const x=findDlg(o[k],d+1);if(x)return x}return null}

// opts: {password, email, guiLogin, log(msg), alive()->bool}
function attach(bot,opts){
  const log=opts.log||(()=>{}),alive=()=>opts.alive?opts.alive():true,pw=opts.password||'Bot12345';
  const a={reg:0,log:0,single:false,dlg:0,anv:0,dlgSeen:false,t0:Date.now()};
  // ----- chat -----
  bot.on('messagestr',m=>{const t=String(m).toLowerCase();
    if(/wrong password|incorrect password|invalid password|password is incorrect/.test(t)){log('[auth] password galat bataya server ne');return}
    if(a.reg&&/usage|incorrect usage|wrong (usage|syntax)/.test(t)&&/\/(register|reg)/.test(t)){a.single=!a.single;setTimeout(()=>bot.chat(a.single?'/register '+pw:'/register '+pw+' '+pw),900);return}
    if(/\/(register|reg)\b|please register|must register|register to (play|continue)|you are not registered/.test(t)&&!/already|disabled/.test(t)&&a.reg<4){
      a.reg++;setTimeout(()=>alive()&&bot.chat('/register '+pw+(a.single?'':' '+pw)+(opts.email&&/mail/.test(t)?' '+opts.email:'')),900);log('[auth] /register bheja');return}
    if(/\/(login|l)\b|please log\s?in|must log\s?in|please authenticate|you are not logged in|already registered/.test(t)&&a.log<3){
      a.log++;setTimeout(()=>alive()&&bot.chat('/login '+pw),900);log('[auth] /login bheja');return}
    if(/successfully (logged|registered)|logged in successfully|login successful|welcome back|registered successfully/.test(t)){a.log=0;a.reg=0}});
  // ----- login dialog (1.21.6+) -----
  try{bot._client.on('packet',(d,m)=>{if(m&&m.name&&m.name.includes('dialog')&&!m.name.includes('clear')){try{dialog(d,m)}catch(e){log('[dialog] '+e.message)}}})}catch{}
  function dialog(data,meta){a.dlgSeen=true;const dlg=findDlg(data);if(!dlg||++a.dlg>8)return;
    const vals={};for(const it of(Array.isArray(dlg.inputs)?dlg.inputs:[])){const key=String(it.key||it.id||''),lb=(plainText(it.label||'')+' '+key).toLowerCase();vals[key]=/mail/.test(lb)?(opts.email||''):pw}
    const lab=x=>plainText((x&&(x.label||x.text))||''),acts=[];
    if(dlg.yes)acts.push(dlg.yes);if(Array.isArray(dlg.actions))acts.push(...dlg.actions);if(dlg.action)acts.push(dlg.action);
    const good=acts.find(x=>/regist|log ?in|sign|confirm|submit|enter|accept|\bok\b|yes|play|join|continue|send/i.test(lab(x)))||acts[0];
    if(!good){log('[dialog] button nahi mila');return}
    const act=good.action||good,type=String(act.type||'').replace('minecraft:','');
    setTimeout(()=>{if(!alive())return;try{
      if(type==='run_command')bot.chat('/'+String(act.command||'').replace(/^\//,''));
      else if(type==='dynamic/run_command')bot.chat('/'+String(act.template||'').replace(/\$\(([^)]+)\)/g,(_,k)=>vals[k]!=null?vals[k]:'').replace(/^\//,''));
      else if((type==='dynamic/custom'||type==='custom')&&NBT){
        const pl=Object.assign({},act.additions||act.payload||{},type==='dynamic/custom'?vals:{});
        bot._client.write('custom_click_action',{id:String(act.id),payload:NBT.comp(Object.fromEntries(Object.entries(pl).map(([k,v])=>[k,typeof v==='number'?NBT.int(v):NBT.string(String(v))])))})}
      else{log('[dialog] button type support nahi: '+type);return}
      log('[dialog] "'+lab(good)+'" dabaya')}catch(e){log('[dialog] '+e.message)}},900+Math.random()*500)}
  // ----- anvil password window + GUI/PIN login -----
  bot.on('windowOpen',w=>{try{
    const G=opts.guiLogin||{},lab=it=>String((it.customName?plainText(it.customName):'')||it.displayName||it.name||''),its=(w.slots||[]).filter(Boolean);
    if(/anvil/i.test(String(w.type||''))&&Date.now()-a.t0<180000&&++a.anv<=6){
      setTimeout(async()=>{if(!alive())return;try{bot._client.write('name_item',{name:pw});await sleep(700);await bot.clickWindow(2,0,0);log('[gui] password window bhara')}catch(e){log('[gui] '+e.message)}},900+Math.random()*400);return}
    if(!G.enabled)return;
    const clicks=[];for(const t of(Array.isArray(G.items)?G.items:[]))clicks.push(its.find(it=>(lab(it)+' '+it.name).toLowerCase().includes(String(t).toLowerCase())));
    if(G.pin)for(const ch of String(G.pin))clicks.push(its.find(it=>lab(it).replace(/§./g,'').trim()===ch)||its.find(it=>lab(it).includes(ch)));
    for(const sl of(Array.isArray(G.slots)?G.slots:[]))clicks.push(its.find(it=>it.slot===+sl)||{slot:+sl});
    (async()=>{for(const it of clicks){if(!it||!alive())continue;await sleep(700);try{await bot.clickWindow(it.slot,0,0)}catch{}}})()
  }catch(e){log('[gui] '+e.message)}});
  // jab server sirf menu dikhaye: join ke baad ek baar /login try
  a.probe=()=>{if(!a.reg&&!a.log&&!a.dlgSeen&&alive()){a.log++;log('[auth] /login try');bot.chat('/login '+pw)}};
  return a;
}
const stablePass=(user,host,salt='its-bot-panel')=>'Bp'+crypto.createHash('sha256').update(salt+'|'+String(user).toLowerCase()+'|'+String(host).toLowerCase()).digest('hex').slice(0,12)+'!1';
module.exports={attach,stablePass,plainText};
};

// ===== ai =====
__mods['ai']=(module,exports)=>{
// Optional AI (OpenAI-compatible: OpenAI, OpenRouter, Ollama...). Fail ho to null -> bot bina AI chalta hai.
class AI{
  constructor(c){this.set(c)}
  set(c){c=c||{};this.baseUrl=String(c.baseUrl||'').replace(/\/+$/,'');this.key=c.key||'';this.model=c.model||'';this.fails=0;this.off=0;this.last=''}
  get enabled(){return !!(this.baseUrl&&this.model&&this.key)&&Date.now()>this.off}
  get status(){return!(this.baseUrl&&this.model&&this.key)?'band':Date.now()<this.off?'fail (thodi der ruka)':'chalu'}
  async ask(system,user,{timeout=12000,max=200}={}){
    if(!this.enabled)return null;
    const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),timeout);
    try{
      const r=await fetch(this.baseUrl+'/chat/completions',{method:'POST',signal:ctl.signal,
        headers:{'content-type':'application/json',authorization:'Bearer '+this.key},
        body:JSON.stringify({model:this.model,max_tokens:max,temperature:0.2,messages:[{role:'system',content:system},{role:'user',content:user}]})});
      if(!r.ok)throw Error('HTTP '+r.status);
      const j=await r.json(),txt=j.choices&&j.choices[0]&&j.choices[0].message&&j.choices[0].message.content;
      if(!txt)throw Error('khali jawab');
      this.fails=0;return String(txt).trim();
    }catch(e){this.last=e.name==='AbortError'?'timeout':e.message;
      if(++this.fails>=3){this.off=Date.now()+5*60*1000;this.fails=0}   // 3 fail -> 5 min bina AI
      return null}
    finally{clearTimeout(t)}}
  // options me se ek chunwao; null = AI nahi/ galat jawab -> caller apna rule use kare
  async choose(situation,options){
    const o=await this.ask('Tum Minecraft builder bot ke planner ho. Sirf ek option ka naam likho, kuch aur nahi.',
      situation+'\nOptions: '+options.join(', '),{max:20,timeout:8000});
    if(!o)return null;const w=options.find(x=>o.toLowerCase().includes(x.toLowerCase()));return w||null}
  async test(){const r=await this.ask('Reply with the single word OK.','ping',{max:5,timeout:10000});return r?{ok:true,reply:r.slice(0,40)}:{ok:false,error:this.last||'band hai'}}
}
module.exports={AI};
};

// ===== cost =====
__mods['cost']=(module,exports)=>{
// Item ko kachche material (log, cobblestone, raw_iron...) me todna: kitna gather karna hai
const RAWRE=/^(cobblestone|cobbled_deepslate|dirt|sand|red_sand|gravel|coal|charcoal|raw_iron|raw_copper|raw_gold|diamond|redstone|lapis_lazuli|emerald|clay_ball|flint|netherrack|obsidian|quartz|amethyst_shard|.*_log|.*_stem|bone|string|gunpowder|slime_ball|ink_sac|sugar_cane|wheat|kelp)$/;
const SMELT_SRC={iron_ingot:'raw_iron',copper_ingot:'raw_copper',gold_ingot:'raw_gold',glass:'sand',stone:'cobblestone',deepslate:'cobbled_deepslate',smooth_stone:'cobblestone',terracotta:'clay_ball'};
function rawCost(reg,item,qty){
  const out={};
  const walk=(it,q,dep)=>{
    if(dep>8||q<=0)return;
    if(/_planks$/.test(it)){out.log=(out.log||0)+Math.ceil(q/4);return}
    if(RAWRE.test(it)){const k=/_log$|_stem$/.test(it)?'log':it;out[k]=(out[k]||0)+q;return}
    if(SMELT_SRC[it]){walk(SMELT_SRC[it],q,dep+1);return}
    const x=reg.itemsByName[it],rs=x&&reg.recipes[x.id];
    if(!rs||!rs[0]){out[it]=(out[it]||0)+q;return}
    const r=rs[0],per=r.result.count||1,times=Math.ceil(q/per);
    for(const d of r.delta){if(d.count>=0)continue;walk(reg.items[d.id].name,-d.count*times,dep+1)}
  };
  walk(item,qty,0);return out;
}
module.exports={rawCost,RAWRE};
};

// ===== flat =====
__mods['flat']=(module,exports)=>{
// Spawn ke paas khali samtal jagah dhundho. ground(x,z)->{y,solid,liquid,clear} | null (chunk load nahi)
// size [w,d], h = imarat ki unchai. Return {x,y,z,score} (y = zameen ke upar pehla khali block) ya null
function findFlat({cx,cz,w,d,h,ground,maxR=48,step=4,tol=1,needClear=true}){
  const cache=new Map(),g=(x,z)=>{const k=x+','+z;if(!cache.has(k))cache.set(k,ground(x,z));return cache.get(k)};
  const cand=[];for(let r=0;r<=maxR;r+=step)for(let dx=-r;dx<=r;dx+=step)for(let dz=-r;dz<=r;dz+=step)if(Math.max(Math.abs(dx),Math.abs(dz))===r)cand.push([cx+dx,cz+dz,r]);
  const sx=Math.max(1,Math.floor(w/8)),sz=Math.max(1,Math.floor(d/8));   // bade footprint par sampling
  let best=null;
  for(const [x0,z0,r] of cand){
    if(best&&r>best.r+8)break;
    let lo=1e9,hi=-1e9,ok=true,n=0,blocked=0;
    for(let x=0;x<w&&ok;x+=sx)for(let z=0;z<d;z+=sz){
      const c=g(x0+x,z0+z);if(!c||c.liquid||!c.solid){ok=false;break}
      lo=Math.min(lo,c.y);hi=Math.max(hi,c.y);n++;if(c.clear===false)blocked++;
      if(hi-lo>tol){ok=false;break}}
    if(!ok||!n)continue;
    if(needClear&&blocked>n*0.15)continue;     // 15% se zyada pedh/pahad ho to skip
    const score=(hi-lo)*20+blocked*3+r;
    if(!best||score<best.score)best={x:x0,y:hi+1,z:z0,score,r,flat:hi-lo};
  }
  return best;
}
module.exports={findFlat};
};

// ===== schem =====
__mods['schem']=(module,exports)=>{
// Schematic loader (.schem / .schematic / .litematic) + planner helpers
const {Vec3}=require('vec3');
const {readLitematic}=__load('litematic');
const AIR=/^(minecraft:)?(air|cave_air|void_air)$/;
const strip=n=>String(n).replace(/^minecraft:/,'');
const parseKey=k=>{const m=/^([^\[]+)(?:\[(.*)\])?$/.exec(k),p={};if(m[2])m[2].split(',').forEach(s=>{const [a,b]=s.split('=');p[a]=b});return{name:m[1],props:p}};

// -> {size:[w,h,d], get(x,y,z) -> 'name[props]' | null}
async function load(buf,filename=''){
  const lower=String(filename).toLowerCase();
  const isLite=/\.litematic$/.test(lower)||(buf[0]===0x1f&&buf[1]===0x8b&&/litematic/.test(lower));
  if(isLite||/\.litematic$/.test(lower)){const s=readLitematic(buf);return{size:s.size,get:(x,y,z)=>{const k=s.get(x,y,z);return k?strip(k):null}}}
  let sch;
  try{sch=await require('prismarine-schematic').Schematic.read(buf)}
  catch(e){
    // extension galat ho to litematic try karo
    try{const s=readLitematic(buf);return{size:s.size,get:(x,y,z)=>{const k=s.get(x,y,z);return k?strip(k):null}}}catch{}
    throw Error('Schematic padh nahi paya: '+e.message)}
  const a=sch.start(),b=sch.end(),size=[b.x-a.x+1,b.y-a.y+1,b.z-a.z+1];
  return{size,get:(x,y,z)=>{const k=sch.getBlock(new Vec3(a.x+x,a.y+y,a.z+z));
    if(!k||AIR.test(k.name))return null;
    const p=Object.entries(k.getProperties()).map(e=>e.join('=')).join(',');return k.name+(p?'['+p+']':'')}};
}

const LATE=/torch|door|button|lever|sign|banner|rail|carpet|ladder|vine|flower|sapling|redstone|repeater|comparator|pressure|bed$|lantern|water|lava|sand$|gravel|powder|head$|skull|pot$|fern|grass$/;
const isLate=n=>LATE.test(parseKey(n).name);

// Command mode: row-merged /fill runs, layer by layer
function compileRuns(s){
  const [W,H,D]=s.size;
  if(W*H*D>2e7)throw Error('Schematic bahut badi hai (limit 2 crore blocks)');
  const layers=[],late=[];let blocks=0;
  for(let y=0;y<H;y++){const cmds=[];
    for(let z=0;z<D;z++){let run=null;
      for(let x=0;x<=W;x++){const key=x<W?s.get(x,y,z):null;if(key)blocks++;
        if(run&&run.key===key){run.x2=x;continue}
        if(run)(isLate(run.key)?late:cmds).push(run);
        run=key?{key,x1:x,x2:x,y,z}:null}}
    layers.push({name:'Layer '+(y+1),cmds})}
  if(late.length)layers.push({name:'Details (door, torch, paani...)',cmds:late});
  return{layers:layers.filter(l=>l.cmds.length),blocks};
}

// Hand mode: single block list. Order: layer (y) -> normal blocks, then "late" blocks of that layer
function blockList(s){
  const [W,H,D]=s.size,layers=[];let total=0;
  for(let y=0;y<H;y++){const a=[],b=[];
    for(let z=0;z<D;z++)for(let x=0;x<W;x++){const k=s.get(x,y,z);if(!k)continue;
      const {name,props}=parseKey(k);
      if(props.half==='upper'&&/door|tall_|large_fern|sunflower|lilac|rose_bush|peony/.test(name))continue;   // upper half apne aap banta hai
      if(props.part==='head'&&/_bed$/.test(name))continue;
      const o={x,y,z,key:k,name,props};(isLate(k)?b:a).push(o);total++}
    if(a.length)layers.push({name:'Layer '+(y+1),blocks:a});
    if(b.length)layers.push({name:'Layer '+(y+1)+' details',blocks:b})}
  return{layers,total};
}

// block name -> item name (null = hand se nahi ban sakta: paani, aag, portal...)
const SPECIAL={wall_torch:'torch',soul_wall_torch:'soul_torch',redstone_wall_torch:'redstone_torch',redstone_wire:'redstone',tripwire:'string',
  kelp_plant:'kelp',carrots:'carrot',potatoes:'potato',beetroots:'beetroot_seeds',wheat:'wheat_seeds',melon_stem:'melon_seeds',pumpkin_stem:'pumpkin_seeds',
  sweet_berry_bush:'sweet_berries',cocoa:'cocoa_beans',bamboo_sapling:'bamboo',big_dripleaf_stem:'big_dripleaf',cave_vines:'glow_berries',cave_vines_plant:'glow_berries',
  weeping_vines_plant:'weeping_vines',twisting_vines_plant:'twisting_vines',water_cauldron:'cauldron',lava_cauldron:'cauldron',powder_snow_cauldron:'cauldron',
  water:null,lava:null,fire:null,soul_fire:null,bubble_column:null,nether_portal:null,end_portal:null,end_gateway:null,moving_piston:null,piston_head:null,frosted_ice:null,
  structure_void:null,light:null,barrier:null,tall_seagrass:'seagrass',attached_melon_stem:'melon_seeds',attached_pumpkin_stem:'pumpkin_seeds'};
function itemFor(reg,name){
  if(name in SPECIAL)return SPECIAL[name];
  let n=name.replace(/^(.*)_wall_(sign|hanging_sign|banner|head|skull)$/,'$1_$2');
  if(/^potted_/.test(n))n='flower_pot';
  if(reg.itemsByName[n])return n;
  const b=reg.blocksByName[name];
  if(b&&b.drops&&b.drops.length){const it=reg.items[b.drops[0]];if(it)return it.name}
  return null;
}
// Survival: jo block seedha nahi milta uska nazdeeki obtainable badlav
const SURV_SUB={stone:'cobblestone',grass_block:'dirt',dirt_path:'dirt',farmland:'dirt',podzol:'dirt',mycelium:'dirt',coarse_dirt:'dirt',rooted_dirt:'dirt',
  infested_stone:'cobblestone',budding_amethyst:null,spawner:null,bedrock:null,command_block:null,deepslate:'cobbled_deepslate',
  stone_bricks:'stone_bricks',mossy_cobblestone:'cobblestone'};
function survivalItem(reg,name){const it=itemFor(reg,name);if(!it)return null;return it in SURV_SUB?SURV_SUB[it]:it}

module.exports={load,compileRuns,blockList,itemFor,survivalItem,parseKey,isLate,strip};
};

// ===== agent =====
__mods['agent']=(module,exports)=>{
// Ek bot = ek Agent: connect + auto-rejoin, safety (mob/paani/lava/fansna), fast pathfinding, memory
const mineflayer=require('mineflayer');
const {pathfinder,Movements,goals}=require('mineflayer-pathfinder');
const {Vec3}=require('vec3');
const login=__load('login');
const {Memory}=__load('memory');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const HOSTILE=/^(zombie|zombie_villager|husk|drowned|skeleton|stray|wither_skeleton|bogged|creeper|spider|cave_spider|witch|pillager|vindicator|evoker|ravager|phantom|slime|magma_cube|blaze|ghast|hoglin|zoglin|silverfish|endermite|guardian|vex|breeze)$/;
const BAD_FOOD=new Set(['rotten_flesh','spider_eye','pufferfish','poisonous_potato','chorus_fruit','suspicious_stew']);

class Agent{
  constructor({idx,name,role,S,dataDir,log,onChange}){
    Object.assign(this,{idx,name,role,S,dataDir,onChange:onChange||(()=>{})});
    this._log=log;this.mem=new Memory(dataDir,name);
    this.status='offline';this.task='-';this.bot=null;this.stopped=true;this.tries=0;this.emergency=false;this.gen=0;this.ready=false;this.joins=0;
  }
  log(m){this._log(this.name+': '+m)}
  setTask(t){this.task=t}
  get alive(){return !!this.bot&&!this.stopped&&this.ready}
  get gm(){return this.bot&&this.bot.game?this.bot.game.gameMode:null}
  get pos(){return this.bot&&this.bot.entity?this.bot.entity.position:null}

  // ---------- connect / auto-rejoin ----------
  async start(){this.stopped=false;this.tries=0;return this._connect()}
  stop(){this.stopped=true;this.ready=false;clearTimeout(this.rt);this._end();this.status='offline';this.task='-'}
  _end(){this.gen++;clearInterval(this.sv);try{this.bot&&this.bot.removeAllListeners();this.bot&&this.bot.quit()}catch{}this.bot=null;this.ready=false}
  _connect(){return new Promise(resolve=>{
    if(this.stopped)return resolve(false);
    const S=this.S,gen=++this.gen;this.status='joining';this.ready=false;this.onChange();
    const acc=S.accounts&&S.accounts[this.idx];
    const opts={host:S.host,port:S.port,username:S.auth==='microsoft'?(acc||'player'+this.idx):this.name,auth:S.auth==='microsoft'?'microsoft':'offline',
      version:S.version||false,viewDistance:S.viewDistance||'short',hideErrors:true,checkTimeoutInterval:60000};
    if(S.auth==='microsoft'){opts.profilesFolder=require('path').join(this.dataDir,'auth',String(this.idx));
      opts.onMsaCode=c=>this.log('MICROSOFT LOGIN: '+(c.verification_uri||'https://microsoft.com/link')+' kholo, code: '+c.user_code)}
    let bot;try{bot=mineflayer.createBot(opts)}catch(e){this.log('createBot: '+e.message);this._retry(gen);return resolve(false)}
    this.bot=bot;let done=false;const fin=v=>{if(!done){done=true;resolve(v)}};
    bot.loadPlugin(pathfinder);
    const t=setTimeout(()=>{if(!this.ready&&gen===this.gen){this.log('join timeout');try{bot.end()}catch{}}},S.auth==='microsoft'?240000:45000);
    bot.on('error',e=>this.log('error: '+e.message));
    bot.on('kicked',r=>{const s=typeof r==='string'?r:JSON.stringify(r);this.lastKick=login.plainText(s).slice(0,120);this.log('kicked: '+this.lastKick);
      if(/banned|whitelist/i.test(this.lastKick)){this.stopped=true;this.status='banned'}});
    bot.on('end',()=>{clearTimeout(t);if(gen!==this.gen)return;clearInterval(this.sv);this.ready=false;
      if(this.status!=='banned')this.status='offline';this.onChange();fin(false);this._retry(gen)});
    bot.once('spawn',async()=>{
      try{
        this.auth=login.attach(bot,{password:S.password,email:S.email,guiLogin:S.guiLogin,log:m=>this.log(m),alive:()=>gen===this.gen&&!this.stopped});
        this._setupMove();await sleep(3000);
        if(gen!==this.gen)return;
        this.auth.probe();await sleep(1500);
        try{await Promise.race([bot.waitForChunksToLoad(),sleep(8000)])}catch{}
        clearTimeout(t);this.ready=true;this.status='ready';this.tries=0;this.joins++;this.spawnPos=bot.entity.position.clone();
        if(!this.mem.d.spawn)this.mem.d.spawn=[Math.floor(this.spawnPos.x),Math.floor(this.spawnPos.y),Math.floor(this.spawnPos.z)];
        this.mem.save();this._safety(gen);this.log('ready ('+this.gm+')');this.onChange();fin(true);
        if(this.onReady)this.onReady(this)
      }catch(e){this.log('spawn: '+e.message);fin(false)}});
    bot.on('death',()=>{const p=bot.entity&&bot.entity.position;this.mem.d.deaths.push({at:p?[p.x|0,p.y|0,p.z|0]:null,t:Date.now()});this.mem.d.deaths=this.mem.d.deaths.slice(-10);this.mem.stat('deaths');this.log('mar gaya')});
  })}
  _retry(gen){
    if(this.stopped)return;
    clearTimeout(this.rt);const wait=Math.min(60000,4000*2**Math.min(this.tries++,4))+Math.random()*1500;
    this.status='reconnecting';this.onChange();this.log('dobara join '+Math.round(wait/1000)+'s me');
    this.rt=setTimeout(()=>{if(!this.stopped&&!this.ready)this._connect()},wait)}

  // ---------- movement ----------
  _setupMove(){
    const bot=this.bot,reg=bot.registry||require('minecraft-data')(bot.version),mv=new Movements(bot);
    mv.allowSprinting=true;mv.allowParkour=true;mv.canDig=true;mv.allowFreeMotion=true;
    try{for(const n of['lava','fire','cobweb','sweet_berry_bush','magma_block','cactus','powder_snow'])if(reg.blocksByName[n])mv.blocksToAvoid.add(reg.blocksByName[n].id)}catch{}
    const sc=['dirt','cobblestone','netherrack','cobbled_deepslate','stone'].map(n=>reg.itemsByName[n]&&reg.itemsByName[n].id).filter(Boolean);
    mv.scafoldingBlocks=sc;mv.scaffoldingBlocks=sc;
    bot.pathfinder.setMovements(mv);bot.pathfinder.thinkTimeout=3000;bot.pathfinder.tickTimeout=35;
    this.mv=mv;this.reg=reg;
  }
  async calm(){while(this.emergency&&this.alive)await sleep(200)}
  // p: Vec3 | {x,y,z}. true agar pahunch gaya. Atakne par khud nikalta hai.
  async goto(p,range=2,tmo=40000){
    const bot=this.bot;if(!bot||!bot.pathfinder)return false;await this.calm();
    const goal=new goals.GoalNear(p.x,p.y,p.z,range);let stuckAt=bot.entity.position.clone(),stuckT=Date.now(),res=false;
    const watch=setInterval(()=>{if(!this.bot)return;const q=bot.entity.position;
      if(q.distanceTo(stuckAt)>1.2){stuckAt=q.clone();stuckT=Date.now()}
      else if(Date.now()-stuckT>6000){stuckT=Date.now();bot.pathfinder.stop();this.mem.stat('rescues');bot.setControlState('jump',true);setTimeout(()=>bot.setControlState('jump',false),400)}},1000);
    try{
      res=await Promise.race([bot.pathfinder.goto(goal).then(()=>true),sleep(tmo).then(()=>{bot.pathfinder.stop();return false})]);
    }catch(e){res=false}finally{clearInterval(watch)}
    return res}
  dist(p){const q=this.pos;return q?q.distanceTo(new Vec3(p.x,p.y,p.z)):1e9}
  async fly(p){ // creative: seedha ud ke jao
    const bot=this.bot;try{if(!bot.creative.flying)bot.creative.startFlying();await Promise.race([bot.creative.flyTo(new Vec3(p.x,p.y,p.z)),sleep(15000)]);return true}catch{return false}}

  // ---------- safety loop ----------
  _safety(gen){
    clearInterval(this.sv);let last=0;
    this.sv=setInterval(()=>{const bot=this.bot;if(!bot||!bot.entity||gen!==this.gen||this.emergency)return;
      try{
        const gm=this.gm;if(gm==='spectator')return;
        const feet=bot.blockAt(bot.entity.position.floored()),head=bot.blockAt(bot.entity.position.offset(0,1.5,0).floored());
        const inLava=feet&&/lava/.test(feet.name),inWater=(feet&&feet.name==='water')&&head&&head.name==='water';
        if(inLava)return this._emerg('lava',()=>this.escapeFluid('lava'));
        if(inWater&&gm!=='creative')return this._emerg('paani',()=>this.escapeFluid('water'));
        if(gm==='creative'||bot.game.difficulty==='peaceful')return;
        // khana
        if(bot.food<=14&&Date.now()-last>4000){const f=bot.inventory.items().find(i=>this.reg.foods[i.type]&&!BAD_FOOD.has(i.name));if(f){last=Date.now();this._emerg('khana',async()=>{await bot.equip(f,'hand');await bot.consume()})}}
        // mobs
        if(this.S.fight===false)return;
        const m=this.nearestHostile(this.role==='builder'?5:7);
        if(m)this._emerg('mob',()=>this.fight(m));
      }catch{}},400)}
  async _emerg(kind,fn){
    if(this.emergency)return;this.emergency=true;const old=this.task;this.setTask('⚠ '+kind);
    try{this.bot.pathfinder.stop();await fn()}catch(e){this.log(kind+': '+e.message)}
    finally{this.emergency=false;this.setTask(old);try{this.bot.clearControlStates()}catch{}}}
  nearestHostile(r){let best=null,bd=r;for(const e of Object.values(this.bot.entities)){
    if(!e||e===this.bot.entity||!e.position||e.isValid===false)continue;
    if(!(e.type==='hostile'||HOSTILE.test(e.name||'')))continue;
    const d=e.position.distanceTo(this.bot.entity.position);if(d<bd){bd=d;best=e}}return best}
  async escapeFluid(kind){
    const bot=this.bot,reg=this.reg;this.mem.stat('rescues');
    for(let k=0;k<6;k++){
      const feet=bot.blockAt(bot.entity.position.floored());if(!feet||!/water|lava/.test(feet.name)){bot.clearControlStates();return}
      const land=bot.findBlock({matching:b=>b.boundingBox==='block'&&!/lava|water|magma/.test(b.name),maxDistance:10,
        useExtraInfo:b=>{const a=bot.blockAt(b.position.offset(0,1,0)),c=bot.blockAt(b.position.offset(0,2,0));return a&&c&&a.boundingBox==='empty'&&c.boundingBox==='empty'&&a.name!=='lava'}});
      bot.setControlState('jump',true);
      if(land){const t=land.position.offset(0.5,1,0.5);await bot.lookAt(t,true);bot.setControlState('forward',true);bot.setControlState('sprint',true);
        await Promise.race([this.goto(t,1,4000),sleep(2500)])}
      else{bot.setControlState('forward',true);await sleep(1200)}}
    bot.clearControlStates()}
  async fight(m){
    const bot=this.bot;const sw=bot.inventory.items().filter(i=>/_sword$|_axe$/.test(i.name)).sort((a,b)=>(/sword/.test(b.name)?1:0)-(/sword/.test(a.name)?1:0)||b.name.localeCompare(a.name))[0];
    if(sw)try{await bot.equip(sw,'hand')}catch{}
    const t0=Date.now();let lastHit=0;
    while(this.alive&&m.isValid!==false&&Date.now()-t0<20000){
      const d=m.position.distanceTo(bot.entity.position);
      if(d>16)break;
      if(bot.health<=6&&!bot.inventory.items().some(i=>this.reg.foods[i.type])){ // bhaag jao
        bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalFollow(m,14)),true);await sleep(800);continue}
      if(m.name==='creeper'&&d<5){bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalFollow(m,9)),true);await sleep(500);
        if(d>4&&Date.now()-lastHit>900){lastHit=Date.now();bot.pathfinder.setGoal(null)}continue}
      if(d>3){bot.pathfinder.setGoal(new goals.GoalFollow(m,2),true);await sleep(150);continue}
      bot.pathfinder.setGoal(null);
      if(Date.now()-lastHit>550){lastHit=Date.now();try{await bot.lookAt(m.position.offset(0,m.height*0.8||1,0),true);bot.attack(m)}catch{}}
      await sleep(80)}
    bot.pathfinder.setGoal(null);
    if(m.isValid===false)this.mem.stat('kills')}

  // ---------- inventory ----------
  cnt(name){const f=this._family(name);return this.bot.inventory.items().reduce((n,i)=>f(i.name)?n+i.count:n,0)}
  _family(name){if(name==='log')return n=>/_log$|_stem$/.test(n)&&!/stripped/.test(n);if(name==='planks')return n=>/_planks$/.test(n);return n=>n===name}
  invSummary(){const o={};for(const i of this.bot.inventory.items())o[i.name]=(o[i.name]||0)+i.count;return o}
  freeSlots(){return this.bot.inventory.emptySlotCount()}
}
module.exports={Agent,sleep,HOSTILE};
};

// ===== skills =====
__mods['skills']=(module,exports)=>{
// Agent ke skills: gather / craft / smelt / chest / hand se block lagana
const {Vec3}=require('vec3');
const {goals}=require('mineflayer-pathfinder');
const {Agent,sleep}=__load('agent');
const TIERS=['wooden','golden','stone','iron','diamond','netherite'];
const RAW=/^(cobblestone|cobbled_deepslate|dirt|sand|red_sand|gravel|coal|charcoal|raw_iron|raw_copper|raw_gold|diamond|redstone|lapis_lazuli|emerald|clay_ball|flint|netherrack|obsidian|quartz|amethyst_shard|.*_log|.*_stem|bone|string|gunpowder|slime_ball|ink_sac|sugar_cane|wheat|kelp)$/;
const SMELT={iron_ingot:['raw_iron','iron_ore'],copper_ingot:['raw_copper','copper_ore'],gold_ingot:['raw_gold','gold_ore'],glass:['sand','red_sand'],stone:['cobblestone'],
  smooth_stone:['stone'],bricks:null,charcoal:['log'],terracotta:['clay'],deepslate:['cobbled_deepslate'],cooked_beef:['beef'],cooked_porkchop:['porkchop']};
const ORE_Y={coal:45,iron:16,raw_iron:16,raw_copper:45,raw_gold:-16,diamond:-58,redstone:-58,lapis_lazuli:0,emerald:100,quartz:0};
const P=Agent.prototype;
const ZERO=new Vec3(0,0,0);

// ---------- block khojna / todna ----------
P.sourceBlocks=function(item){
  const reg=this.reg;this._src=this._src||{};if(this._src[item])return this._src[item];
  let names;
  if(item==='log')names=Object.keys(reg.blocksByName).filter(n=>/_log$/.test(n)&&!/stripped/.test(n));
  else{const id=reg.itemsByName[item]&&reg.itemsByName[item].id;
    names=Object.values(reg.blocks).filter(b=>b.drops&&b.drops.includes(id)&&!/^(infested|.*_leaves|.*_ore_.*)/.test(b.name)).map(b=>b.name);
    if(item==='cobblestone')names=['stone','cobblestone'];
    if(item==='cobbled_deepslate')names=['deepslate','cobbled_deepslate'];
    if(item==='sand')names=['sand','red_sand'].slice(0,1);
    names=names.filter(n=>!/^(air|fire|water|lava)$/.test(n))}
  return this._src[item]=names;
};
P.findBlockFor=function(item,maxDist=48){
  const bot=this.bot,names=this.sourceBlocks(item);if(!names.length)return null;
  const ids=names.map(n=>this.reg.blocksByName[n]&&this.reg.blocksByName[n].id).filter(x=>x!=null);
  const bad=new Set(this.mem.d.bad.map(b=>b.join(',')));
  // memory me pehle dekho
  for(const sp of this.mem.spotsFor(item,[bot.entity.position.x,bot.entity.position.y,bot.entity.position.z]).slice(0,3)){
    const b=bot.blockAt(new Vec3(sp[0],sp[1],sp[2]));
    if(b&&ids.includes(b.type)&&!bad.has(sp.join(',')))return b;if(b&&!ids.includes(b.type))this.mem.forget(item,sp)}
  const b=bot.findBlock({matching:ids,maxDistance:maxDist,count:1,useExtraInfo:b=>!bad.has([b.position.x,b.position.y,b.position.z].join(','))&&!this._nearLava(b.position)});
  if(b)this.mem.remember(item,[b.position.x,b.position.y,b.position.z]);
  return b;
};
P._nearLava=function(p){for(const d of[[0,1,0],[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]]){const b=this.bot.blockAt(p.offset(...d));if(b&&/lava/.test(b.name))return true}return false};
P.toolFor=async function(block){   // sahi tool equip; false = tool chahiye jo nahi hai
  const bot=this.bot;
  if(block.harvestTools){const ok=Object.keys(block.harvestTools).map(Number);
    let have=bot.inventory.items().filter(i=>ok.includes(i.type));
    if(!have.length){
      const opts=ok.map(id=>this.reg.items[id]&&this.reg.items[id].name).filter(Boolean).sort((a,b)=>TIERS.indexOf(a.split('_')[0])-TIERS.indexOf(b.split('_')[0]));
      const pick=opts.find(n=>!/golden|netherite/.test(n))||opts[0];
      this.setTask('tool banata: '+pick);if(!pick||!(await this.obtain(pick,1)))return false;
      have=bot.inventory.items().filter(i=>ok.includes(i.type))}
    if(have.length)try{await bot.equip(have[0],'hand')}catch{}
    return true}
  try{const t=bot.pathfinder.bestHarvestTool(block);if(t)await bot.equip(t,'hand')}catch{}
  return true};
P.mine=async function(block){   // ek block todo aur drop uthao. true = toota
  const bot=this.bot;
  if(!(await this.goto(block.position,3,25000)))return false;
  const b=bot.blockAt(block.position);if(!b||b.type!==block.type)return true;
  if(!(await this.toolFor(b)))return false;
  try{await bot.dig(b);this.mem.stat('mined')}catch(e){this.mem.addBad([b.position.x,b.position.y,b.position.z]);return false}
  await sleep(150);
  if(this.dist(block.position)>1.5)await this.goto(block.position,1,6000);   // drop uthane
  return true};
P.explore=async function(item){
  const bot=this.bot,p=bot.entity.position,ore=ORE_Y[item],depth=ore!==undefined&&!/log|dirt|sand|cobble/.test(item);
  this.setTask('khoj raha: '+item);
  if(depth&&Math.abs(p.y-ore)>6){   // ore ki unchai tak khodna
    const ok=await this.goto(new Vec3(p.x+(Math.random()*8-4),ore,p.z+(Math.random()*8-4)),2,60000);if(ok)return true}
  for(let k=0;k<8;k++){const a=Math.random()*Math.PI*2,r=30+Math.random()*40,t=[p.x+Math.cos(a)*r,p.y,p.z+Math.sin(a)*r];
    if(this.mem.wasExplored(t)&&k<6)continue;
    this.mem.markExplored(t);const y=depth?p.y:(bot.blockAt(new Vec3(t[0],p.y,t[2]))?p.y:p.y);
    if(await this.goto(new Vec3(t[0],y,t[2]),6,45000))return true}
  return false};
// n item jama karo (sirf raw gather, recipe nahi)
P.gatherRaw=async function(item,n){
  let fails=0;this.setTask(`${item} ${this.cnt(item)}/${n}`);
  while(this.alive&&this.cnt(item)<n&&fails<8){
    await this.calm();
    if(this.freeSlots()<2){this.log('inventory bhar gaya');return false}
    const b=this.findBlockFor(item);
    if(!b){fails++;await this.explore(item);continue}
    if(await this.mine(b))fails=0;else fails++;
    this.setTask(`${item} ${this.cnt(item)}/${n}`)}
  return this.cnt(item)>=n};

// ---------- recipe / crafting / smelting ----------
P.recipeOf=function(name){const id=this.reg.itemsByName[name]&&this.reg.itemsByName[name].id;return id!=null&&(this.reg.recipes[id]||[])[0]?id:null};
P.ensurePlaced=async function(itemName,blockName){  // table / furnace / chest: paas me dhundo ya rakho
  const bot=this.bot,bid=this.reg.blocksByName[blockName].id;
  let b=bot.findBlock({matching:bid,maxDistance:16});
  if(b){if(this.dist(b.position)>3.5)await this.goto(b.position,2,20000);return b}
  if(!(await this.obtain(itemName,1)))return null;
  const it=bot.inventory.items().find(i=>i.name===itemName);if(!it)return null;
  const spot=await this.placeNear(it);return spot};
P.placeNear=async function(item){
  const bot=this.bot,base=bot.entity.position.floored();
  for(const [dx,dz] of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[2,0],[0,2]]){
    const ref=bot.blockAt(base.offset(dx,-1,dz)),at=bot.blockAt(base.offset(dx,0,dz)),up=bot.blockAt(base.offset(dx,1,dz));
    if(ref&&ref.boundingBox==='block'&&at&&at.name==='air'&&up&&up.name==='air'){
      try{await bot.equip(item,'hand');await bot.placeBlock(ref,new Vec3(0,1,0));await sleep(250);return bot.blockAt(base.offset(dx,0,dz))}catch(e){}}}
  return null};
P.pickRecipe=function(id,table){
  const bot=this.bot,ok=bot.recipesFor(id,null,1,table||null);if(ok.length)return{r:ok[0],ready:true};
  const all=bot.recipesAll(id,null,table||true);if(!all.length)return null;
  // jiske ingredients sabse zyada inventory me hon
  const score=r=>r.delta.filter(d=>d.count<0).reduce((s,d)=>s+Math.min(this.bot.inventory.count(d.id),-d.count),0);
  all.sort((a,b)=>score(b)-score(a));return{r:all[0],ready:false}};
P.craftItem=async function(name,n,depth){
  const bot=this.bot,id=this.reg.itemsByName[name].id;
  for(let guard=0;guard<4&&this.cnt(name)<n;guard++){
    let pr=this.pickRecipe(id,null);if(!pr)return false;
    let table=null;
    if(pr.r.requiresTable){table=await this.ensurePlaced('crafting_table','crafting_table');if(!table)return false;
      pr=this.pickRecipe(id,table);if(!pr)return false}
    const per=pr.r.result.count||1,times=Math.max(1,Math.ceil((n-this.cnt(name))/per));
    if(!pr.ready){   // ingredient pehle banao
      for(const d of pr.r.delta.filter(d=>d.count<0)){const nm=this.reg.items[d.id].name,need=-d.count*times;
        if(this.bot.inventory.count(d.id)<need&&!(await this.obtain(/_planks$/.test(nm)?'planks':/_log$/.test(nm)?'log':nm,need,depth+1)))return false}
      pr=this.pickRecipe(id,table);if(!pr||!pr.ready)return false}
    try{this.setTask('craft: '+name);await bot.craft(pr.r,times,table);this.mem.stat('crafted',times)}catch(e){this.log('craft '+name+': '+e.message);return false}}
  return this.cnt(name)>=n};
P.smeltItem=async function(name,n,depth){
  const bot=this.bot,srcs=SMELT[name];if(!srcs)return false;
  let src=srcs.find(s=>s==='log'||this.reg.itemsByName[s]);if(!src)return false;
  const have=srcs.find(s=>this.cnt(s)>0);if(have)src=have;
  if(!(await this.obtain(src,n,depth+1)))return false;
  const fuelName=this.cnt('coal')?'coal':this.cnt('charcoal')?'charcoal':null;let fuel=fuelName,per=8;
  if(!fuel){if(this.cnt('log')>n+2||this.cnt('planks')>n+2){fuel=this.cnt('planks')>n+2?bot.inventory.items().find(i=>/_planks$/.test(i.name)).name:bot.inventory.items().find(i=>/_log$/.test(i.name)).name;per=1.5}
    else if(await this.obtain('coal',Math.ceil(n/8),depth+1)){fuel='coal'}else return false}
  const fb=await this.ensurePlaced('furnace','furnace');if(!fb)return false;
  let f;try{f=await bot.openFurnace(fb)}catch(e){this.log('furnace: '+e.message);return false}
  try{
    const srcItem=bot.inventory.items().find(i=>i.name===src||(src==='log'&&/_log$/.test(i.name)));
    await f.putFuel(this.reg.itemsByName[fuel].id,null,Math.min(this.cnt(fuel),Math.ceil(n/per)+1));
    await f.putInput(srcItem.type,null,Math.min(n,srcItem.count));
    this.setTask('pak raha: '+name);const t0=Date.now();let got=0;
    while(got<n&&Date.now()-t0<n*11000+20000&&this.alive){await sleep(2000);const o=f.outputItem();if(o){try{const it=await f.takeOutput();got+=it?it.count:0}catch{}}}
  }catch(e){this.log('smelt: '+e.message)}finally{try{f.close()}catch{}}
  return this.cnt(name)>=n};
// koi bhi item banao/ jama karo (recipe, smelt, ya khodo). true = ho gaya
P.obtain=async function(name,n,depth=0){
  if(!this.alive||depth>6)return false;
  const generic=name==='log'||name==='planks';
  if(!generic&&!this.reg.itemsByName[name]){this.log('item nahi pata: '+name);return false}
  if(this.cnt(name)>=n)return true;
  this._visit=this._visit||new Set();if(this._visit.has(name))return false;this._visit.add(name);
  try{
    if(name==='log')return await this.gatherRaw('log',n);
    if(name==='planks'){const lg=this.bot.inventory.items().find(i=>/_log$/.test(i.name));
      if(!lg&&!(await this.gatherRaw('log',Math.ceil(n/4))))return false;
      const l2=this.bot.inventory.items().find(i=>/_log$/.test(i.name));if(!l2)return false;
      return await this.craftItem(l2.name.replace('_log','_planks'),n,depth)}
    if(SMELT[name]&&!(RAW.test(name)&&this.sourceBlocks(name).length&&name!=='stone'&&name!=='glass'))return await this.smeltItem(name,n,depth);
    if(RAW.test(name)||!this.recipeOf(name)){
      if(this.sourceBlocks(name).length)return await this.gatherRaw(name,n);
      if(SMELT[name])return await this.smeltItem(name,n,depth);return false}
    // stone block (cobble nahi) = smelt; baaki recipe
    return await this.craftItem(name,n,depth)
  }finally{this._visit.delete(name)}
};

// ---------- chest / depot ----------
P.openChest=async function(pos){
  const b=this.bot.blockAt(new Vec3(pos[0],pos[1],pos[2]));if(!b||!/chest|barrel/.test(b.name))return null;
  if(this.dist(b.position)>3.5&&!(await this.goto(b.position,2,25000)))return null;
  try{return await this.bot.openContainer(b)}catch(e){this.log('chest: '+e.message);return null}};
P.deposit=async function(pos,names){   // names: [item,...] sab ya list; keep: {name:n} inventory me chhodo
  const c=await this.openChest(pos);if(!c)return null;const out={};
  try{for(const it of this.bot.inventory.items()){
      if(names&&!names.some(x=>this._family(x)(it.name)))continue;
      if(/_pickaxe$|_axe$|_shovel$|_sword$|_hoe$/.test(it.name)||this.reg.foods[it.type]||it.name==='crafting_table'||it.name==='furnace'||it.name==='chest')continue;
      try{await c.deposit(it.type,null,it.count);out[it.name]=(out[it.name]||0)+it.count}catch{break}}
    return{stock:this._stock(c),moved:out}
  }finally{try{c.close()}catch{}}};
P._stock=function(c){const o={};for(const i of c.containerItems())o[i.name]=(o[i.name]||0)+i.count;return o};
P.withdraw=async function(pos,name,n){   // return {got, stock}
  const c=await this.openChest(pos);if(!c)return null;let got=0;
  try{const f=this._family(name);
    for(const it of c.containerItems()){if(got>=n)break;if(!f(it.name))continue;const take=Math.min(it.count,n-got);
      try{await c.withdraw(it.type,null,take);got+=take}catch(e){break}}
    return{got,stock:this._stock(c)}
  }finally{try{c.close()}catch{}}};
P.peek=async function(pos){const c=await this.openChest(pos);if(!c)return null;try{return this._stock(c)}finally{try{c.close()}catch{}}};

// ---------- hand se block lagana ----------
const FACES=[[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,1,0]];
const FACING={north:[0,-1],south:[0,1],east:[1,0],west:[-1,0]};
P.giveCreative=async function(itemName,slot=36){   // creative: item seedha inventory me
  const bot=this.bot,id=this.reg.itemsByName[itemName]&&this.reg.itemsByName[itemName].id;if(id==null)return null;
  const have=bot.inventory.items().find(i=>i.name===itemName&&i.count>8);
  if(have)return have;
  const Item=require('prismarine-item')(this.reg);
  await bot.creative.setInventorySlot(slot+(this._slotN=((this._slotN||0)+1)%8),new Item(id,64));await sleep(60);
  return bot.inventory.items().find(i=>i.name===itemName)};
// return 'ok' | 'skip' (pehle se sahi) | 'defer' (support nahi) | 'fail'
P.placeBlockAt=async function(pos,key,item,mode){
  const bot=this.bot,{name,props}=key,P3=new Vec3(pos.x,pos.y,pos.z),cur=bot.blockAt(P3);
  if(!cur)return'defer';
  if(cur.name===name){const ok=Object.entries(props).every(([k,v])=>{const p=cur.getProperties&&cur.getProperties();return!p||!(k in p)||String(p[k])===v||!/^(facing|axis|half)$/.test(k)});if(ok)return'skip'}
  if(this.dist(P3)>4.5){const up=new Vec3(P3.x,P3.y+1,P3.z);
    if(mode==='creative'){if(!(await this.fly(up.offset(0.5,1,0.5))))await this.goto(up,3,15000)}else await this.goto(P3,3,30000)}
  if(this.dist(P3)<1.2){ // block ke andar khade ho to hato
    const o=P3.offset(2,0,0);if(mode==='creative')await this.fly(o.offset(0,2,0));else await this.goto(o,1,8000)}
  if(cur.name!=='air'&&!/^(water|lava)$/.test(cur.name)){try{await this.toolFor(cur);await bot.dig(cur)}catch{return'fail'}}
  if(item){let held=item;if(mode==='creative')held=await this.giveCreative(item);else held=bot.inventory.items().find(i=>i.name===item);
    if(!held)return'fail';try{await bot.equip(held,'hand')}catch{return'fail'}}
  // reference block: axis wale ke liye pehle usi axis ka face
  let order=FACES.map(f=>f);
  if(props.axis){const ax={x:[1,0,0],y:[0,1,0],z:[0,0,1]}[props.axis];order=[ax,ax.map(v=>-v),...order.filter(f=>!(f[0]===ax[0]&&f[1]===ax[1]&&f[2]===ax[2]))]}
  // stairs/furnace jaisi facing: bot ko facing ke ulte taraf khade hona chahiye
  const fv=props.facing&&FACING[props.facing];
  if(fv&&/stairs/.test(name)){const st=P3.offset(-fv[0]*2,0,-fv[1]*2);
    if(mode==='creative')await this.fly(st.offset(0.5,1,0.5));else await this.goto(st,1,12000)}
  for(const f of order){
    const refPos=P3.offset(-f[0],-f[1],-f[2]),ref=bot.blockAt(refPos);
    if(!ref||ref.boundingBox!=='block')continue;
    try{
      const half=props.half||props.type;
      if(bot._placeBlockWithOptions&&(half==='top'||half==='bottom')&&/stairs|slab/.test(name))await bot._placeBlockWithOptions(ref,new Vec3(f[0],f[1],f[2]),{half:half==='top'?'top':'bottom'});
      else await bot.placeBlock(ref,new Vec3(f[0],f[1],f[2]));
      this.mem.stat('placed');return'ok'}
    catch(e){if(/not.*air|Must be/.test(e.message))return'skip';continue}}
  return'defer'};
};

// ---------- builder ----------
const schem=__load('schem'),{Agent,sleep}=__load('agent');__load('skills');
const {findFlat}=__load('flat'),{AI}=__load('ai'),{rawCost,RAWRE}=__load('cost'),{stablePass}=__load('login');
const DATA=process.env.DATA_DIR||path.join(__dirname,'data'),SESSION=path.join(DATA,'session.json'),SCHEM=path.join(DATA,'schematic.bin');
fs.mkdirSync(DATA,{recursive:true});

const ai=new AI();
let S=null,P=null,agents=[],cur=null,O=[0,0,0],MODE='',need={},used={},unob=new Set(),cool=new Map(),stock=[],depot={chests:[],full:false,making:false},saveT=null,session=null,gen=0;
const reset=()=>{const lg=st?st.logs:[];st={state:'idle',mode:'',layers:[],done:0,total:0,eta:0,logs:[],bots:[],info:'',origin:null,materials:[],ai:ai.status,skipped:0,resume:null};st.logs=lg};let st;reset();
const log=m=>{st.logs.push(new Date().toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+'  '+m);st.logs=st.logs.slice(-80);console.log(m)};
const running=g=>st.state==='building'&&g===gen;

// ---------- session (restart ke baad resume) ----------
function saveSession(now){
  if(!session)return;clearTimeout(saveT);
  const w=()=>{try{session.depot=depot.chests;session.used=used;session.origin=O;session.mode=MODE;session.progress=session.progress||{};
    fs.writeFileSync(SESSION+'.tmp',JSON.stringify(session),{mode:0o600});fs.renameSync(SESSION+'.tmp',SESSION)}catch(e){console.log('session save:',e.message)}};
  if(now)w();else saveT=setTimeout(w,3000)}
function loadSession(){try{return JSON.parse(fs.readFileSync(SESSION,'utf8'))}catch{return null}}

// ---------- plan ----------
async function plan(body,{resume}={}){
  if(st.state==='building'||st.state==='joining')throw Error('Pehle Stop dabayein');
  const c=body.settings||{},[host,port]=String(c.server||'').trim().split(':');
  if(!host)throw Error('Server IP likhein');
  let buf;
  if(body.file){buf=Buffer.from(body.file,'base64');fs.writeFileSync(SCHEM,buf)}
  else if(fs.existsSync(SCHEM))buf=fs.readFileSync(SCHEM);
  if(!buf)throw Error('Schematic file chunein');
  const sch=await schem.load(buf,body.fileName||c.fileName||'');
  if(sch.size[0]*sch.size[1]*sch.size[2]>2e7)throw Error('Schematic bahut badi hai (limit 2 crore blocks)');
  const accounts=String(c.accounts||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  let count=+c.count===10?10:5;if(c.auth==='microsoft'){if(!accounts.length)throw Error('Microsoft me har bot ka email chahiye (ek line me ek)');count=Math.min(count,accounts.length)}
  ai.set(c.ai);
  const gl=c.guiLogin||{};
  reset();
  S={host,port:+port||25565,version:c.version||'',auth:c.auth==='microsoft'?'microsoft':'offline',accounts,password:c.password||'',email:c.email||'',
    guiLogin:{enabled:!!(gl.items||gl.pin||gl.slots),items:String(gl.items||'').split(',').map(s=>s.trim()).filter(Boolean),pin:gl.pin||'',slots:String(gl.slots||'').split(',').map(s=>s.trim()).filter(Boolean)},
    count,mode:['auto','command','creative','survival'].includes(c.mode)?c.mode:'auto',prefix:(c.prefix||'Builder').replace(/[^\w]/g,'').slice(0,13)||'Builder',
    delay:Math.min(1000,Math.max(20,+c.delay||60)),clear:!!c.clear,origin:c.origin||'flat',x:c.x,y:c.y,z:c.z,joinGap:+c.joinGap||4.5,size:sch.size,fight:true,viewDistance:'short'};
  P={sch,hand:schem.blockList(sch),fileName:body.fileName||c.fileName||''};
  const [w,h,d]=S.size;
  st.layers=[...(S.clear?[{name:'Jagah saaf karna',total:0}]:[]),...P.hand.layers.map(l=>({name:l.name,total:l.blocks.length}))].map(l=>({...l,done:0,status:'wait'}));
  st.total=P.hand.total;st.state='planned';
  st.info=`${w}×${h}×${d}, ${P.hand.total} blocks, ${S.count} bots, mode: ${S.mode}`;log('Plan taiyaar: '+st.info);
  if(!resume){session={settings:c,fileName:P.fileName,running:false,progress:{li:0}};used={};depot.chests=[];saveSession(true)}
}

// ---------- helpers ----------
const regOf=()=>{const a=agents.find(x=>x.reg);return a&&a.reg};
const fam=n=>x=>n==='log'?/_log$/.test(x):n==='planks'?/_planks$/.test(x):x===n;
const stockOf=n=>{const f=fam(n);let t=0;for(const s of stock)for(const k in s)if(f(k))t+=s[k];return t};
function roles(n,mode){
  if(mode!=='survival')return Array(n).fill('builder');
  if(n===10)return[...Array(5).fill('gatherer'),...Array(3).fill('builder'),...Array(2).fill('helper')];
  if(n===5)return['gatherer','gatherer','gatherer','builder','helper'];
  const g=Math.round(n*.5),b=Math.max(1,Math.round(n*.3));return Array.from({length:n},(_,i)=>i<g?'gatherer':i<g+b?'builder':'helper')}
function deficits(){ // crafted/final items jo abhi chahiye
  const out={};for(const it in need){const left=need[it]-(used[it]||0),d=left-stockOf(it);if(d>0&&!unob.has(it))out[it]=d}return out}
function rawDeficit(){
  const reg=regOf();if(!reg)return{};const out={};
  for(const [it,d] of Object.entries(deficits()))for(const [r,q] of Object.entries(rawCost(reg,it,d)))out[r]=(out[r]||0)+q;
  for(const r in out)out[r]=Math.max(0,out[r]-stockOf(r));
  return out}
function eta(){const left=st.total-st.done;if(!agents.length)return 0;
  if(MODE==='command')return Math.ceil(left*S.delay/1000/S.count+30);
  if(MODE==='creative')return Math.ceil(left*0.9/S.count+30);
  const b=agents.filter(a=>a.role==='builder').length||1,g=agents.filter(a=>a.role!=='builder').length||1;
  const raw=Object.values(rawDeficit()).reduce((a,b)=>a+b,0);return Math.ceil(left*3/b+raw*2.5/g)}
function snap(){
  st.ai=ai.status;st.eta=st.state==='building'?eta():st.eta;
  st.bots=agents.map(a=>({name:a.name,role:a.role,status:a.status,task:a.task,gm:a.gm||'',hp:a.bot&&a.bot.health!=null?Math.round(a.bot.health):null,rejoins:Math.max(0,a.joins-1),
    mem:a.mem.d.stats}));
  if(MODE==='survival'&&regOf()){const rd=rawDeficit();st.materials=Object.entries(rd).filter(e=>e[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([item,left])=>({item,left,stock:stockOf(item)}));st.unob=[...unob]}
  const s=loadSession();st.resume=st.state==='idle'&&s&&s.progress&&s.progress.li>0?{layer:s.progress.li,file:s.fileName}:null}

// ---------- origin (khali samtal jagah) ----------
async function pickOrigin(a){
  const [w,h,d]=S.size;
  if(S.origin==='coords'){const v=[S.x,S.y,S.z].map(x=>{if(x===''||x==null||!Number.isFinite(+x))throw Error('X Y Z bharein');return Math.floor(+x)});return v}
  const sp=a.pos.floored();
  if(S.origin==='spawn')return[sp.x+3,sp.y,sp.z+3];
  const bot=a.bot,y0=sp.y+14,y1=sp.y-20;
  const ground=(x,z)=>{let tree=false;
    for(let y=y0;y>=y1;y--){const b=bot.blockAt(new Vec3(x,y,z));if(!b)return null;const n=b.name;
      if(/^(air|cave_air|void_air|short_grass|grass|tall_grass|fern|snow|dead_bush|poppy|dandelion)$/.test(n))continue;
      if(/leaves|_log$|vine/.test(n)){tree=true;continue}
      if(n==='water'||n==='lava')return{y,solid:true,liquid:true,clear:true};
      if(b.boundingBox==='block')return{y,solid:true,liquid:false,clear:!tree}}
    return null};
  log('Khali samtal jagah dhundh raha hoon...');
  const opt={cx:sp.x,cz:sp.z,w,d,h,ground,maxR:48,needClear:!S.clear};
  let r=findFlat({...opt,tol:1})||findFlat({...opt,tol:3});
  if(!r){log('Samtal jagah nahi mili (chunks load nahi ya pahad/paani). Spawn ke paas banayenge.');return[sp.x+3,sp.y,sp.z+3]}
  log(`Jagah mili: ${r.x} ${r.y} ${r.z} (unchai farak ${r.flat}, spawn se ${r.r} block door)`);return[r.x,r.y,r.z]}

async function detectMode(a){
  const g=a.gm;
  if(S.mode==='command')return'command';
  if(S.mode==='survival'){if(g==='spectator')throw Error('Bot spectator me hai, survival mode nahi chalega');return'survival'}
  if(S.mode==='creative'||S.mode==='auto'){
    if(g==='creative')return'creative';
    if(S.mode==='auto'&&g==='survival')return'survival';
    a.bot.chat('/gamemode creative');for(let k=0;k<15;k++){await sleep(300);if(a.gm==='creative')return'creative'}
    throw Error(S.mode==='creative'?'Bot creative me nahi hai (server pe creative ya OP chahiye)':`Auto: gamemode "${g}" hai aur OP nahi. Mode haath se chunein`)}
  return S.mode}

// ---------- phases ----------
class Phase{
  constructor(def){this.def=def;this.queue=[];this.inflight=0;this.over=false;this.n=0;this.skip=0}
  check(){if(!this.over&&!this.queue.length&&!this.inflight)this.over=true}}
function take(ph,a){const q=ph.queue;if(!q.length)return null;
  if(q.length<2||!a.pos||q[0].at)return q.shift();
  let bi=0,bd=1e18;const n=Math.min(40,q.length),p=a.pos;
  for(let i=0;i<n;i++){const b=q[i],d=(O[0]+b.x-p.x)**2+(O[2]+b.z-p.z)**2+(O[1]+b.y-p.y)**2;if(d<bd){bd=d;bi=i}}
  return q.splice(bi,1)[0]}
function count(ph,li,skip){ph.n++;st.done++;if(skip){ph.skip++;st.skipped++}const l=st.layers[li];if(l)l.done++}

async function digAt(a,pos){
  const b=a.bot.blockAt(pos);if(!b||b.name==='air'||/water|lava/.test(b.name))return'skip';
  if(a.gm==='creative'){if(a.dist(pos)>4.5)await a.fly(pos.offset(.5,2,.5))}else if(a.dist(pos)>4.5)await a.goto(pos,3,30000);
  try{await a.toolFor(b);await a.bot.dig(b)}catch{return'fail'}return'ok'}

async function supply(a,item){
  const left=Math.max(1,(need[item]||1)-(used[item]||0)),want=Math.min(64,left);let got=0;
  for(let i=0;i<depot.chests.length&&got<1;i++){const r=await a.withdraw(depot.chests[i],item,want);if(r){got+=r.got;stock[i]=r.stock}}
  if(got>0||a.cnt(item)>0)return true;
  a.setTask('khud bana raha (grind): '+item);
  return a.obtain(item,Math.min(want,16))}

// ek block (hand mode). return 'ok'|'skip'|'defer'|'fail'|'nomat'
async function handBlock(a,ph,b,li){
  const pos=new Vec3(O[0]+b.x,O[1]+b.y,O[2]+b.z);
  if(ph.def.kind==='clear'){return digAt(a,pos)}
  const reg=a.reg,raw=schem.itemFor(reg,b.name);
  const item=MODE==='survival'?schem.survivalItem(reg,b.name):raw;
  if(!item||unob.has(item))return'nomat';
  let key=b;if(item!==b.name&&reg.blocksByName[item])key={...b,name:item};
  if(MODE==='survival'&&!a.cnt(item)){a.setTask('saman: '+item);if(!(await supply(a,item))){unob.add(item);log(`${a.name}: "${item}" nahi ban/mil raha, ye blocks skip honge`);return'nomat'}}
  a.setTask(`${b.name} @${b.x},${b.y},${b.z}`);
  return a.placeBlockAt(pos,key,item,MODE==='creative'?'creative':'survival')}

async function depositAll(a,names){
  for(let k=0;k<120&&!depot.chests.length&&st.state==='building';k++){a.setTask('depot ka intezar');await sleep(1000)}
  for(let i=0;i<depot.chests.length;i++){const r=await a.deposit(depot.chests[i],names);if(r)stock[i]=r.stock;
    const left=a.bot.inventory.items().some(it=>(!names||names.some(n=>fam(n)(it.name)))&&!/_pickaxe$|_axe$|_shovel$|_sword$|_hoe$|^crafting_table$|^furnace$|^chest$/.test(it.name)&&!a.reg.foods[it.type]);
    if(!left)return;if(i===depot.chests.length-1)depot.full=true}}
async function makeChest(a){
  if(depot.making){await sleep(2000);return}depot.making=true;
  try{a.setTask('chest bana raha');const n=depot.chests.length,base=n?depot.chests[n-1]:[O[0]-3,O[1],O[2]-3];
    await a.goto(new Vec3(base[0]+(n?3:0),base[1],base[2]),1,40000);
    if(!(await a.obtain('chest',1)))return;
    const it=a.bot.inventory.items().find(i=>i.name==='chest'),blk=it&&await a.placeNear(it);
    if(blk){depot.chests.push([blk.position.x,blk.position.y,blk.position.z]);stock.push({});depot.full=false;log('Depot chest #'+depot.chests.length+' rakha');saveSession()}
  }finally{depot.making=false}}
async function refreshStock(a){for(let i=0;i<depot.chests.length;i++){const s=await a.peek(depot.chests[i]);if(s)stock[i]=s}}

async function gatherStep(a,batchMax=64){
  const rd=rawDeficit(),names=Object.keys(rd).filter(k=>rd[k]>0&&!(cool.get(k)>Date.now())).sort((x,y)=>rd[y]-rd[x]);
  if(!names.length){a.setTask('khali (kaam nahi)');await sleep(3000);return false}
  const pick=names[(a.gIdx||0)%names.length],want=Math.min(rd[pick],pick==='log'?32:batchMax),before=a.cnt(pick);
  a.setTask(`${pick} jama (${before}/${before+want})`);
  const ok=await a.obtain(pick,before+want);
  if(!ok&&a.cnt(pick)-before<1){
    cool.set(pick,Date.now()+60000);a.log(pick+' nahi mil raha');
    const c=await ai.choose(`Gatherer ko ${pick} nahi mil raha. Bot y=${Math.round(a.pos.y)}.`,['explore_far','dig_down','other_item']);
    if(c==='dig_down')await a.goto(a.pos.offset(0,-20,0),3,60000);else await a.explore(pick);
    if(ai.enabled&&c)a.log('AI salah: '+c)}
  await depositAll(a,null);return true}

// ---------- role loops ----------
async function builderLoop(a,g){
  while(running(g)){
    if(!a.alive){a.setTask('rejoin ka intezar');await sleep(1500);continue}
    const ph=cur,li=ph&&ph.li;if(!ph||ph.over){await sleep(300);continue}
    const b=take(ph,a);
    if(!b){ph.check();if(MODE==='survival'&&!ph.over)await gatherStep(a,16);else await sleep(300);continue}
    ph.inflight++;
    try{await a.calm();const r=await handBlock(a,ph,b,li);
      if(r==='ok'||r==='skip'){count(ph,li,false);if(MODE==='survival'){const it=schem.survivalItem(a.reg,b.name);if(it&&r==='ok'){used[it]=(used[it]||0)+1;saveSession()}}}
      else if(r==='nomat')count(ph,li,true);
      else{b.tries=(b.tries||0)+1;if(b.tries<4)ph.queue.push(b);else{count(ph,li,true);log(`Block chhoda (${b.name} @${b.x},${b.y},${b.z}): support/pahunch nahi`)}}
    }catch(e){b.tries=(b.tries||0)+1;if(b.tries<4)ph.queue.push(b);else count(ph,li,true);a.log('block error: '+e.message)}
    finally{ph.inflight--;ph.check()}}}
async function gathererLoop(a,g){while(running(g)){if(!a.alive){await sleep(1500);continue}await a.calm();try{await gatherStep(a)}catch(e){a.log('gather: '+e.message);await sleep(2000)}}}
async function helperLoop(a,g){
  let lastRefresh=0;
  while(running(g)){
    if(!a.alive){await sleep(1500);continue}await a.calm();
    try{
      if(!depot.chests.length||depot.full){await makeChest(a);continue}
      if(Date.now()-lastRefresh>120000){lastRefresh=Date.now();await refreshStock(a)}
      const d=deficits(),crafted=Object.keys(d).filter(k=>!RAWRE.test(k)&&!(cool.get(k)>Date.now())).sort((x,y)=>d[y]-d[x]);
      if(!crafted.length){await gatherStep(a);continue}
      const item=crafted[0],batch=Math.min(d[item],64);a.setTask('banane: '+item+' x'+batch);
      for(const [r,q] of Object.entries(rawCost(a.reg,item,batch))){let have=a.cnt(r);for(let i=0;i<depot.chests.length&&have<q;i++){const w=await a.withdraw(depot.chests[i],r,q-have);if(w){have+=w.got;stock[i]=w.stock}}}
      const ok=await a.obtain(item,a.cnt(item)+batch);
      if(!ok){const f=(a['_f_'+item]=(a['_f_'+item]||0)+1);cool.set(item,Date.now()+90000);if(f>=3){unob.add(item);log(`"${item}" ban nahi pa raha, skip hoga`)}}
      await depositAll(a,null)
    }catch(e){a.log('helper: '+e.message);await sleep(2000)}}}
async function cmdLoop(a,g){
  while(running(g)){
    const ph=cur;if(!ph||ph.over||!a.alive||a.noop){await sleep(300);continue}
    const c=ph.queue.shift();if(!c){ph.check();await sleep(200);continue}
    ph.inflight++;
    try{const p=a.pos;
      if(Math.hypot(p.x-c.at[0],p.z-c.at[2])>40){a.bot.chat(`/tp @s ${c.at[0]} ${c.at[1]+5} ${c.at[2]}`);await sleep(1200)}
      if(!a.alive){ph.queue.push(c)}else{a.bot.chat(c.text);count(ph,ph.li,false);a.setTask(c.text.slice(0,30));session.progress.next=st.done;await sleep(S.delay)}
    }catch{ph.queue.push(c)}finally{ph.inflight--;ph.check()}}}

// ---------- run ----------
async function start({resume}={}){
  if(st.state!=='planned')throw Error('Pehle Plan banayein');
  const g=++gen;st.state='joining';log('Bots join ho rahe hain...');
  try{
    const flags=S.count;agents=[];need={};used=resume&&session.used?session.used:{};unob=new Set();cool=new Map();stock=[];
    depot.chests=resume&&session.depot?session.depot:[];depot.full=false;depot.making=false;stock=depot.chests.map(()=>({}));
    const pend=[];
    for(let i=0;i<flags;i++){
      const name=S.auth==='microsoft'?'ms'+(i+1):S.prefix+'_'+(i+1);
      const a=new Agent({idx:i,name,role:'builder',S:{...S,password:S.password||stablePass(name,S.host)},dataDir:DATA,log,onChange:()=>{}});
      agents.push(a);pend.push(a.start());if(i<flags-1)await sleep(S.joinGap*1000);if(st.state!=='joining')return}
    await Promise.race([Promise.all(pend),sleep(S.auth==='microsoft'?300000:90000)]);
    if(st.state!=='joining')return;
    const first=agents.find(a=>a.ready);if(!first)throw Error('Koi bot ready nahi hua, niche log dekhein');
    MODE=await detectMode(first);st.mode=MODE;log('Mode: '+MODE);
    const rs=roles(agents.length,MODE);let gi=0;agents.forEach((a,i)=>{a.role=rs[i];if(a.role==='gatherer')a.gIdx=gi++});
    if(MODE==='survival'){log('Roles: '+['gatherer','builder','helper'].map(r=>rs.filter(x=>x===r).length+' '+r).join(', '))}
    if(resume&&session.origin){O=session.origin;log('Resume: purani jagah '+O.join(' '))}else O=await pickOrigin(first);
    st.origin=O.join(' ');log('Banane ki jagah: '+st.origin);
    // phases
    const defs=[];let layers=[];
    if(MODE==='command'){
      const runs=schem.compileRuns(P.sch),[w,h,d]=S.size;
      if(S.clear){const cmds=[];for(let y=0;y<h;y+=16)for(let z=0;z<d;z+=32)for(let x=0;x<w;x+=32){const q=[O[0]+x,O[1]+y,O[2]+z];cmds.push({at:q,text:`/fill ${q.join(' ')} ${O[0]+Math.min(x+31,w-1)} ${O[1]+Math.min(y+15,h-1)} ${O[2]+Math.min(z+31,d-1)} air`})}defs.push({name:'Jagah saaf karna',cmds})}
      for(const l of runs.layers)defs.push({name:l.name,cmds:l.cmds.map(r=>{const at=[O[0]+r.x1,O[1]+r.y,O[2]+r.z];
        return{at,text:r.x1===r.x2?`/setblock ${at.join(' ')} ${r.key}`:`/fill ${at.join(' ')} ${O[0]+r.x2} ${at[1]} ${at[2]} ${r.key}`}})});
      st.layers=defs.map(d=>({name:d.name,total:d.cmds.length,done:0,status:'wait'}));st.total=st.layers.reduce((n,l)=>n+l.total,0);
      agents.forEach(a=>{a.onReady=ag=>{ag.bot.chat('/gamemode spectator')}});
      for(const a of agents){if(!a.ready)continue;a.bot.chat('/gamemode spectator')}
      await sleep(2500);
      for(const a of agents)if(a.ready&&a.gm!=='spectator'){a.noop=true;log(`${a.name}: OP nahi hai. Server console me likhein: op ${a.name}`)}
      if(agents.every(a=>a.noop||!a.ready))throw Error('Command mode ke liye bots ko OP chahiye');
    }else{
      if(S.clear)defs.push({name:'Jagah saaf karna',kind:'clear'});
      for(const l of P.hand.layers)defs.push({name:l.name,kind:'place',blocks:l.blocks});
      if(MODE==='survival'){const reg=first.reg;for(const l of P.hand.layers)for(const b of l.blocks){const it=schem.survivalItem(reg,b.name);if(it)need[it]=(need[it]||0)+1}
        const tot=Object.values(need).reduce((a,b)=>a+b,0);log(`Material list: ${Object.keys(need).length} type, ${tot} blocks`)}
    }
    st.state='building';session.running=true;session.progress=session.progress||{li:0};saveSession(true);
    const loops=agents.map(a=>MODE==='command'?cmdLoop(a,g):MODE==='creative'?builderLoop(a,g):a.role==='gatherer'?gathererLoop(a,g):a.role==='helper'?helperLoop(a,g):builderLoop(a,g));
    const startLi=resume&&session.progress&&session.progress.li||0;
    // jo layers pehle ho chuki unko done dikhao
    let before=0;for(let i=0;i<startLi&&i<st.layers.length;i++){st.layers[i].done=st.layers[i].total;st.layers[i].status='done';before+=st.layers[i].total}st.done=before;
    for(let li=startLi;li<defs.length&&running(g);li++){
      const def=defs[li],ph=new Phase(def);ph.li=li;st.layers[li].status='work';session.progress.li=li;saveSession();
      if(MODE==='command')ph.queue=def.cmds.slice();
      else if(def.kind==='clear'){const [w,h,d]=S.size,a0=agents.find(a=>a.ready)||first,q=[];
        for(let y=h-1;y>=0&&q.length<300000;y--)for(let z=0;z<d;z++)for(let x=0;x<w;x++){const b=a0.bot.blockAt(new Vec3(O[0]+x,O[1]+y,O[2]+z));if(b&&b.name!=='air'&&!/water|lava/.test(b.name))q.push({x,y,z})}
        ph.queue=q;st.layers[li].total=q.length;st.total+=q.length}
      else ph.queue=def.blocks.map(b=>({...b}));
      ph.check();cur=ph;
      while(!ph.over&&running(g))await sleep(400);
      if(running(g)){st.layers[li].status='done';if(ph.skip)log(`${def.name}: ${ph.skip} block skip hue`)}}
    if(running(g)){st.state='finished';st.eta=0;session.running=false;session.progress={li:0};saveSession(true);log('Build poora ho gaya'+(st.skipped?` (${st.skipped} block skip)`:''))}
    cur=null;agents.forEach(a=>a.stop());await Promise.allSettled(loops);
  }catch(e){if(g===gen){st.state='error';log('Error: '+e.message);agents.forEach(a=>a.stop())}}
}
function stop(){gen++;st.state='idle';cur=null;agents.forEach(a=>a.stop());if(session){session.running=false;saveSession(true)}log('Roka gaya. Dobara chalane ke liye Plan banayein (progress save hai)')}

async function resumeSession(){
  const s=loadSession();if(!s||!s.running||!fs.existsSync(SCHEM))return;
  try{log('Restart ke baad resume ho raha hai...');session=s;await plan({settings:s.settings,fileName:s.fileName},{resume:true});session=s;await start({resume:true})}
  catch(e){log('Resume fail: '+e.message)}}

// ---------- http ----------
http.createServer((req,res)=>{
  const send=(code,data,type='application/json')=>{res.writeHead(code,{'content-type':type+'; charset=utf-8'});res.end(data)};
  const pass=process.env.PANEL_PASSWORD;
  if(pass&&Buffer.from((req.headers.authorization||'').slice(6),'base64').toString().split(':').slice(1).join(':')!==pass){res.writeHead(401,{'www-authenticate':'Basic'});return res.end()}
  if(req.url==='/')return send(200,fs.readFileSync(__dirname+'/panel.html'),'text/html');
  if(req.url==='/api/status'){try{snap()}catch{}return send(200,JSON.stringify(st))}
  if(req.method!=='POST'||!/json/.test(req.headers['content-type']||''))return send(404,'{}');
  let body='';req.on('data',d=>{body+=d;if(body.length>1.4e8)req.destroy()});
  req.on('end',async()=>{try{
    const j=body?JSON.parse(body):{};
    if(req.url==='/api/plan')await plan(j);
    else if(req.url==='/api/start'){if(st.state!=='planned')throw Error('Pehle Plan banayein');start({})}
    else if(req.url==='/api/resume'){const s=loadSession();if(!s)throw Error('Koi saved session nahi');session=s;await plan({settings:s.settings,fileName:s.fileName},{resume:true});session=s;start({resume:true})}
    else if(req.url==='/api/stop')stop();
    else if(req.url==='/api/ai-test'){ai.set(j.ai);return send(200,JSON.stringify(await ai.test()))}
    else if(req.url==='/api/forget'){try{fs.unlinkSync(SESSION)}catch{}session=null}
    send(200,'{}')}catch(e){send(400,JSON.stringify({error:e.message}))}});
}).listen(process.env.PORT||3000,()=>{console.log('Panel ready :'+(process.env.PORT||3000));setTimeout(resumeSession,1500)});
process.on('uncaughtException',e=>log('Error: '+e.message));
process.on('unhandledRejection',e=>log('Error: '+(e&&e.message||e)));
