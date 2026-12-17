// Its Bot Panel - Made by Mayank Keer
const http=require('http'),fs=require('fs'),path=require('path'),net=require('net'),crypto=require('crypto');
let DEPFIX='';
const MINMF='4.39.0';
function pkgVer(m){for(const f of[()=>require.resolve(m+'/package.json'),()=>path.join(__dirname,'node_modules',m,'package.json')]){try{return JSON.parse(fs.readFileSync(f(),'utf8')).version}catch{}}return''}
const verCmp=(a,b)=>{const x=String(a).split('.').map(n=>parseInt(n)||0),y=String(b).split('.').map(n=>parseInt(n)||0);for(let i=0;i<3;i++){const d=(x[i]||0)-(y[i]||0);if(d)return d}return 0};
(function ensureDeps(){
 // an old mineflayer cannot join the newest Minecraft versions (1.21.9+ / 26.x): upgrade it automatically, before it is loaded
 const mv=pkgVer('mineflayer');if(mv&&verCmp(mv,MINMF)<0){try{console.log('mineflayer '+mv+' is too old for new Minecraft versions - upgrading to ^'+MINMF+' ...');
  require('child_process').execSync('npm install mineflayer@^'+MINMF+' minecraft-data@latest --omit=dev --no-audit --no-fund --no-progress',{cwd:__dirname,stdio:'inherit',timeout:300000});
  DEPFIX='mineflayer '+mv+' was too old for new Minecraft versions and was upgraded automatically.'}catch(e){DEPFIX='ERR:Could not upgrade mineflayer '+mv+' ('+String(e.message).slice(0,120)+')'}}
 for(const m of['mineflayer','mineflayer-pathfinder','prismarine-schematic']){try{require.resolve(m)}catch{
 try{console.log('Missing dependency "'+m+'" - installing automatically...');require('child_process').execSync('npm install --omit=dev --no-audit --no-fund --no-progress',{cwd:__dirname,stdio:'inherit',timeout:300000});DEPFIX='Dependency "'+m+'" was missing and was installed automatically.'}catch(e){DEPFIX='ERR:Could not install "'+m+'" automatically ('+String(e.message).slice(0,120)+')'}break}}})();
const mineflayer=require('mineflayer'),os=require('os'),dnsP=require('dns').promises,{BotLogger}=require('./logger');
process.on('uncaughtException',e=>console.log('uncaught:',e.message));
process.on('unhandledRejection',e=>console.log('unhandled:',e&&e.message));
const PORT=process.env.PORT||3000,CDIR=process.env.CONFIG_DIR||__dirname,T0=Date.now(),DDIR=process.env.DATA_DIR||CDIR,DLOG=path.join(DDIR,'logs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pathfinderLib=null;try{pathfinderLib=require('mineflayer-pathfinder')}catch{console.log('mineflayer-pathfinder not installed - random roaming disabled (run npm install)')}
// ---------- JSON with comments (// and /* */ and trailing commas are allowed in config files) ----------
function parseJSONC(t){let o='',i=0,q=false;
 while(i<t.length){const c=t[i],n=t[i+1];
  if(q){o+=c;if(c==='\\'){o+=n||'';i+=2;continue}if(c==='"')q=false;i++;continue}
  if(c==='"'){q=true;o+=c;i++;continue}
  if(c==='/'&&n==='/'){while(i<t.length&&t[i]!=='\n')i++;continue}
  if(c==='/'&&n==='*'){i+=2;while(i<t.length&&!(t[i]==='*'&&t[i+1]==='/'))i++;i+=2;continue}
  o+=c;i++}
 return JSON.parse(o.replace(/,(\s*[}\]])/g,'$1'))}
// ---------- panel.json (panel-wide settings) ----------
const PDEF={title:'Its Bot Panel',password:'',passwordSalt:'',radarRange:32,maxLogLines:500,server:'ITS-FRIEND-ONLY-SMP.aternos.me:37984',
 rotation:{enabled:true,stayMinutes:60,overlapSeconds:20,groupTimes:['00:00'],groupMinutes:60,timezone:'Asia/Kolkata'}};
const isO=x=>x&&typeof x==='object'&&!Array.isArray(x);
const merge=(a,b)=>{const o={...a};for(const k in b)o[k]=isO(b[k])&&isO(a[k])?merge(a[k],b[k]):b[k];return o};
let PCFG=PDEF;function loadPanel(){try{const one=fs.existsSync(path.join(CDIR,'config.json')),o=parseJSONC(fs.readFileSync(path.join(CDIR,one?'config.json':'panel.json'),'utf8'));if(one)o.password=o.panelPassword||'';PCFG=merge(PDEF,o)}catch{PCFG=PDEF}}
loadPanel();const PASS=process.env.PANEL_PASSWORD||String(PCFG.password||'');
// ---------- per-bot config files: bot1.json, bot2.json, ... ----------
const DEFAULTS={name:'',enabled:true,host:'',port:25565,username:'',version:'',
 auth:'offline',viewDistance:'tiny',connectTimeoutSeconds:45,keepAliveTimeoutSeconds:90,hideErrors:false,autoRespawn:true,joinWaitSeconds:15,guiLogin:{enabled:false,items:[],slots:[],pin:''},
 versionAuto:{enabled:true,pingTimeoutMs:6000,tryAllVersions:true,minVersion:'1.8',maxVersion:'',preferred:[]},
 chat:{showInConsole:false,keywords:[]},
 autoEat:{enabled:true,startAt:14,preferred:[],avoid:['rotten_flesh','spider_eye','pufferfish','poisonous_potato']},
 avoidMobs:{enabled:true,distance:8},
 combat:{enabled:false,attackMobs:true,attackPlayers:false,ignorePlayers:[],range:4,cooldownMs:600,equipWeapon:true},

 joinCommands:[],joinCommandDelayMs:1500,
 skin:{url:'',command:'/skin url {url}',auto:true},
 authMe:{enabled:true,probe:true,password:'',email:'',autoRegister:true,autoLogin:true,maxLoginTries:3},
 afk:{enabled:true,minSeconds:10,maxSeconds:30,forward:true,jump:true,forwardMs:150,returnBack:true,lookAround:true,lookIntervalSeconds:5,swing:false,sneak:false},
 roam:{enabled:true,radius:100,stepMin:8,stepMax:24,pauseMinSeconds:3,pauseMaxSeconds:12,sprint:true,jump:true,canDig:false,canPlace:false,parkour:false,avoidWater:true,maxDropDown:3,thinkTimeoutMs:5000,centerX:null,centerZ:null,giveUpSeconds:25},
 autoMessage:{enabled:false,text:'',messages:[],random:false,everySeconds:300},
 discord:{webhook:'',username:'Its Bot Panel',avatarUrl:'',mentionUserId:'',playerRadius:32,mobRadius:10,moveThreshold:15,events:{}}};
let cfgs=[];const rt={};
let LSIG='';
function loadAll(){let files=[],UN=null;
 try{const cj=path.join(CDIR,'config.json');if(fs.existsSync(cj)){UN=parseJSONC(fs.readFileSync(cj,'utf8'));files=(Array.isArray(UN.usernames)?UN.usernames:[]).slice(0,3).map((u,i)=>'bot'+(i+1)+'.json')}}catch{UN=null}
 if(!UN)try{files=fs.readdirSync(CDIR).filter(f=>/^bot[\w-]*\.json$/i.test(f)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).slice(0,3)}catch{}
 const sig=files.concat(['panel.json','config.json']).map(f=>{try{return f+fs.statSync(path.join(CDIR,f)).mtimeMs}catch{return f}}).join('|');if(sig===LSIG&&cfgs.length)return;LSIG=sig;loadPanel();
 cfgs=files.map(f=>{const id=f.replace(/\.json$/i,'');let c,err='';
  try{const ix=files.indexOf(f),raw=UN?Object.assign({},UN,{username:String(UN.usernames[ix]),name:String(UN.usernames[ix])}):parseJSONC(fs.readFileSync(path.join(CDIR,f),'utf8')),fl={};if(UN){delete raw.usernames;delete raw.panelPassword}
   // simple config: on/off switches (roam, afk, autoEat, fight) and short keys are mapped onto the internal settings
   for(const k of['roam','afk','autoEat','fight','sprint','jump','avoidMobs'])if(typeof raw[k]==='boolean'){fl[k]=raw[k];delete raw[k]}
   c=merge(DEFAULTS,raw);
   if('roam'in fl)c.roam.enabled=fl.roam;if('afk'in fl)c.afk.enabled=fl.afk;if('autoEat'in fl)c.autoEat.enabled=fl.autoEat;if('fight'in fl)c.combat.enabled=fl.fight;if('sprint'in fl)c.roam.sprint=fl.sprint;if('jump'in fl)c.roam.jump=fl.jump;if('avoidMobs'in fl)c.avoidMobs.enabled=fl.avoidMobs;if(raw.fleeDistance!=null)c.avoidMobs.distance=+raw.fleeDistance||8;
   if(raw.radius!=null)c.roam.radius=+raw.radius||100;if(raw.centerX!=null)c.roam.centerX=raw.centerX;if(raw.centerZ!=null)c.roam.centerZ=raw.centerZ;
   if(raw.password!=null)c.authMe.password=String(raw.password);
   if(raw.webhook!=null)c.discord.webhook=String(raw.webhook);if(raw.message!=null){c.autoMessage.text=String(raw.message);c.autoMessage.enabled=!!raw.message}
   if(raw.messageEverySeconds!=null)c.autoMessage.everySeconds=+raw.messageEverySeconds||300;if(raw.jumpEverySeconds!=null){c.afk.minSeconds=+raw.jumpEverySeconds||10;c.afk.maxSeconds=c.afk.minSeconds+10}}catch(e){c=merge(DEFAULTS,{});err='Invalid JSON in '+f+' ('+e.message+')'}
  if(!String(c.host||'').trim()&&PCFG.server)c.host=String(PCFG.server);
  if(!err){if(!String(c.host||'').trim())err='Set "host" in '+f;else if(!String(c.username||'').trim())err='Set "username" in '+f}
  // Environment variables override files: BOT1_HOST, BOT1_PORT, BOT1_USERNAME, BOT1_VERSION, BOT1_AUTH, BOT1_PASSWORD, BOT1_WEBHOOK
  // (or global MC_HOST, MC_PORT, MC_VERSION, MC_AUTH, DISCORD_WEBHOOK for every bot)
  {const pre=id.toUpperCase().replace(/[^A-Z0-9]/g,'_')+'_',E=k=>{const v=process.env[pre+k]||process.env['MC_'+k];return v&&String(v).trim()?String(v).trim():''};
   if(E('HOST'))c.host=E('HOST');if(E('PORT'))c.port=E('PORT');if(process.env[pre+'USERNAME'])c.username=process.env[pre+'USERNAME'];if(E('VERSION'))c.version=E('VERSION');if(E('AUTH'))c.auth=E('AUTH');
   if(process.env[pre+'PASSWORD'])c.authMe.password=process.env[pre+'PASSWORD'];const wh=process.env[pre+'WEBHOOK']||process.env.DISCORD_WEBHOOK;if(wh)c.discord.webhook=wh;
   if(err.startsWith('Set ')&&String(c.host||'').trim()&&String(c.username||'').trim())err=''}
  c.id=id;c.file=f;c.err=err;c.name=c.name||id;c.port=+c.port||25565;
  // allow "host": "play.server.net:25566" and strip protocol/spaces
  let h=String(c.host||'').trim().replace(/^[a-z]+:\/\//i,'').replace(/\/+$/,'');const m=/^([^:\s]+):(\d{1,5})$/.exec(h);if(m){h=m[1];if(!c.port||c.port===25565)c.port=+m[2]}c.host=h;return c})}
loadAll();setInterval(loadAll,5000);
const R=id=>rt[id]||(rt[id]={bot:null,status:'stopped',lg:null,timers:[],want:false,cd:{},fails:0,reconnects:0});
const EXTRA=new Map();   // builder bots
const cfg=id=>cfgs.find(c=>c.id===id)||EXTRA.get(id);
// console: one logger per bot (levels, kept in RAM + logs/<bot>-console.log). The panel reads it every second.
function LG(id){const r=R(id);if(!r.lg){try{fs.mkdirSync(DLOG,{recursive:true})}catch{}r.lg=new BotLogger(null,{memoryLines:Math.max(50,+PCFG.maxLogLines||500)})}return r.lg}
const lvl=m=>/\[(discord|auth|diagnosis)\]/i.test(m)?'sys':/error|kicked|disconnect|died|uncaught|unhandled|fail|invalid|timeout|set "/i.test(m)?'err':/logged in|joined|rejoined|roam on|walking|sleeping/i.test(m)?'ok':/stopped|warn|reconnecting|retrying|disabled|microsoft/i.test(m)?'warn':'info';
function log(id,m,l){LG(id).log(l||lvl(String(m)),m)}
const DL=id=>{const r=R(id);return r.dl||(r.dl=new BotLogger(null,{memoryLines:150}))};
const HOSTILE=new Set('zombie,skeleton,creeper,spider,cave_spider,enderman,witch,pillager,vindicator,evoker,ravager,husk,drowned,stray,phantom,blaze,ghast,wither_skeleton,slime,silverfish,guardian,hoglin,piglin_brute,warden,zombie_villager,magma_cube,vex,wither'.split(','));
const fp=p=>[p.x,p.y,p.z].map(n=>Math.round(n)).join(', ');
function near(bot,f,max){let b=null,bd=max;for(const e of Object.values(bot.entities)){if(e===bot.entity||!f(e))continue;const d=e.position.distanceTo(bot.entity.position);if(d<bd){bd=d;b=e}}return b&&{e:b,d:bd}}
// ---------- Discord (per-bot webhook) ----------
const Q=[];let busy=false;
async function pump(){if(busy)return;busy=true;
 while(Q.length){const it=Q[0];
  try{const r=await fetch(it.url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(it.body)});
   if(r.status===429){const j=await r.json().catch(()=>({}));await sleep((j.retry_after||2)*1000);continue}Q.shift();if(it.id)DL(it.id).log(r.ok?'ok':'err',(r.ok?'Sent: ':'Discord refused ('+r.status+'), check the webhook URL: ')+it.text)}
  catch{if(++it.tries>40){Q.shift();if(it.id)DL(it.id).log('err','Not sent (no connection): '+it.text)}else{if(it.tries===1&&it.id)DL(it.id).log('warn','Discord not reachable, retrying: '+it.text);await sleep(15000)}}
  await sleep(1200)}
 busy=false}
function notify(id,key,text,color=0x5865f2,cool=0,sub=''){const c=cfg(id),r=R(id);if(!c)return;
 const url=String(c.discord.webhook||'').trim();if(isO(c.discord.events)&&c.discord.events[key]===false)return;if(!url){DL(id).log('warn','Webhook is not set - nothing is sent. Message: '+text);return}
 const k=key+sub,now=Date.now();if(cool&&r.cd[k]&&now-r.cd[k]<cool*1000)return;r.cd[k]=now;
 DL(id).log('info','Queued: '+text);
 if(Q.length>200)Q.shift();const dc=c.discord,ping=dc.mentionUserId&&['attack','health','food'].includes(key)?'<@'+String(dc.mentionUserId).replace(/\D/g,'')+'>':'';
 const body={username:String(dc.username||'Its Bot Panel'),embeds:[{title:c.name+' ('+c.username+')',description:text,color,timestamp:new Date().toISOString()}]};if(ping)body.content=ping;if(dc.avatarUrl)body.avatar_url=String(dc.avatarUrl);
 Q.push({id,text,url,tries:0,body});pump()}
let netUp=true;
const probe=()=>new Promise(res=>{const s=net.connect({host:'1.1.1.1',port:53,timeout:4000});s.on('connect',()=>{s.destroy();res(true)});s.on('error',()=>res(false));s.on('timeout',()=>{s.destroy();res(false)})});
setInterval(async()=>{const o=await probe();if(o===netUp)return;netUp=o;
 cfgs.forEach(c=>{if(R(c.id).want)notify(c.id,'net',o?'🌐 Internet is back':'📵 Internet connection lost',o?0x43b581:0xf04747)})},10000);
// ---------- diagnosis engine: explains problems in plain English, fixes what it can ----------
function diag(id,key,sev,title,detail,fix,auto){const r=R(id),now=Date.now();r.dg=r.dg||{};if(r.dg[key]&&now-r.dg[key]<60000)return;r.dg[key]=now;
 const e={t:now,time:new Date(now).toLocaleTimeString(),sev,title,detail,fix:fix||'',auto:!!auto};(r.diag=r.diag||[]).push(e);if(r.diag.length>50)r.diag.shift();
 if(id!=='_panel'&&auto){}else if(id!=='_panel')log(id,'Problem: '+title+(fix?' - '+fix:''),sev==='error'?'err':sev==='warn'?'warn':'sys');else console.log('[panel] '+title+' - '+detail);
 if(sev!=='info'&&id!=='_panel'&&!auto)notify(id,'problem','\u26a0\ufe0f '+title+(fix?'\n'+fix:''),0xfaa61a);}
const RULES=[
 [/invalid_player_movement|invalid.?player.?movement|invalid.?move/i,'warn','Server rejected my movement','The server kicked the bot for a movement packet it considers invalid (rubber-band / anti-cheat / chunks not loaded yet).','the next join stays connected WITHOUT sending movement packets (the bot stands still). To walk: install ViaVersion on the server and set "version": "1.21.11" in the bot file.','move'],
 // [regex, severity, title, cause, how to fix, auto-fix id]
 [/ENOTFOUND|EAI_AGAIN|getaddrinfo/i,'error','Server address not found','The host name could not be resolved (DNS lookup failed).','Check "host" for typos (no http://, no spaces). The bot keeps retrying automatically.'],
 [/ECONNREFUSED/i,'error','Server refused the connection','The server is offline, still starting, or the port is wrong.','Make sure the server is running (for Aternos: start it from the dashboard). The bots keep retrying and join as soon as it is up.','wait'],
 [/ETIMEDOUT|ESOCKETTIMEDOUT|connect timeout|did not answer/i,'error','Connection timed out','The server did not answer. It may be offline, blocking this host\'s IP, or the IP/port is wrong.','Verify the server address in panel.json and that the server is online. The bots keep retrying automatically.','wait'],
 [/ECONNRESET|EPIPE|socket hang up|read ECONN/i,'warn','Connection was reset','The server closed the connection abruptly (restart, anti-bot filter or a network blip).','No action needed, the bot rejoins automatically.','wait'],
 [/^socketclosed$|^socket closed$|connection lost|disconnect\.endofstream|end of stream/i,'warn','Connection lost','The server closed the connection without giving a reason (restart, crash, proxy timeout, or the server dropped a client it could not understand).','No action needed, the bot rejoins automatically. If it happens right after joining every time, read the other entries here: the version is the usual cause and the panel tries other versions by itself.','wait'],
 [/unsupported (protocol|version)|unknown (minecraft )?version|version .* (is )?not supported|no data for version|outdated (client|server)|incompatible (client|version)|invalid protocol|protocol version|multiplayer\.disconnect\.(outdated|incompatible)/i,'error','Minecraft version problem','The "version" value is wrong or the server is newer/older than this client version.','the panel tries the next compatible version automatically (all versions from 1.8 up to the newest supported one). If every version fails, redeploy so the newest mineflayer is installed.','version'],
 [/PartialReadError|Chunk size|Read error for|Unexpected buffer end/i,'warn','Protocol read error','The server sent data this library version cannot fully parse (usually a very new server version or a plugin).','while the bot has not joined yet, the next compatible version is tried. Otherwise no action needed, the bot rejoins automatically.','version'],
 [/not_whitelisted|whitelist/i,'error','Bot is not whitelisted','The server only lets whitelisted players in.','Ask an admin to run:  /whitelist add <bot username>'],
 [/banned|ban_|you are ban/i,'error','Bot is banned','The bot\'s name or IP is banned on this server.','Change "username" in the config or ask an admin to unban it.'],
 [/duplicate_login|already (connected|online|logged|playing)|logged in from another|same name|already on the server/i,'warn','This name is already online','A player (or a previous bot session) with this username is still connected.','Wait a minute (auto-rejoin backs off) or change "username".','slow'],
 [/throttl|wait before reconnect|too fast|connecting too|rate limit/i,'warn','Reconnecting too fast (throttled)','The server blocks quick reconnects.','the waiting time before the next join attempt was increased.','slow'],
 [/invalid.?session|failed to verify|authentication servers|online.?mode|premium|not authenticated|unverified username|bad login/i,'error','Server is premium (online-mode)','The server verifies accounts with Microsoft, so an offline (cracked) bot is rejected.','Set  "auth": "microsoft"  for this bot (a login link + code will appear in the console), or switch the server to offline mode.'],
 [/server.*(is )?(offline|starting|loading|preparing)|currently (offline|starting)|not (yet )?(online|started)|waiting in queue|queue position/i,'info','Server is offline or starting','The server (for example Aternos) is not running yet, or the bots are waiting in its start queue.','Start the server from its dashboard. The bots keep trying and join by themselves as soon as it is up.','wait'],
 [/server.?full|is full|full of players|queue/i,'warn','Server is full','There is no free player slot right now.','No action needed, the bot keeps retrying automatically.','wait'],
 [/idl|afk|inactiv|away from keyboard/i,'warn','Kicked for being idle/AFK','The server kicks players who do not move.','anti-AFK now runs much more often. Keep "roam" and "afk" on.','afk'],
 [/fly|flying|moved too quickly|speed/i,'warn','Kicked by anti-cheat (movement)','The anti-cheat did not like the bot\'s movement.','Set roam.sprint to false, roam.parkour to false and roam.canPlace to false.'],
 [/spam|too many messages|chat.?(disabled|spam)/i,'warn','Kicked for chat spam','The bot sent messages or commands too quickly.','Increase messageEverySeconds (or clear "message").'],
 [/invalid (user)?name|illegal (user)?name|username.*(invalid|too long|characters)|name.*not allowed/i,'error','Invalid username','Minecraft names must be 3 to 16 characters: letters, numbers and underscore only.','Edit "username" in the bot config.'],
 [/bot|vpn|proxy|suspicious|anti.?bot|captcha|verify (that )?you|human/i,'warn','Anti-bot protection triggered','The server has a bot/VPN filter or a captcha.','Join once manually from the same network, or ask the admin to whitelist the bot. Some captchas need to be answered in chat.'],
 [/timed out|timeout|keep.?alive/i,'warn','Timed out','The connection stopped responding (lag, host CPU limit or server freeze).','No action needed, the bot rejoins automatically. Use viewDistance "tiny" to reduce load.','wait'],
 [/maintenance|restarting|shutting down|server closed|stopping|going down/i,'info','Server is restarting','The server announced a restart or maintenance.','No action needed, the bot rejoins automatically.','wait']];
function classify(id,text,where){const t=String(text||'');if(!t)return null;const c=cfg(id),r=R(id);
 for(const[re,sev,title,detail,fix,auto]of RULES){if(!re.test(t))continue;let ok=!!auto,d2=detail,f2=fix;
  if(auto==='version'){if(r.since){ok=false}else if(nextVersion(id)){ok=true}else{ok=false;f2='Every compatible version was tried. The server is probably newer than the installed mineflayer (it supports up to '+(supportedVers()[0]||'?')+'). Redeploy to install the newest mineflayer, or ask the server owner to enable ViaVersion.'}}
  else if(auto==='slow'){r.fails=(r.fails||0)+2;ok=true}
  else if(auto==='wait'){r.fails=Math.min(r.fails||0,3);ok=true}
  else if(auto==='afk'){r.afkBoost=true;ok=true}
  else if(auto==='move'){r.stat=true;r.noSprint=true;r.calm=true;ok=true}
    diag(id,title,sev,title,d2+(where?' ('+where+')':''),f2,ok);return title}
 return null}
// preflight: checks DNS + TCP before/while connecting so the log says exactly what is wrong
async function preflight(id,host,port){const bad=(k,t,d,f)=>diag(id,k,'error',t,d,f,false);
 try{let h=host,p=port;if(!net.isIP(h)){if(port===25565){try{const a=await dnsP.resolveSrv('_minecraft._tcp.'+h);if(a&&a[0]){h=a[0].name;p=a[0].port}}catch{}}await dnsP.lookup(h)}
  await new Promise(res=>{const s=net.connect({host:h,port:p,timeout:8000});s.on('connect',()=>{s.destroy();res()});
   s.on('timeout',()=>{s.destroy();bad('pf-timeout','Server unreachable (timeout)','No answer from '+h+':'+p+' within 8 seconds from this host.','Check host/port, make sure the server is online and not blocking this host\'s IP.');res()});
   s.on('error',e=>{if(e.code==='ECONNREFUSED')bad('pf-refused','Server refused the connection','Nothing is listening on '+h+':'+p+'.','Check "port" and that the server is running.');else bad('pf-'+e.code,'Cannot reach server ('+e.code+')',e.message,'Check host/port and the server firewall.');res()})})
 }catch(e){bad('pf-dns','Server address not found','DNS lookup for "'+host+'" failed.','Check "host" for typos. Use a domain or IP, without http:// or spaces.')}}
function safeName(u){let n=String(u||'').trim().replace(/[^A-Za-z0-9_]/g,'_').slice(0,16);while(n.length<3)n+='_';return n}
// stable password for auto /register + /login (same on every redeploy, no storage needed). Set authMe.password to choose your own.
function authPass(c){const A=c.authMe||{};if(A.password)return String(A.password);
 return 'Bp'+crypto.createHash('sha256').update(String(PCFG.passwordSalt||'its-bot-panel')+'|'+String(c.username).toLowerCase()+'|'+String(c.host).toLowerCase()).digest('hex').slice(0,12)+'!1'}
if(+process.versions.node.split('.')[0]<18)diag('_panel','node','error','Node.js is too old','Node '+process.versions.node+' is installed; the newest mineflayer needs Node 18 or newer (22 recommended).','Update Node.js, then start the panel again.',false);
if(DEPFIX)diag('_panel','dep',DEPFIX.startsWith('ERR:')?'error':'info','Dependencies',DEPFIX.replace(/^ERR:/,''),DEPFIX.startsWith('ERR:')?'Check the build log; run "npm install" in the project folder.':'',!DEPFIX.startsWith('ERR:'));
// ---------- radar: where players / hostile mobs / animals are around the bot (cheap: no block scanning) ----------
const ANIMAL=new Set(['mob','animal','passive','ambient','water_creature','living','hostile']);
const nice=n=>String(n||'?').replace(/_/g,' ').replace(/\b\w/g,x=>x.toUpperCase());
function radar(id){const r=R(id),bot=r.bot;if(!bot||!bot.entity)return{offline:true};const rg=Math.min(128,Math.max(8,+PCFG.radarRange||32)),me=bot.entity.position,ents=[];
 for(const e of Object.values(bot.entities)){if(e===bot.entity||!e.position)continue;const dx=e.position.x-me.x,dz=e.position.z-me.z,d=Math.hypot(dx,dz);if(d>rg)continue;
  const t=e.type==='player'?'p':(HOSTILE.has(e.name)||e.type==='hostile')?'h':ANIMAL.has(e.type)?'o':null;if(!t)continue;
  ents.push({t,n:e.type==='player'?e.username:nice(e.displayName||e.name),dx:+dx.toFixed(1),dz:+dz.toFixed(1),dy:+(e.position.y-me.y).toFixed(0),d:+d.toFixed(1)})}
 ents.sort((a,b)=>a.d-b.d);return{range:rg,yaw:bot.entity.yaw,pos:fp(me),ents:ents.slice(0,80)}}
// ---------- state for the panel (never includes host/webhook) ----------
function view(c){const r=R(c.id),b=r.bot,e=b&&b.entity,v={id:c.id,name:c.name,username:c.username,roamOn:!!(c.roam&&c.roam.enabled),file:c.file,err:c.err,enabled:c.enabled,status:c.err&&!r.bot?'config':r.status,
 dn:(r.diag||[]).length,dsev:(r.diag||[]).filter(x=>Date.now()-x.t<600000&&x.sev==='error').length,pos:e?fp(e.position):null,roaming:!!r.roaming,roamPaused:!!r.roamPause,health:b&&b.health!=null?Math.round(b.health):null,food:b&&b.food!=null?b.food:null,players:0,plist:[],inv:[],nearby:[],slot:b?b.quickBarSlot:0,
 ver:(b&&b.version)||(r.verSel&&r.verSel!=='auto'?r.verSel:'')||'',srv:r.pg?r.pg.name+(r.pg.online!=null?' · '+r.pg.online+'/'+r.pg.max+' online':''):'',auth:String(c.auth||'offline'),realName:(b&&b.username)||'',
 gm:(b&&b.game&&b.game.gameMode)||'',up:r.since&&r.status==='online'?Math.floor((Date.now()-r.since)/1000):0,act:r.fleeing?'Fleeing':r.eating?'Eating':!b?'-':r.manualUntil>Date.now()?'Manual':r.roamPause?'Idle':r.roaming?'Roaming':'Resting',dim:b&&b.game&&b.game.dimension?String(b.game.dimension).replace('minecraft:','').replace(/_/g,' '):'',reconnects:r.reconnects,safe:!!r.stat,gm:(b&&b.game&&b.game.gameMode)||'',showChat:r.showChat!=null?r.showChat:!!(c.chat&&c.chat.showInConsole),off:!!r.manual,...shiftInfo(c.id),ping:b&&b.player?b.player.ping:null};
 if(b&&b.players){const n=Object.keys(b.players);v.players=n.length;v.plist=n.slice(0,60)}
 if(e){try{v.inv=b.inventory.items().map(i=>({n:i.name,c:i.count,s:i.slot}));
  v.nearby=Object.values(b.entities).filter(x=>x!==e&&(x.type==='player'||HOSTILE.has(x.name))).map(x=>({n:x.username||x.name,t:x.type,d:+x.position.distanceTo(e.position).toFixed(1),p:fp(x.position)})).sort((a,b)=>a.d-b.d).slice(0,15)}catch{}}
 return v}
function sysInfo(){return{title:PCFG.title,rot:{enabled:rotCfg().enabled,mode:RS.mode,groupLeft:RS.groupLeft,groupNextIn:RS.groupNextIn,forced:!!(RS.force&&RS.force>Date.now()),forever:!!(RS.force&&RS.force-Date.now()>864e5)}}}
// ---------- bot logic ----------
const clr=r=>{r.timers.forEach(t=>{clearInterval(t);clearTimeout(t)});r.timers=[]};
const isSpec=bot=>!!(bot&&bot.game&&bot.game.gameMode==='spectator');
const pulse=(bot,k,ms)=>{if(isSpec(bot))return;bot.setControlState(k,true);setTimeout(()=>{try{bot.setControlState(k,false)}catch{}},ms)};
// Anti-AFK movement (CrustyAFK style): every random min..max seconds do a tiny forward step OR a small hop
function afk(id){const c=cfg(id),r=R(id),bot=r.bot;if(!c||!bot)return;
 const a=c.afk;
 if(a.enabled||r.afkBoost){const mn=Math.max(1,+a.minSeconds||10),mx=Math.max(mn,+a.maxSeconds||30),nx=()=>(mn+Math.random()*(mx-mn))*1000*(r.afkBoost?.35:1);let dir=1;
  const step=()=>{if(r.bot!==bot)return;const live=cfg(id)||c,o=[];if(r.roaming){r.timers.push(setTimeout(step,nx()));return}
   if(live.afk.lookAround){try{bot.look(Math.random()*Math.PI*2,(Math.random()-.5)*.8,false)}catch{}}if(live.afk.forward!==false||r.afkBoost)o.push('f');if(live.afk.jump!==false||r.afkBoost)o.push('j');if(live.afk.swing)o.push('s');if(live.afk.sneak)o.push('n');
   if(o.length){const x=o[Math.floor(Math.random()*o.length)],ms=Math.max(50,+live.afk.forwardMs||150);
    if(x==='f'){pulse(bot,dir>0?'forward':'back',ms);if(live.afk.returnBack!==false)dir=-dir}else if(x==='s'){try{bot.swingArm()}catch{}}else if(x==='n')pulse(bot,'sneak',700);else pulse(bot,'jump',200)}
   r.timers.push(setTimeout(step,nx()))};
  r.timers.push(setTimeout(step,nx()))}
 const m=c.autoMessage;const pool=()=>{const mm=(cfg(id)||c).autoMessage;const l=(Array.isArray(mm.messages)?mm.messages:[]).map(String).filter(Boolean);if(mm.text)l.unshift(String(mm.text));return l};let mi=0;
 if(m.enabled&&pool().length&&+m.everySeconds>0)r.timers.push(setInterval(()=>{const l=pool(),mm=(cfg(id)||c).autoMessage;if(r.bot&&l.length)r.bot.chat((mm.random?l[Math.floor(Math.random()*l.length)]:l[mi++%l.length]).slice(0,256))},Math.max(5,+m.everySeconds)*1000))}
function ensurePF(id){const c=cfg(id),r=R(id),bot=r.bot;if(!pathfinderLib||!bot||!c||r.pfFail)return false;if(r.pf)return true;const{pathfinder,Movements}=pathfinderLib,o=c.roam||{};
 try{bot.loadPlugin(pathfinder);const mv=new Movements(bot);mv.canDig=!!o.canDig;mv.allow1by1towers=!!o.canPlace;mv.allowSprinting=!!o.sprint&&!r.calm;mv.allowParkour=!!o.parkour;mv.liquidCost=o.avoidWater!==false?100:1;mv.maxDropDown=+o.maxDropDown||3;bot.pathfinder.thinkTimeout=+o.thinkTimeoutMs||5000;if(!o.canPlace)mv.scafoldingBlocks=[];bot.pathfinder.setMovements(mv);r.pf=true;return true}
 catch(e){r.pfFail=true;log(id,'Pathfinder setup error: '+e.message);return false}}
// ---------- extra features from the config: go-to point, auto eat, combat, avoid mobs, sleep, look around ----------
const SWORDS=['netherite_sword','diamond_sword','iron_sword','stone_sword','golden_sword','wooden_sword'];
function extras(id){const c=cfg(id),r=R(id),bot=r.bot;if(!c||!bot)return;const L=()=>cfg(id)||c,alive=()=>r.bot===bot&&bot.entity;
 const every=(fn,ms)=>r.timers.push(setInterval(()=>{if(alive())try{fn()}catch{}},ms));
 // auto eat
 every(()=>{const A=L().autoEat;if(!A||!A.enabled||r.eating||bot.food==null||bot.food>(+A.startAt||14))return;
  const foods=(bot.registry&&bot.registry.foodsByName)||{},pref=(A.preferred||[]).map(String),bad=new Set((A.avoid||[]).map(String));
  const it=bot.inventory.items().filter(i=>foods[i.name]&&!bad.has(i.name));if(!it.length)return;
  it.sort((a,b)=>(pref.includes(b.name)-pref.includes(a.name))||(foods[b.name].foodPoints-foods[a.name].foodPoints));
  r.eating=true;bot.equip(it[0],'hand').then(()=>{bot.activateItem();return sleep(1900)}).then(()=>{try{bot.deactivateItem()}catch{}}).catch(()=>{}).finally(()=>{r.eating=false})},3000);
 // combat
 every(()=>{const K=L().combat;if(!K||!K.enabled||r.eating)return;const ig=(K.ignorePlayers||[]).map(x=>String(x).toLowerCase());
  const t=near(bot,e=>(K.attackMobs!==false&&HOSTILE.has(e.name))||(K.attackPlayers&&e.type==='player'&&!ig.includes(String(e.username).toLowerCase())),Math.max(2,+K.range||4));if(!t)return;
  if(Date.now()-(r.lastHit||0)<(+K.cooldownMs||600))return;r.lastHit=Date.now();
  if(K.equipWeapon!==false){const w=SWORDS.map(n=>bot.inventory.items().find(i=>i.name===n)).find(Boolean);if(w&&(!bot.heldItem||bot.heldItem.name!==w.name))bot.equip(w,'hand').catch(()=>{})}
  bot.lookAt(t.e.position.offset(0,(t.e.height||1.6)*.8,0),true);bot.attack(t.e)},250);
 // run away from hostile mobs, sprinting (off while 'fight' is on)
 every(()=>{const M=L().avoidMobs,K=L().combat;if(!M||!M.enabled||(K&&K.enabled)||r.fleeing)return;const d=Math.max(3,+M.distance||8),t=near(bot,e=>HOSTILE.has(e.name)||e.type==='hostile',d);if(!t||!ensurePF(id))return;
  r.fleeing=true;try{bot.setControlState('sprint',bot.food>6&&!r.noSprint);bot.pathfinder.setGoal(new pathfinderLib.goals.GoalInvert(new pathfinderLib.goals.GoalFollow(t.e,d+10)),true)}catch{}
  if(Date.now()-(r.fleeLog||0)>15000){r.fleeLog=Date.now();log(id,'Running away from '+nice(t.e.displayName||t.e.name)+' ('+Math.round(t.d)+' m)','warn')}
  setTimeout(()=>{r.fleeing=false;try{bot.pathfinder.setGoal(null);bot.setControlState('sprint',false)}catch{}},3000)},600);
 // look around on its own timer
 every(()=>{const a=L().afk;if(!a||!a.enabled||!a.lookAround||r.roaming)return;bot.look(Math.random()*Math.PI*2,(Math.random()-.5)*.8,false)},Math.max(1,+c.afk.lookIntervalSeconds||5)*1000)}
// ---------- random roaming inside a radius (default 100 blocks) ----------
function roam(id){const c=cfg(id),r=R(id),bot=r.bot;if(!c||!bot||!c.roam.enabled)return;
 if(!pathfinderLib){log(id,'Roam: mineflayer-pathfinder missing, run npm install');return}
 if(!ensurePF(id))return;const goals=pathfinderLib.goals;
 const hp=bot.entity.position;r.home={x:c.roam.centerX!=null?+c.roam.centerX:hp.x,z:c.roam.centerZ!=null?+c.roam.centerZ:hp.z};
 log(id,'Roam on: radius '+c.roam.radius+' around '+Math.round(r.home.x)+', '+Math.round(r.home.z));
 const rnd=(a,b)=>a+Math.random()*(b-a);
 if(c.roam.jump!==false)r.timers.push(setInterval(()=>{if(r.roaming&&!r.fleeing&&!r.calm&&bot.entity&&Math.random()<.4)pulse(bot,'jump',250)},2500));
 const next=()=>{if(r.bot!==bot||!bot.entity)return;const L=cfg(id)||c,o=L.roam;if(!o.enabled){r.roaming=false;return}
  if(r.roamPause||r.eating||r.fleeing||isSpec(bot)||Date.now()<(r.manualUntil||0)){r.timers.push(setTimeout(next,3000));return}
  const R0=Math.max(5,+o.radius||100),lo=Math.max(2,+o.stepMin||8),hi=Math.max(lo,+o.stepMax||24),me=bot.entity.position;
  let tx,tz;for(let i=0;i<12;i++){const a=Math.random()*Math.PI*2,d=rnd(lo,hi);tx=me.x+Math.cos(a)*d;tz=me.z+Math.sin(a)*d;
   if(Math.hypot(tx-r.home.x,tz-r.home.z)<=R0)break;if(i===11){tx=r.home.x+rnd(-R0/3,R0/3);tz=r.home.z+rnd(-R0/3,R0/3)}}
  r.roaming=true;let done=false;
  const fin=()=>{if(done)return;done=true;clearTimeout(gu);try{bot.removeListener('goal_reached',fin);bot.removeListener('path_stop',fin)}catch{}r.roaming=false;
   const w=rnd(Math.max(0,+o.pauseMinSeconds||3),Math.max(+o.pauseMinSeconds||3,+o.pauseMaxSeconds||12))*1000;r.timers.push(setTimeout(next,w))};
  const gu=setTimeout(()=>{try{bot.pathfinder.setGoal(null)}catch{}fin()},Math.max(8,+o.giveUpSeconds||25)*1000);
  bot.once('goal_reached',fin);bot.once('path_stop',fin);r.timers.push(gu);
  try{bot.pathfinder.setGoal(new goals.GoalNearXZ(tx,tz,2))}catch(e){fin()}};
 r.timers.push(setTimeout(next,4000))}
// ---------- Minecraft version detection (1.8 ... newest supported by the installed mineflayer) ----------
let MCD=null;try{MCD=require('minecraft-data')}catch{}
function supportedVers(){const out=[];if(!MCD)return out;
 try{const known=MCD.versionsByMinecraftVersion.pc;for(const x of MCD.versions.pc){const v=x.minecraftVersion;if(x.releaseType==='release'&&/^\d+\.\d+(\.\d+)?$/.test(v)&&known[v]&&!out.includes(v))out.push(v)}}catch{}
 try{for(const v of(MCD.supportedVersions.pc||[]))if(!out.includes(v)&&/^\d+\.\d+(\.\d+)?$/.test(v))out.push(v)}catch{}
 return out.sort((a,b)=>verCmp(b,a))}
const vint=n=>{try{const x=MCD.versionsByMinecraftVersion.pc[n];return x&&x.version}catch{}return 0};
const vi=n=>{const b=[];do{let t=n&127;n>>>=7;if(n)t|=128;b.push(t)}while(n);return Buffer.from(b)};
const vs=t=>{const b=Buffer.from(t,'utf8');return Buffer.concat([vi(b.length),b])};
async function resolveTarget(host,port){let h=host,p=port;if(!net.isIP(h)&&port===25565){try{const a=await dnsP.resolveSrv('_minecraft._tcp.'+host);if(a&&a[0]){h=a[0].name;p=a[0].port}}catch{}}return{h,p}}
// Server List Ping: asks the server which version it runs (same thing the Minecraft server list does)
function slp(host,t,proto,timeout){return new Promise(res=>{let done=false,buf=Buffer.alloc(0);const s=net.connect({host:t.h,port:t.p});
 const fin=v=>{if(done)return;done=true;try{s.destroy()}catch{}res(v)};s.setTimeout(timeout,()=>fin(null));s.on('error',()=>fin(null));
 s.on('connect',()=>{const hs=Buffer.concat([vi(0),vi(proto),vs(host),Buffer.from([(t.p>>8)&255,t.p&255]),vi(1)]);s.write(Buffer.concat([vi(hs.length),hs]));s.write(Buffer.from([1,0]))});
 s.on('data',d=>{buf=Buffer.concat([buf,d]);let o=0;const rv=()=>{let n=0,sh=0,b;do{if(o>=buf.length)return-1;b=buf[o++];n|=(b&127)<<sh;sh+=7}while(b&128);return n};
  const len=rv();if(len<0||buf.length<o+len)return;if(rv()!==0)return fin(null);const sl=rv();if(sl<0||buf.length<o+sl)return;
  try{const j=JSON.parse(buf.slice(o,o+sl).toString('utf8'));fin(j)}catch{fin(null)}})})}
async function pingServer(host,t,timeout){const l=supportedVers(),proto=(l[0]&&vint(l[0]))||767;let j=await slp(host,t,proto,timeout);if(!j)j=await slp(host,t,proto,timeout);
 if(!j||!j.version)return null;const mo=typeof j.description==='string'?j.description:(j.description&&(j.description.text||(j.description.extra||[]).map(x=>x.text).join('')))||'';
 return{name:String(j.version.name||''),protocol:+j.version.protocol||0,online:j.players?j.players.online:null,max:j.players?j.players.max:null,motd:String(mo).replace(/§./g,'').slice(0,80)}}
function versionCandidates(c,pg,r){const V=c.versionAuto||{},all=supportedVers().filter(v=>verCmp(v,V.minVersion||'1.8')>=0&&(!V.maxVersion||verCmp(v,V.maxVersion)<=0)),out=[],add=v=>{if(v&&all.includes(v)&&!out.includes(v))out.push(v)};
 if(pg){if(pg.protocol>0&&pg.protocol<0x40000000){try{MCD.versions.pc.filter(x=>x.version===pg.protocol&&x.releaseType==='release').map(x=>x.minecraftVersion).sort((a,b)=>verCmp(b,a)).forEach(add)}catch{}}
  const nums=String(pg.name||'').match(/\d+\.\d+(?:\.\d+)?/g)||[];
  for(const x of nums.slice().reverse()){if(all.includes(x)){add(x);continue}const mm=x.split('.').slice(0,2).join('.');add(all.find(a=>a.startsWith(x+'.'))||all.find(a=>verCmp(a,x)<=0&&a.split('.').slice(0,2).join('.')===mm))}}
 add(r&&r.lastGood);(Array.isArray(V.preferred)?V.preferred:[]).forEach(v=>add(String(v)));
 if(V.tryAllVersions!==false){const ref=out.length?all.indexOf(out[0]):0;all.filter(v=>!out.includes(v)).sort((x,y)=>Math.abs(all.indexOf(x)-ref)-Math.abs(all.indexOf(y)-ref)).forEach(add)}else add(all[0]);return out}
async function resolveVersion(id,c,r){const fixed=String(c.version||'').trim();
 if(r.forceVer)return r.forceVer;
 if(fixed&&!/^auto$/i.test(fixed)&&!r.autoVer)return fixed;
 if(!r.autoVer)return'';
 const V=c.versionAuto||{};if(V.enabled===false||!MCD)return'';
 const t=await resolveTarget(c.host,c.port),pg=await pingServer(c.host,t,Math.max(1500,+V.pingTimeoutMs||6000));r.pg=pg;
 if(pg&&!/\d+\.\d+/.test(pg.name)&&(pg.protocol<=0||/offline|starting|queue|sleep|loading|preparing|stopped|stopping|saving/i.test(pg.name+' '+pg.motd)))return null;
 const l=versionCandidates(c,pg,r);r.vlist=l;const top=supportedVers()[0];
 if(pg){const nm=(String(pg.name).match(/\d+\.\d+(?:\.\d+)?/g)||[]).pop();
  if(nm&&top&&verCmp(nm,top)>0)diag(id,'newer','warn','Server is newer than the installed library','The server runs '+nm+' but the installed mineflayer supports up to '+top+'.','Redeploy so the newest mineflayer is installed (the panel upgrades it automatically on start). Until the library supports it, the bot tries '+top+', which works only if the server has ViaVersion.',false)}
 const v=(!pg&&!r.lastGood&&!r.verIdx)?'':(l[Math.min(r.verIdx||0,Math.max(0,l.length-1))]||'');
 log(id,pg?'Server reports \"'+pg.name+'\" (protocol '+pg.protocol+(pg.online!=null?', '+pg.online+'/'+pg.max+' players':'')+') -> using version '+(v||'auto'):'Server did not answer the status ping, '+(v?'trying version '+v:'using automatic version detection'));
 return v}
// next version to try after a version failure (called by the diagnosis engine)
function nextVersion(id){const r=R(id);if(r.forceVer){r.forceVer='';return true}
 if(!r.autoVer){r.autoVer=true;r.verIdx=0;return true}
 const l=r.vlist||[],i=(r.verIdx||0)+1;if(i<l.length){r.verIdx=i;return true}r.verIdx=0;r.autoVer=false;return false}
// "Outdated client! Please use 1.21.4" style kick messages: use the version the server names
function verHint(id,t){const r=R(id);if(!MCD||!/outdated|incompatible|unsupported|please use|requires|only (supports|allows)|use (minecraft|version)|protocol/i.test(t))return;
 const m=String(t).match(/\d+\.\d+(?:\.\d+)?/g);if(!m)return;const all=supportedVers();
 for(const x of m.reverse()){const v=all.includes(x)?x:all.find(a=>a.startsWith(x+'.'));if(v){r.forceVer=v;r.autoVer=true;diag(id,'verhint','info','Server asked for Minecraft '+x,'The kick message names version '+x+'.','the next join uses version '+v+'.',true);return}}}
const backoff=r=>Math.min(3+(r.fails||0)*3,30);
function serverWait(id){const r=R(id);r.status='reconnecting';r.nextTry=Date.now()+15000;diag(id,'srvoff','info','Server is offline or starting','The server answered the status check but is not open for players yet (for example an Aternos server that is still starting).','Start the server from its dashboard. The bots keep checking and join as soon as it is up.',true);log(id,'Server is offline or starting - waiting, will join as soon as it is up','warn')}
function plainText(x){try{if(typeof x==='string'){try{x=JSON.parse(x)}catch{return x.replace(/§./g,'')}}const o=[],w=n=>{if(n==null)return;if(typeof n==='string'||typeof n==='number'){o.push(String(n));return}if(Array.isArray(n)){n.forEach(w);return}if(n.text)o.push(n.text);else if(n.translate)o.push(n.translate);if(n.with)w(n.with);if(n.extra)w(n.extra)};w(x);return(o.join('')||JSON.stringify(x)).replace(/§./g,'').trim()}catch{return String(x)}}
function start(id,manual){loadAll();const c=cfg(id),r=R(id);if(!c)return;if(manual)r.fails=0;
 if(!c.enabled){log(id,'Disabled in '+c.file+' ("enabled": false)');r.status='stopped';return}
 if(c.err){log(id,c.err);r.status='config';r.want=false;diag(id,'cfg','error','Config needs attention',c.err,'Edit '+c.file+' (or set the BOT'+(id.replace(/\D/g,'')||'1')+'_HOST / BOT'+(id.replace(/\D/g,'')||'1')+'_USERNAME variables), then press Reload configs.',false);return}
 r.want=true;if(r.bot||r.starting)return;r.status='connecting';r.lastKick='';r.ready=false;r.starting=true;
 resolveVersion(id,c,r).then(v=>{r.starting=false;if(!r.want||r.bot)return;if(v===null)return serverWait(id);launch(id,v)}).catch(e=>{r.starting=false;log(id,'Version check failed: '+e.message);if(r.want&&!r.bot)launch(id,'')})}
function launch(id,ver){const c=cfg(id),r=R(id);if(!c)return;r.t0=Date.now();r.anvN=0;r.pf=false;r.pfFail=false;r.noSprint=false;r.rubber=false;r.dlgN=0;r.dlgSeen=false;r.movingOk=false;r.pktLog=0;r.eating=false;r.verSel=ver||'auto';
 const au=String(c.auth||'offline').toLowerCase();
 // FIX: mineflayer defaults to online (Microsoft/Mojang) login when "auth" is missing, which makes cracked/offline bots fail to join.
 let un=c.username.trim();if(au==='offline'){const sn=safeName(un);if(sn!==un){diag(id,'uname','warn','Username was invalid','"'+un+'" is not allowed in Minecraft (3-16 letters, numbers, underscore).','using "'+sn+'" instead. Change "username" in the config to remove this notice.',true);un=sn}}
 const o={host:c.host,port:c.port,username:un,auth:au,viewDistance:['tiny','short','normal','far'].includes(c.viewDistance)?c.viewDistance:'tiny',checkTimeoutInterval:Math.max(30,+c.keepAliveTimeoutSeconds||90)*1000,hideErrors:c.hideErrors!==false,respawn:c.autoRespawn!==false};
 if(ver)o.version=ver;
 if(au==='microsoft'){o.profilesFolder=path.join(DDIR,'auth-cache',id);try{fs.mkdirSync(o.profilesFolder,{recursive:true})}catch{}
  o.onMsaCode=d=>{diag(id,'msa','info','Microsoft sign-in needed','Open '+d.verification_uri+' and enter code '+d.user_code,'Sign in with the Minecraft account, the bot joins automatically afterwards.',false);log(id,'MICROSOFT LOGIN: open '+d.verification_uri+' and enter code '+d.user_code);notify(id,'join','🔑 Microsoft login needed: '+d.verification_uri+'  code **'+d.user_code+'**',0xfaa61a)}}
 let bot;try{bot=mineflayer.createBot(o)}catch(e){log(id,'Error: '+e.message);if(!classify(id,e.message,'while creating the bot'))diag(id,'create','error','Bot could not be created',e.message,'Check the config values (host, port, version, auth).',false);
  r.status='reconnecting';r.fails=(r.fails||0)+1;r.nextTry=Date.now()+backoff(r)*1000;log(id,'Retrying in '+backoff(r)+'s','warn');return} preflight(id,c.host,c.port).catch(()=>{});
 bot.on('end',reason=>{r.endReason=String(reason||'');if(r.want)classify(id,String(reason||''),'disconnect reason');setTimeout(()=>{if((r.fails||0)>=3)diag(id,'loop','warn','Bot keeps getting disconnected','It disconnected '+r.fails+' times within seconds of joining.','Read the other entries here for the reason. The reconnect delay grows automatically to avoid being throttled.',true)},80)});
 r.bot=bot;if(c.hook)c.hook.create(bot);
  try{bot.physicsEnabled=false;bot.once('login',()=>{bot.physicsEnabled=false});const cl=bot._client;if(cl&&!cl._sane){cl._sane=1;const w=cl.write.bind(cl);
   cl.write=(nm,pr)=>{if(nm==='flying'||/^move_player_status/.test(nm))return;if(pr&&/^(position|position_look|look|move_player\w*|player_position\w*|player_rotation)$/.test(nm)){
    if(!r.movingOk||r.stat)return;   // nothing is sent while standing still / in stationary mode
    try{const e=bot.entity;if(e){if(!Number.isFinite(e.yaw))e.yaw=0;if(!Number.isFinite(e.pitch))e.pitch=0}for(const k of['yaw','pitch'])if(k in pr&&!Number.isFinite(pr[k]))pr[k]=0;
     for(const k of['x','y','z'])if(k in pr&&(!Number.isFinite(pr[k])||Math.abs(pr[k])>2.9e7)){if(!r.badPkt||Date.now()-r.badPkt>30000){r.badPkt=Date.now();log(id,'Blocked an invalid movement packet ('+nm+')','warn')}return}
     if((r.pktLog||0)<3){r.pktLog=(r.pktLog||0)+1;log(id,'[packet] '+nm+' '+JSON.stringify(pr).slice(0,170),'sys')}}catch{}}return w(nm,pr)}}}catch{}
  try{bot._client.on('packet',(d,m)=>{if(m&&m.name&&m.name.indexOf('dialog')>=0&&m.name.indexOf('clear')<0){try{dialogAuth(id,bot,d,m)}catch(e){log(id,'[dialog] '+e.message,'err')}}})}catch{}
  bot.on('windowOpen',w=>{try{const G=(cfg(id)||c).guiLogin||{},lab=it=>String((it.customName?plainText(it.customName):'')||it.displayName||it.name||''),its=(w.slots||[]).filter(Boolean);
   log(id,'[gui] window "'+plainText(w.title||'')+'": '+(its.slice(0,14).map(it=>it.slot+'='+lab(it)).join(', ')||'empty'),'sys');{const AA=(cfg(id)||c).authMe||{};if(/anvil/i.test(String(w.type||''))&&AA.enabled&&r.since&&Date.now()-r.since<180000&&(r.anvN=(r.anvN||0)+1)<=6){const pw=authPass(cfg(id)||c);
    setTimeout(async()=>{if(r.bot!==bot)return;try{bot._client.write('name_item',{name:pw});await sleep(700);await bot.clickWindow(2,0,0);log(id,'[gui] password window answered','ok')}catch(e){log(id,'[gui] '+e.message,'err')}},900+Math.random()*400);return}}
   if(!G.enabled)return;
   const clicks=[];for(const t of(Array.isArray(G.items)?G.items:[]))clicks.push(its.find(it=>(lab(it)+' '+it.name).toLowerCase().includes(String(t).toLowerCase())));
   if(G.pin)for(const ch of String(G.pin))clicks.push(its.find(it=>lab(it).replace(/\u00a7./g,'').trim()===ch)||its.find(it=>lab(it).includes(ch)));
   for(const sl of(Array.isArray(G.slots)?G.slots:[]))clicks.push(its.find(it=>it.slot===+sl)||{slot:+sl});
   (async()=>{for(const it of clicks){if(!it||r.bot!==bot)continue;await sleep(700);try{await bot.clickWindow(it.slot,0,0)}catch{}}})()}catch(e){log(id,'[gui] '+e.message,'err')}});log(id,'Connecting to '+c.host+':'+c.port+' ('+au+' auth'+(ver?', v'+ver:', auto version')+')');
 const ct=setTimeout(()=>{if(r.bot===bot&&r.status!=='online'){log(id,'Connect timeout - server did not answer in '+(+c.connectTimeoutSeconds||45)+'s');classify(id,'connect timeout','login took too long');try{bot.end()}catch{}}},Math.max(10,+c.connectTimeoutSeconds||45)*1000);r.timers.push(ct);
 bot.once('login',()=>{r.status='online';log(id,'Logged in')});
 bot.once('spawn',()=>{r.since=Date.now();r.nextTry=0;r.lastGood=bot.version||ver||r.lastGood;r.forceVer=r.autoVer?(bot.version||ver||''):'';r.verIdx=0;log(id,'Joined with Minecraft version '+(bot.version||ver||'?'));
  notify(id,r.wasDown?'rejoin':'join',r.wasDown?'🔁 Rejoined the server':'✅ Joined the server',0x43b581);r.wasDown=false;
  (Array.isArray(c.joinCommands)?c.joinCommands:String(c.joinCommands).split('\n')).map(s=>String(s).trim()).filter(Boolean).forEach((m,i)=>setTimeout(()=>r.bot===bot&&bot.chat(m),(+c.joinCommandDelayMs||1500)*(i+1)));
  const jw=Math.min(30,Math.max(5,+c.joinWaitSeconds||15))*1000;log(id,'Joined - standing still for '+jw/1000+' s before moving');
  Promise.race([bot.waitForChunksToLoad?bot.waitForChunksToLoad():Promise.resolve(),sleep(15000)]).catch(()=>{}).then(()=>sleep(jw)).then(()=>{if(r.bot!==bot||!bot.entity)return;
   if(c.hook){bot.physicsEnabled=true;r.movingOk=true;c.hook.ready(bot);return}
   if(r.stat){log(id,'Staying connected without walking: the server rejects this client\'s movement packets. To walk, install ViaVersion on the server and set "version": "1.21.11" in the bot file.','warn');return}
   if(r.stat){log(id,'Safe mode: movement is off (the server rejected this bot\'s movement). The bot stays online. Use the Movement button to try again.','warn');return}bot.physicsEnabled=true;r.movingOk=true;afk(id);roam(id);extras(id);guardMove(id);log(id,'Moving now (roam radius '+((cfg(id)||c).roam.radius)+' blocks)')});
  setTimeout(()=>r.ready=true,6000);setTimeout(()=>{if(r.bot===bot)authProbe(id,bot)},2500);setTimeout(()=>{if(r.bot===bot)skinOnce(id,bot)},jw+8000);
  r.timers.push(setInterval(()=>{if(!bot.entity)return;const me=bot.entity.position;
   for(const e of Object.values(bot.entities)){if(e===bot.entity)continue;const d=e.position.distanceTo(me);
    if(e.type==='player'&&d<(+c.discord.playerRadius||32))notify(id,'player',`👤 **${e.username}** nearby, ${d.toFixed(0)}m away at ${fp(e.position)}`,0x5865f2,120,e.username);
    else if(HOSTILE.has(e.name)&&d<(+c.discord.mobRadius||10))notify(id,'mob',`🧟 **${e.name}** ${d.toFixed(0)}m away`,0xfaa61a,60,e.name)}
   if(!r.last||me.distanceTo(r.last)>(+c.discord.moveThreshold||15)){if(r.last)notify(id,'move','📍 Bot moved to '+fp(me),0x5865f2,30);r.last=me.clone()}},2000))});
 bot.on('health',()=>{if(bot.health>0&&bot.health<=6)notify(id,'health',`❤️ Low health: ${Math.round(bot.health)}/20`,0xf04747,60);
  if(bot.food!=null&&bot.food<=6)notify(id,'food',`🍗 Low food: ${bot.food}/20`,0xfaa61a,300)});
 bot.on('death',()=>{log(id,'Died');notify(id,'health','💀 Bot died',0xf04747,10,'d')});
 bot.on('entityHurt',e=>{if(e!==bot.entity)return;const a=near(bot,x=>x.type==='player'||HOSTILE.has(x.name),6);
  notify(id,'attack',`⚔️ Bot took damage${a?' — likely from **'+(a.e.username||a.e.name)+'**':''} (HP ${Math.round(bot.health)})`,0xf04747,10)});
 bot.on('playerJoined',p=>{if(r.ready&&p.username!==bot.username)notify(id,'player','➕ **'+p.username+'** joined the server',0x43b581,0,'j'+p.username)});
 bot.on('playerLeft',p=>{if(r.ready)notify(id,'player','➖ **'+p.username+'** left the server',0x747f8d,0,'l'+p.username)});
 bot.on('chat',(u,m)=>{  const kw=((cfg(id)||c).chat||{}).keywords||[];if(u!==bot.username&&(m.toLowerCase().includes(bot.username.toLowerCase())||kw.some(k=>k&&m.toLowerCase().includes(String(k).toLowerCase()))))notify(id,'chat',`💬 **${u}**: ${m}`)});
 r.au={reg:0,log:0,t:0,single:false};
 bot.on('messagestr',m=>{const L=cfg(id)||c;if(r.showChat!=null?r.showChat:(L.chat||{}).showInConsole===true)log(id,m,'chat');const A=L.authMe,t=String(m).toLowerCase();if(!A||!A.enabled)return;const pw=authPass(L),a=r.au,now=Date.now();
  if(/wrong password|incorrect password|invalid password|password is incorrect|bad password/.test(t)){diag(id,'authpw','error','Login password was rejected','The server says the password is wrong for this account (it may have been registered earlier with another password).','Set "authMe.password" (or the BOT_PASSWORD variable) to the real password, or ask an admin to /unregister the bot.',false);return}
  if(/email|e-mail/.test(t)&&/\/(register|reg)/.test(t)&&!A.email&&/<[^>]*mail|mail>|\[.*mail/.test(t)){diag(id,'authmail','warn','Server asks for an email on register','The register command needs an email address.','Set "authMe.email" in the bot config.',false)}
  if(now-a.t<2500)return;
  if(a.reg&&/usage|incorrect usage|wrong (usage|syntax)/.test(t)&&/\/(register|reg)/.test(t)){a.single=!a.single;a.t=now;setTimeout(()=>r.bot===bot&&bot.chat(a.single?'/register '+pw:'/register '+pw+' '+pw),900);diag(id,'authfmt','info','Register command format adjusted','The server rejected the register format.','retrying with '+(a.single?'a single password':'password + confirmation')+'.',true);return}
  if(A.autoRegister&&/\/(register|reg)\b|please register|must register|register to (play|continue)|you are not registered/.test(t)&&!/already|disabled/.test(t)&&a.reg<4){a.reg++;a.t=now;
   const cmd='/register '+pw+(a.single?'':' '+pw)+(A.email&&/mail/.test(t)?' '+A.email:'');setTimeout(()=>r.bot===bot&&bot.chat(cmd),900);log(id,'[auth] sending /register');return}
  if(A.autoLogin&&/\/(login|l)\b|please log\s?in|must log\s?in|please authenticate|you are not logged in|already registered/.test(t)&&a.log<(+A.maxLoginTries||3)){a.log++;a.t=now;setTimeout(()=>r.bot===bot&&bot.chat('/login '+pw),900);log(id,'[auth] sending /login')}
  if(/successfully (logged|registered)|logged in successfully|login successful|welcome back|registered successfully|successful (login|registration)/.test(t)){a.log=0;a.reg=0}});
 bot.on('kicked',x=>{r.lastKick=typeof x==='string'?x:JSON.stringify(x);log(id,'Kicked: '+plainText(x),'err');verHint(id,r.lastKick);if(!classify(id,r.lastKick,'kick message'))diag(id,'kick','warn','Bot was kicked by the server','The server gave this reason: '+r.lastKick.replace(/[{}"\\]/g,' ').replace(/\s+/g,' ').slice(0,220),'Read the reason above. The bot rejoins automatically.',false)});
 bot.on('error',e=>{log(id,'Error: '+e.message);if(!classify(id,(e.code||'')+' '+e.message,'error'))diag(id,'err:'+String(e.message).slice(0,40),'warn','Unexpected error',e.message,'Usually harmless; the bot rejoins automatically. If it repeats, send this log to the developer.',false)});
 bot.on('end',()=>{if(c.hook)c.hook.end();clr(r);r.bot=null;r.since=0;const lived=Date.now()-(r.t0||0);if(lived>7200000)r.stat=false;
  if(r.want)notify(id,'leave','🔴 Disconnected'+(r.lastKick?': '+r.lastKick.slice(0,300):''),0xf04747);
  if(r.want){r.fails=lived<20000?r.fails+1:0;const d=r.restarting?3:backoff(r);r.restarting=false;r.status='reconnecting';r.wasDown=true;r.reconnects++;if(r.fails>=2&&Date.now()-(r.testAt||0)>600000){r.testAt=Date.now();connTest(id)}r.nextTry=Date.now()+d*1000;log(id,(r.lastKick?'Kicked from the server':'Disconnected ('+(r.endReason||'unknown')+')')+' - joining again in '+d+'s','warn')}
  else{r.status='stopped';log(id,'Left the server')}
  bot.removeAllListeners();r.last=null;r.roaming=false})}
function stop(id){const r=R(id);r.want=false;clr(r);if(r.bot)r.bot.quit();else r.status='stopped'}

// ---------- shift engine: bots take turns, the next one joins BEFORE the current one leaves ----------
const RFILE=path.join(DDIR,'rotation.json');
let RS={mode:'rotation',active:'',since:0,next:'',nextAt:0,armed:false,force:0,groupLeft:0,groupNextIn:null,lastStart:0};
try{const j=JSON.parse(fs.readFileSync(RFILE,'utf8'));RS.mode=j.mode==='group'?'group':'rotation';RS.active=String(j.active||'');RS.since=+j.since||0}catch{}
const saveRS=()=>{try{fs.mkdirSync(DDIR,{recursive:true});fs.writeFileSync(RFILE,JSON.stringify({mode:RS.mode,active:RS.active,since:RS.since}))}catch{}};
const rotCfg=()=>{const o=PCFG.rotation||{};return{enabled:o.enabled!==false,stay:Math.max(0.1,+o.stayMinutes||60)*60000,overlap:Math.max(5,+o.overlapSeconds||20)*1000,times:(Array.isArray(o.groupTimes)?o.groupTimes:[]).map(String).filter(t=>/^\d{1,2}:\d{2}$/.test(t)),gmin:Math.max(1,+o.groupMinutes||60),tz:String(o.timezone||'')}};
function nowMin(tz){try{const p=new Intl.DateTimeFormat('en-GB',{timeZone:tz||undefined,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());return(+p.find(x=>x.type==='hour').value)*60+(+p.find(x=>x.type==='minute').value)}catch{const d=new Date();return d.getHours()*60+d.getMinutes()}}
function groupInfo(rc){const n=nowMin(rc.tz);let left=0,nxt=null;
 for(const t of rc.times){const[h,m]=t.split(':').map(Number),tm=(h%24)*60+(m%60),el=((n-tm)%1440+1440)%1440;if(el<rc.gmin)left=Math.max(left,rc.gmin-el);const un=((tm-n)%1440+1440)%1440||1440;nxt=nxt==null?un:Math.min(nxt,un)}
 if(RS.force&&Date.now()<RS.force)left=Math.max(left,Math.ceil((RS.force-Date.now())/60000));
 return{left,nextIn:nxt==null?null:nxt*60}}
const eligible=()=>cfgs.filter(c=>c.enabled&&!c.err&&!R(c.id).manual).map(c=>c.id);
const isOn=id=>{const r=R(id);return !!(r.bot&&r.since&&r.status==='online')};
const dur=s=>{s=Math.max(0,Math.round(s));const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h?h+'h '+String(m).padStart(2,'0')+'m':m?m+'m':s+'s'};
const engineLog=m=>cfgs.forEach(c=>log(c.id,'[shift] '+m,'sys'));
function shiftInfo(id){const c=cfg(id),r=R(id),rc=rotCfg();if(!c||c.err||!c.enabled||r.manual)return{role:'off',eta:0};if(!rc.enabled)return{role:'active',eta:0};
 if(RS.mode==='group')return{role:'group',eta:Math.round((RS.groupLeft||0)*60)};
 const el=eligible(),now=Date.now();if(RS.active===id)return{role:'active',eta:Math.max(0,Math.round((RS.since+rc.stay-now)/1000))};if(RS.next===id)return{role:'next',eta:0};
 const ai=el.indexOf(RS.active),ii=el.indexOf(id);if(ai<0||ii<0)return{role:'standby',eta:0};const k=((ii-ai)%el.length+el.length)%el.length;return{role:'standby',eta:Math.max(0,Math.round((RS.since+k*rc.stay-now)/1000))}}
function engine(){try{
 const rc=rotCfg(),el=eligible(),now=Date.now();let desired=[];
 if(!rc.enabled){desired=el.slice();RS.mode='rotation'}
 else{const g=groupInfo(rc);RS.groupLeft=g.left;RS.groupNextIn=g.nextIn;
  if(g.left>0){if(RS.mode!=='group'){RS.mode='group';RS.next='';saveRS();engineLog('Group time: all bots join together for '+g.left+' min, then the 1-hour shifts start again')}desired=el.slice()}
  else{
   if(RS.mode==='group'){RS.mode='rotation';RS.active=el.find(isOn)&&el[0]&&isOn(el[0])?el[0]:(el[0]||'');RS.since=now;RS.armed=false;RS.next='';saveRS();engineLog('Group time over: shifts start again with the first bot')}
   if(!el.includes(RS.active)){RS.active=el.find(isOn)||el[0]||'';RS.since=now;RS.armed=false;RS.next='';saveRS()}
   if(RS.active){const ar=R(RS.active);
    if(!RS.armed&&isOn(RS.active)){RS.armed=true;RS.since=Math.max(RS.since,ar.since);saveRS()}
    if(!RS.next&&RS.armed&&el.length>1&&now-RS.since>=rc.stay){RS.next=el[(el.indexOf(RS.active)+1)%el.length];RS.nextAt=now;log(RS.next,'[shift] Joining first to take over the shift','sys');log(RS.active,'[shift] My hour is over - the next bot joins first, then I leave','sys')}
    if(RS.next&&(!el.includes(RS.next)||RS.next===RS.active))RS.next='';
    if(RS.next&&isOn(RS.next)&&now-R(RS.next).since>=rc.overlap){log(RS.next,'[shift] On duty for '+Math.round(rc.stay/60000)+' min','sys');RS.active=RS.next;RS.since=now;RS.armed=true;RS.next='';saveRS()}
    else if(RS.next&&now-RS.nextAt>300000)diag(RS.next,'handoff','warn','Replacement bot cannot join yet','The next bot has been trying to join for more than 5 minutes.','The current bot stays online until the replacement is in, so the server never goes empty. Check the other entries in these logs.',true);
    desired=[RS.active];if(RS.next)desired.push(RS.next)}}}
 for(const c of EXTRA.values()){const r=R(c.id);if(r.want&&!r.manual&&!r.bot&&!r.starting&&now>=(r.nextTry||0)&&now-RS.lastStart>=4000){RS.lastStart=now;start(c.id,false)}}
 const anyOn=desired.some(isOn);
 for(const c of cfgs){const id=c.id,r=R(id),want=desired.includes(id);
  if(want){if(!r.bot&&!r.starting&&now>=(r.nextTry||0)&&now-RS.lastStart>=4000){RS.lastStart=now;start(id,false)}}
  else if(r.bot||r.starting||r.want){if(r.manual||!rc.enabled||!desired.length||anyOn){if(r.bot&&r.status==='online'&&!r.manual)notify(id,'leave','🔄 Shift change: leaving, replacement is online',0x5865f2);log(id,r.manual?'Disabled - leaving the server':'Shift change: leaving the server','sys');stop(id)}}}
}catch(e){console.log('[engine] '+e.message)}}

// ---------- connection test (runs by itself after repeated failed joins, or with !test) ----------
async function connTest(id){const c=cfg(id),r=R(id),out=m=>log(id,m,'sys');if(!c||r.testing)return;r.testing=true;
 try{out('Connection test for '+c.host+':'+c.port+' (node '+process.versions.node.split('.')[0]+', mineflayer '+(pkgVer('mineflayer')||'?')+', newest version supported: '+(supportedVers()[0]||'?')+')');
  const t=await resolveTarget(c.host,c.port);out('Address: '+t.h+':'+t.p);
  const t0=Date.now(),pg=await pingServer(c.host,t,7000);
  if(!pg){out('Result: the server did not answer the status ping. It is offline / still starting, the address or port is wrong, or it blocks this host.');diag(id,'test','error','Server does not answer','The status ping to '+t.h+':'+t.p+' got no answer.','Make sure the server is running (Aternos: start it in the dashboard) and that "server" in panel.json is exactly ip:port. The bots keep trying.',false);return}
  out('Server answered in '+(Date.now()-t0)+' ms: "'+pg.name+'", protocol '+pg.protocol+', '+(pg.online!=null?pg.online+'/'+pg.max+' players, ':'')+'MOTD: '+(pg.motd||'-'));
  r.pg=pg;const l=versionCandidates(c,pg,r);out('Versions the bot will try: '+(l.slice(0,6).join(', ')||'automatic'));
  const nm=(String(pg.name).match(/\d+\.\d+(?:\.\d+)?/g)||[]).pop(),top=supportedVers()[0];
  if(nm&&top&&verCmp(nm,top)>0)out('Warning: the server ('+nm+') is newer than the installed mineflayer supports ('+top+'). Redeploy to update it; the server needs ViaVersion until then.');
  else out('Result: the server is reachable and its version is supported. If the bot still cannot stay, the server kicks it (whitelist / online-mode / anti-bot): the kick reason is printed in this console and explained in Logs.')
 }catch(e){out('Test failed: '+e.message)}finally{r.testing=false}}
// invalid-movement guard: if the server keeps correcting my position, stop and turn sprint off; never sprint when hungry
const SKF=path.join(DDIR,'skin-done.json');let SKD={};try{SKD=JSON.parse(fs.readFileSync(SKF,'utf8'))}catch{}
function skinSend(id,bot,force){const c=cfg(id),S=(c&&c.skin)||{};if(!S.url||!bot||!bot.entity)return false;const cmd=String(S.command||'/skin url {url}').replace('{url}',S.url);bot.chat(cmd);SKD[String(c.username).toLowerCase()]=Date.now();try{fs.mkdirSync(DDIR,{recursive:true});fs.writeFileSync(SKF,JSON.stringify(SKD))}catch{}log(id,'Skin command sent: '+cmd,'ok');return true}
function skinOnce(id,bot){const c=cfg(id),S=(c&&c.skin)||{};if(S.auto===false||!S.url||SKD[String(c.username).toLowerCase()])return;skinSend(id,bot)}
// AuthMe without chat prompts (login / register shown only as a menu): try /login first, the reply triggers /register by itself
function authProbe(id,bot){const r=R(id),c=cfg(id),A=(c&&c.authMe)||{};if(!c||r.bot!==bot||!A.enabled||A.probe===false||r.au.reg||r.au.log||r.dlgSeen)return;
 r.au.log++;r.au.t=Date.now();log(id,'[auth] sending /login');bot.chat('/login '+authPass(c))}
// 1.21.6+ dialog windows with text fields (register: password + the same password again, login: password)
let NBTL=null;try{NBTL=require('prismarine-nbt')}catch{}
const simp=x=>{try{return NBTL&&x&&typeof x==='object'&&x.type&&x.value!==undefined?NBTL.simplify(x):x}catch{return x}};
function findDlg(o,d){d=d||0;if(!o||typeof o!=='object'||d>6)return null;if(o.type&&o.value!==undefined&&!Array.isArray(o))o=simp(o);if(!o||typeof o!=='object'||Array.isArray(o))return null;if(o.inputs||o.actions||o.yes||o.action||o.body||o.title)return o;for(const k of Object.keys(o)){const x=findDlg(o[k],d+1);if(x)return x}return null}
function dialogAuth(id,bot,data,meta){const r=R(id),c=cfg(id),A=(c&&c.authMe)||{};r.dlgSeen=true;const dlg=findDlg(data);let dump='';try{dump=JSON.stringify(dlg||simp(data)).slice(0,900)}catch{}
 log(id,'[dialog] '+meta.name+' '+dump,'sys');if(!dlg||!A.enabled||(++r.dlgN)>8)return;
 const pw=authPass(c),vals={};for(const it of(Array.isArray(dlg.inputs)?dlg.inputs:[])){const key=String(it.key||it.id||''),lb=(plainText(it.label||'')+' '+key).toLowerCase();vals[key]=/mail/.test(lb)?(A.email||''):pw}
 const lab=a=>plainText((a&&(a.label||a.text))||''),acts=[];if(dlg.yes)acts.push(dlg.yes);if(Array.isArray(dlg.actions))acts.push(...dlg.actions);if(dlg.action)acts.push(dlg.action);
 const good=acts.find(a=>/regist|log ?in|sign|confirm|submit|enter|accept|\bok\b|yes|play|join|continue|send/i.test(lab(a)))||acts[0];if(!good){log(id,'[dialog] no button found','warn');return}
 const act=good.action||good,type=String(act.type||'').replace('minecraft:','');
 setTimeout(()=>{if(r.bot!==bot)return;try{
  if(type==='run_command')bot.chat('/'+String(act.command||'').replace(/^\//,''));
  else if(type==='dynamic/run_command')bot.chat('/'+String(act.template||'').replace(/\$\(([^)]+)\)/g,(_,k)=>vals[k]!=null?vals[k]:'').replace(/^\//,''));
  else if((type==='dynamic/custom'||type==='custom')&&NBTL){const pl=Object.assign({},act.additions||act.payload||{},type==='dynamic/custom'?vals:{});bot._client.write('custom_click_action',{id:String(act.id),payload:NBTL.comp(Object.fromEntries(Object.entries(pl).map(([k,v])=>[k,typeof v==='number'?NBTL.int(v):NBTL.string(String(v))])))})}
  else{log(id,'[dialog] button type not supported: '+type,'warn');return}
  log(id,'[dialog] answered "'+lab(good)+'"','ok')}catch(e){log(id,'[dialog] '+e.message,'err')}},900+Math.random()*500)}
function guardMove(id){const r=R(id),bot=r.bot;if(!bot)return;let hits=[];
 bot.on('forcedMove',()=>{const n=Date.now();hits=hits.filter(t=>n-t<6000);hits.push(n);if(hits.length>=4&&!r.rubber){r.rubber=true;r.noSprint=true;r.manualUntil=n+15000;
  try{bot.pathfinder&&bot.pathfinder.setGoal(null);['forward','back','left','right','jump','sprint','sneak'].forEach(k=>bot.setControlState(k,false))}catch{}
  diag(id,'rubber','warn','Server rejects my movement','The server keeps moving me back (invalid movement: lag, anti-cheat, or sprinting while hungry).','sprint is off for this session and I stand still for 15 s, then walk normally.',true);setTimeout(()=>{r.rubber=false},20000)}});
 r.timers.push(setInterval(()=>{try{const mv=bot.pathfinder&&bot.pathfinder.movements,lv=cfg(id)||{};if(mv)mv.allowSprinting=!!(lv.roam&&lv.roam.sprint)&&!r.noSprint&&bot.food>6}catch{}},2000))}
function setMove(id,on){const r=R(id),bot=r.bot,c=cfg(id);if(!c)return;
 if(on){r.stat=false;r.calm=false;if(bot&&bot.entity&&isOn(id)&&!r.movingOk){bot.physicsEnabled=true;r.movingOk=true;afk(id);roam(id);extras(id);guardMove(id)}}
 else{r.stat=true;r.movingOk=false;if(bot){try{bot.physicsEnabled=false;bot.clearControlStates();if(bot.pathfinder)bot.pathfinder.setGoal(null)}catch{}clr(r)}}}
// ---------- cleaner: keeps RAM and storage low by itself, silently ----------
let GC=global.gc||null;if(!GC){try{require('v8').setFlagsFromString('--expose_gc');GC=require('vm').runInNewContext('gc')}catch{}}
function maintenance(deep){try{const now=Date.now();
 for(const c of cfgs){const r=R(c.id);if(r.diag&&r.diag.length>20)r.diag.splice(0,r.diag.length-20);
  for(const m of[r.dg,r.cd])if(m)for(const k of Object.keys(m))if(now-m[k]>1800000)delete m[k];
  if(r.pk&&r.pk.length>8)r.pk.length=8;const b=r.bot;
  if(b&&deep&&b.players){const n=Object.keys(b.players);if(n.length>150)for(const k of n.slice(0,n.length-150))delete b.players[k]}}
 const m=process.memoryUsage(),tot=os.totalmem();
 if(GC&&(deep||m.rss>tot*0.55||m.heapUsed>m.heapTotal*0.85))GC();
 if(m.rss>tot*0.7)for(const c of cfgs){for(const l of[R(c.id).lg,R(c.id).dl])if(l&&l.lines&&l.lines.length>100)l.lines.splice(0,l.lines.length-100)}
 try{const d=path.join(DDIR,'auth-cache');if(deep&&fs.existsSync(d))for(const f of fs.readdirSync(d)){const q=path.join(d,f);const st=fs.statSync(q);if(st.isDirectory()&&!cfgs.some(c=>c.id===f)&&now-st.mtimeMs>30*864e5)fs.rmSync(q,{recursive:true,force:true})}}catch{}
}catch{}}
setInterval(()=>maintenance(false),60000);setInterval(()=>maintenance(true),600000);
function restartBot(id){const r=R(id);if(!cfg(id))return;r.restarting=true;r.fails=0;r.nextTry=Date.now()+3000;if(r.bot){r.want=true;try{r.bot.quit()}catch{}}else if(r.status!=='connecting')r.status='reconnecting'}

// ---------- panel console commands (start with !) ----------
async function runCmd(id,line){const r=R(id),bot=r.bot,c=cfg(id),a=line.trim().split(/\s+/),cmd=(a.shift()||'').toLowerCase(),on=!!(bot&&bot.entity),out=m=>log(id,m,'sys'),rc=rotCfg();
 const need=()=>on||(out('The bot is offline.'),false);const dirs=['N','NE','E','SE','S','SW','W','NW'];
 try{switch(cmd){
 case'':case'help':case'?':out('Panel commands (start with !):  !status  !pos  !hp  !players  !nearby  !inv  !test  !version  !shift  !rotate  !group  !roam on|off  !sprint on|off  !goto x y z  !look  !restart  !start  !stop  !clear');out('Plain text is sent as chat.  /command is sent as a Minecraft command.');break;
 case'status':out('Status: '+r.status+(on?' | '+fp(bot.entity.position)+' | HP '+Math.round(bot.health)+'/20 | Food '+bot.food+'/20 | Minecraft '+bot.version+' | online '+dur((Date.now()-r.since)/1000):''));break;
 case'pos':case'where':if(need())out('Position: '+fp(bot.entity.position)+(bot.game&&bot.game.dimension?' ('+String(bot.game.dimension).replace('minecraft:','')+')':''));break;
 case'hp':case'health':if(need())out('Health '+Math.round(bot.health)+'/20, food '+bot.food+'/20');break;
 case'players':if(need()){const n=Object.keys(bot.players||{});out(n.length+' players: '+n.slice(0,40).join(', '))}break;
 case'nearby':if(need()){const rd=radar(id);out(rd.ents&&rd.ents.length?rd.ents.slice(0,10).map(e=>e.n+' '+Math.round(e.d)+'m '+dirs[Math.round(((Math.atan2(e.dx,-e.dz)*180/Math.PI)+360)%360/45)%8]).join(' | '):'Nobody nearby (radar range '+rd.range+' m)')}break;
 case'inv':if(need()){const it=bot.inventory.items();out(it.length?it.slice(0,20).map(i=>i.name+' x'+i.count).join(', '):'Inventory is empty')}break;
 case'test':await connTest(id);break;
 case'skin':if(need())out(skinSend(id,bot,true)?'Skin command sent.':'No skin URL in the config (skin.url).');break;
 case'gm':case'gamemode':if(need()&&/^(survival|creative|spectator|adventure)$/.test(a[0]||'')){bot.chat('/gamemode '+a[0]);out('Game mode: '+a[0])}else if(on)out('Use: !gm survival|creative|spectator|adventure');break;
 case'unfreeze':setMove(id,true);out('Movement is on.');break;
 case'freeze':setMove(id,false);out('Movement is off (safe mode).');break;
 case'clean':maintenance(true);out('Cleaned. Memory in use: '+Math.round(process.memoryUsage().rss/1048576)+' MB');break;
 case'discord':notify(id,'test','Test message from the panel',0x5865f2);out('Test message queued - see the Discord console.');break;
 case'version':out('Minecraft '+(on?bot.version:(r.verSel||'auto'))+(r.pg?' | server: '+r.pg.name:''));break;
 case'shift':case'rot':case'time':{const si=shiftInfo(id);out('Shift: '+si.role+(si.eta?' ('+dur(si.eta)+')':'')+' | mode '+RS.mode+(RS.groupNextIn!=null?' | next group time in '+dur(RS.groupNextIn):''));break}
 case'rotate':if(!rc.enabled||eligible().length<2)out('Shifts need rotation enabled and at least 2 bots.');else{RS.armed=true;RS.since=Date.now()-rc.stay;out('Shift change requested, the next bot joins first.')}break;
 case'group':case'all':{const mm=Math.max(1,+a[0]||rc.gmin);RS.force=Date.now()+mm*60000;out('Group time started: all bots join for '+mm+' min, then the shifts start again. (!group <minutes>)');break}
 case'roam':if(a[0]==='on'||a[0]==='off'){r.roamPause=a[0]==='off';if(r.roamPause)try{bot&&bot.pathfinder&&bot.pathfinder.setGoal(null)}catch{}out('Roaming '+a[0])}else out('Roaming is '+(r.roamPause?'off':'on')+'. Use !roam on|off');break;
 case'sprint':if(need()&&ensurePF(id)&&(a[0]==='on'||a[0]==='off')){bot.pathfinder.movements.allowSprinting=a[0]==='on';out('Sprint '+a[0])}else if(on)out('Use !sprint on|off');break;
 case'goto':{if(!need())break;const n=a.map(Number);if(n.length<3||n.some(isNaN))return out('Use: !goto x y z');if(!ensurePF(id))return out('Pathfinder is not available.');r.manualUntil=Date.now()+60000;bot.pathfinder.setGoal(new pathfinderLib.goals.GoalNear(n[0],n[1],n[2],1));out('Walking to '+n.join(', '));break}
 case'look':if(need()){const x=near(bot,e=>e.type==='player',30);if(x){bot.lookAt(x.e.position.offset(0,1.6,0));out('Looking at '+x.e.username)}else out('No player nearby')}break;
 case'restart':restartBot(id);out('Restarting the connection...');break;
 case'start':r.manual=false;r.nextTry=0;out('Bot enabled (back in the shifts).');break;
 case'stop':r.manual=true;stop(id);out('Bot disabled (it leaves and is skipped in the shifts). Use !start to enable it again.');break;
 case'clear':LG(id).clear();break;
 default:out('Unknown command "!'+cmd+'". Type !help')}}catch(e){out('Command failed: '+e.message)}}

const KEYS=['forward','back','left','right','jump','sprint','sneak'];
function ctl(bot,b){try{if(bot.pathfinder&&bot.pathfinder.goal)bot.pathfinder.setGoal(null)}catch{}
const t=()=>near(bot,e=>e.type==='player'||HOSTILE.has(e.name),5);
 if(b.clear)bot.clearControlStates();
 else if(KEYS.includes(b.key))bot.setControlState(b.key,!!b.value);
 else if(b.key==='turn')bot.look(bot.entity.yaw+(+b.value||0),bot.entity.pitch,false);
 else if(b.do==='attack'){const x=t();if(x)bot.attack(x.e)}
 else if(b.do==='use')bot.activateItem();
 else if(b.do==='slot')bot.setQuickBarSlot(Math.max(0,Math.min(8,+b.value)));
 else if(b.do==='drop'){const i=bot.inventory.items().find(i=>i.slot===+b.value);if(i)bot.tossStack(i)}
 else if(b.do==='lookat'){const x=near(bot,e=>e.type==='player',30);if(x)bot.lookAt(x.e.position.offset(0,1.6,0))}
 else if(b.do==='respawn')bot.respawn()}
// ---------- optional password gate (only if PANEL_PASSWORD env is set) ----------
const sess=new Map(),fails={};
const authed=q=>{if(!PASS)return true;const m=/ibp=(\w+)/.exec(q.headers.cookie||'');return !!m&&(sess.get(m[1])||0)>Date.now()};
const okpw=p=>{const a=crypto.createHash('sha256').update(String(p)).digest(),b=crypto.createHash('sha256').update(PASS).digest();return crypto.timingSafeEqual(a,b)};
const body=q=>new Promise(res=>{let s='';q.on('data',d=>{s+=d;if(s.length>1e6)q.destroy()});q.on('end',()=>{try{res(JSON.parse(s||'{}'))}catch{res({})}})});
http.createServer(async(q,s)=>{
 const u=q.url.split('?')[0],json=(o,c=200,h={})=>{s.writeHead(c,{'Content-Type':'application/json',...h});s.end(JSON.stringify(o))};
 try{
 if(u==='/'||u==='/index.html'){s.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return s.end(fs.readFileSync(path.join(__dirname,'index.html')))}
 if(u==='/logo'){const MT={'.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'};for(const n of['logo.png','logo.svg','logo.jpg','logo.jpeg','logo.webp','logo.gif'])for(const dr of[CDIR,__dirname]){const f=path.join(dr,n);if(fs.existsSync(f)){s.writeHead(200,{'Content-Type':MT[path.extname(n)],'Cache-Control':'no-cache'});return s.end(fs.readFileSync(f))}}return json({error:'no logo'},404)}
 if(u==='/api/login'&&q.method==='POST'){const b=await body(q),ip=q.socket.remoteAddress,f=fails[ip]||{n:0,t:0};
  if(f.n>=5&&Date.now()-f.t<60000)return json({error:'Too many attempts, wait 1 minute'},429);
  if(PASS&&okpw(b.password||'')){const t=crypto.randomBytes(24).toString('hex');sess.set(t,Date.now()+30*864e5);delete fails[ip];return json({ok:1},200,{'Set-Cookie':'ibp='+t+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000'})}
  fails[ip]={n:f.n+1,t:Date.now()};return json({error:'Wrong password'},401)}
 if(u==='/health')return json({ok:1,up:Math.floor((Date.now()-T0)/1000)});
 if(!authed(q))return json({error:'auth'},401);
 if(builder&&(u==='/builder'||u.startsWith('/builder/')))return builder(q,s);
 if(u==='/api/state'){const qs=new URLSearchParams(q.url.split('?')[1]||''),id=qs.get('bot'),after=+qs.get('after')||0,out={bots:cfgs.concat([...EXTRA.values()]).map(view),up:Math.floor((Date.now()-T0)/1000),sys:sysInfo()};
  if(id&&cfg(id)){const lg=LG(id),all=lg.getLines(),last=all.length?all[all.length-1].n:0,rs=after>last;out.logs={lines:(rs?all:all.filter(x=>x.n>after)).slice(-500),last,reset:rs||after===0};out.radar=radar(id);if(qs.get('dafter')!=null){const dl=DL(id),da=dl.getLines(),dlast=da.length?da[da.length-1].n:0,dafter=+qs.get('dafter')||0,drs=dafter>dlast;out.discord={lines:(drs?da:da.filter(x=>x.n>dafter)).slice(-300),last:dlast,reset:drs||dafter===0}}}
  return json(out,200,{'Cache-Control':'no-store'})}
if(u==='/api/bots'&&q.method==='GET')return json(cfgs.map(view));
 if(u==='/api/group'&&q.method==='POST'){const b=await body(q),rc=rotCfg(),now=Date.now(),a=String(b.action||'');
  if(a==='all'){const mm=b.minutes==null?rc.gmin:+b.minutes;cfgs.forEach(c=>{const r=R(c.id);r.manual=false;r.nextTry=0});RS.force=now+(mm>0?mm*60000:3650*864e5);return json({ok:1})}
  if(a==='shifts'){RS.force=0;return json({ok:1})}
  if(a==='rotate'){if(!rc.enabled||eligible().length<2)return json({error:'Switching needs at least 2 enabled bots'},400);RS.armed=true;RS.since=now-rc.stay;return json({ok:1})}
  if(a==='startall'){cfgs.forEach(c=>{const r=R(c.id);r.manual=false;r.nextTry=0});return json({ok:1})}
  if(a==='stopall'){RS.force=0;cfgs.forEach(c=>{R(c.id).manual=true;stop(c.id)});return json({ok:1})}
  if(a==='gamemode'||a==='skin'){let i=0;for(const c of cfgs){const bt=R(c.id).bot;if(bt&&bt.entity&&isOn(c.id)){const k=i++;setTimeout(()=>{if(R(c.id).bot!==bt)return;if(a==='skin')skinSend(c.id,bt,true);else if(/^(survival|creative|spectator|adventure)$/.test(b.mode)){bt.chat('/gamemode '+b.mode);log(c.id,'> /gamemode '+b.mode,'cmd')}},k*1500)}}return json({ok:1})}
  return json({error:'bad'},400)}
 if(u==='/api/clear'&&q.method==='POST'){const b=await body(q);if(cfg(b.id)){LG(b.id).clear();return json({ok:1})}return json({error:'no bot'},404)}
 if(u==='/api/reload'&&q.method==='POST'){loadAll();return json({ok:1,bots:cfgs.length})}

 m=u.match(/^\/api\/bots\/([\w-]+)\/(\w+)$/);if(!m||q.method!=='POST')return json({error:'not found'},404);
 const [,id,act]=m,b=await body(q),c=cfg(id);if(!c)return json({error:'no bot'},404);
 if(act==='start'){const r=R(id);r.manual=false;r.nextTry=0;return json({ok:1})}
 if(act==='stop'){R(id).manual=true;stop(id);return json({ok:1})}
 if(act==='restart'){restartBot(id);return json({ok:1})}
 if(act==='gamemode'){const bt=R(id).bot,m=String(b.mode||'');if(!bt||!bt.entity)return json({error:'bot offline'},400);if(!/^(survival|creative|spectator|adventure)$/.test(m))return json({error:'bad mode'},400);bt.chat('/gamemode '+m);log(id,'> /gamemode '+m,'cmd');return json({ok:1})}
 if(act==='skin'){const bt=R(id).bot;if(!bt||!bt.entity)return json({error:'bot offline'},400);if(!skinSend(id,bt,true))return json({error:'No skin URL in the config (skin.url)'},400);return json({ok:1})}
 if(act==='movement'){setMove(id,!!b.value);return json({ok:1})}
 if(act==='showchat'){R(id).showChat=!!b.value;return json({ok:1})}
 if(act==='chat'){const tx=String(b.text||'').trim().slice(0,256);if(!tx)return json({error:'empty'},400);
  if(tx[0]==='!'){log(id,tx,'cmd');await runCmd(id,tx.slice(1));return json({ok:1})}
  const bt=R(id).bot;if(!bt||!bt.entity)return json({error:'bot offline'},400);bt.chat(tx);log(id,'> '+tx,'cmd');return json({ok:1})}
 const bot=R(id).bot;if(!bot||!bot.entity)return json({error:'bot offline'},400);
 if(act==='roam'){const r=R(id);r.roamPause=!b.value;if(r.roamPause)try{bot.pathfinder&&bot.pathfinder.setGoal(null)}catch{}return json({ok:1,roaming:!r.roamPause})}
 if(act==='control'){const r=R(id),mv=(KEYS.includes(b.key)&&b.value)||b.key==='turn'||b.do==='attack'||b.do==='lookat';
  if(isSpec(bot)&&KEYS.includes(b.key)){if(b.value){const T={forward:'^ ^ ^3',back:'^ ^ ^-3',left:'^3 ^ ^',right:'^-3 ^ ^',jump:'^ ^3 ^',sneak:'^ ^-3 ^'}[b.key];if(T&&Date.now()-(r.tpAt||0)>250){r.tpAt=Date.now();bot.chat('/tp @s '+T)}}return json({ok:1})}
  if(mv&&r.stat)return json({error:'Safe mode: movement is off. Press the Movement button to turn it on.'},400);if(mv&&!r.movingOk)return json({error:'Wait a few seconds after joining'},400);
  r.manualUntil=Date.now()+30000;ctl(bot,b);return json({ok:1})}
 json({error:'bad'},400)}catch(e){json({error:e.message},500)}
}).listen(PORT,'0.0.0.0',()=>{console.log('Its Bot Panel -> http://localhost:'+PORT+'  ('+cfgs.length+' bot configs loaded)');
 setTimeout(engine,800);setInterval(engine,1000)});

// ---------- builder bots use the same join system as the panel ----------
global.PANEL={join(id,o,hook){const c=merge(DEFAULTS,{});
  Object.assign(c,{id,name:o.username,username:o.username,host:o.host,port:o.port,version:o.version,auth:o.auth,enabled:true,err:'',file:'builder',joinWaitSeconds:5,hook});
  c.authMe.password=o.password;EXTRA.set(id,c);const r=R(id);r.want=true;r.manual=false;r.nextTry=0;start(id,true)},
 leave(id){if(!EXTRA.has(id))return;stop(id);EXTRA.delete(id)}};
var builder=null;try{builder=require('./builder')}catch(e){console.log('Builder load nahi hua: '+e.message)}
