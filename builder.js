// Minecraft Builder: command (OP), creative (haath se), survival (gather+craft+build), auto
const http=require('http'),fs=require('fs'),path=require('path');
const {Vec3}=require('vec3');
const schem=require('./lib/schem'),{Agent,sleep}=require('./lib/agent');require('./lib/skills');
const {findFlat}=require('./lib/flat'),{AI}=require('./lib/ai'),{rawCost,RAWRE}=require('./lib/cost'),{stablePass}=require('./lib/login');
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
