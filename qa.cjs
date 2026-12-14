const fs = require("fs"),
  { chromium } = require("playwright-core");
let src = fs.readFileSync("game.js", "utf8").replace(
  "frame(last)",
  `
update(.02)
let results=[]
function ok(cond,msg){if(!cond)throw Error(msg);results.push(msg)}
const towers=solids.filter(b=>b.levels>=13)
ok(towers.length>=20&&towers.some(b=>b.levels===35),'skyline '+towers.length+' towers')
ok(towers.some(b=>dist(player,b)<220&&b.levels>=20),'visible high-rise near spawn')
ok(solids.every(b=>!b.spec||!b.levels),'original landmarks retained')
ok(solids.filter(s=>s.spec?.base===18).length===17,'17 blocks')
for(let b of blocks)ok(elevations.has(b.base),b.name)
for(let e of edges)for(let i=0;i<e.l;i++)if(blocked(pt(e.a.x+e.u*i,e.a.z+e.v*i),2))throw Error('blocked '+e.name+' '+e.a.x+' '+e.a.z)
ok(true,'all roads open')
press('f');update(.02);ok(foot,'walk')
let p=peds[0]
let reset=(d)=>{p.state=null;p.hits=0;p.stun=0;p.dir=1;p.s=12;p.e={a:pt(player.x+6.64,player.z-12+d),l:24,u:0,v:1,w:10};place(p.g,pt(player.x,player.z+d),0)}
yaw=heading=0;reset(.8);keys.w=true;let z0=player.z;update(.06);keys={};ok(player.z<z0+.13,'ped blocks walk')
for(let k of ['j','l','k']){
reset(1.1);press(k);keys={};for(let i=0;i<6;i++)update(.05)
ok(p.stun>0,'contact '+k);for(let i=0;i<10;i++)update(.05)
}
press('f');ok(!foot,'board');yaw=heading=0;reset(3);speed=48;z0=player.z;update(.06);ok(speed===0&&player.z<z0+.45,'ped blocks car')
const original=player,originalYaw=yaw,people=peds.splice(0),cars=traffic.splice(0)
const allShapes=new Set()
for(let x=0;x<1200;x+=12)for(let z=0;z<816;z+=12)for(let b of nearby({x,z}))allShapes.add(b)
for(let [color,label] of [[0x55443a,'trees'],[0x596374,'lamps'],[0x938882,'planters'],[0x434956,'bollards'],[0x829eaa,'bus shelter'],[0x4d5561,'signal pole'],['building','buildings']]){
let group=[...allShapes].filter(b=>b.color===color)
ok(group.length>0&&group.every(b=>blocked(b,.01)),'registered '+label+' '+group.length)
}
for(let [i,angle] of [0,.44,-.66].entries()){
let center=pt(477+32*i,381+3.3*i)
let base=.5*PI-.1;let a=base+angle
let pole=i===2
register(center.x,center.z,pole?.15:7,pole?.15:.32,base,4,'probe')
player=pt(center.x-sin(a)*5.5,center.z-cos(a)*5.5);speed=48;yaw=a
ok(!obstructed(carBody(player,yaw)),'clear approach')
for(let n=0;n<4;n++)movePlayer(.06,0)
ok(speed===0&&dist(player,center)>2.48&&!obstructed(carBody(player,yaw)),'high speed stop '+i)
let impact=player
keys={s:true};for(let j=0;j<12;j++)update(.04)
ok(speed<0&&dist(impact,player)>.98,'reverse '+i)
keys={};let old=player;player=pt(center.x-sin(a)*2.35,center.z-cos(a)*2.35);yaw=a;speed=-5
movePlayer(.06,0)
ok(dist(player,center)>2.55,'escape overlap '+i)
foot=true;park=old;parkYaw=a;player=pt(center.x-sin(a)*1.7,center.z-cos(a)*1.7);speed=8
for(let n=0;n<6;n++)movePlayer(.06,0)
ok(!obstructed(personBody(player))&&(center.x-player.x)*sin(base)+(center.z-player.z)*cos(base)>.32,'foot stop '+i)
foot=false
}
for(const kind of Object.keys(types)){
 let b=[...allShapes].find(o=>o.owner?.kind===kind)
 ok(b&&b.owner.parts.length>0,'mesh + collider '+kind)
 damage.strike(b,pt(b.x+1,b.z+1),0,10,'melee')
 ok(b.owner.hp===types[kind][1]-10&&!b.disabled,'partial damage '+kind)
 damage.strike(b,pt(b.x+1,b.z+1),0,250,'car')
 ok(kind==='building'?!b.disabled:b.owner.dead&&b.owner.bodies.every(o=>o.disabled),'break state '+kind)
}
function fixture(kind,x,z){
 let target=damage.group(kind),b=register(x,z,.3,.3,0,2,kind)
 damage.attach(target,b)
 return b
}
let obj=fixture('post',580,392)
player=pt(580,388);yaw=0;speed=32;foot=false;movePlayer(.06,0)
ok(obj.disabled&&speed===0,'vehicle breaks post')
speed=28;for(let j=0;j<3;j++)movePlayer(.06,0)
ok(player.z>392,'broken post is passable')
foot=true;park=pt(553,390);parkYaw=0
player=pt(582,391);yaw=heading=0;keys={};action=pending='';chain=0;comboTime=0
obj=fixture('lamp',582,392.1)
function perform(k,count){press(k);keys={};for(let j=0;j<count;j++)update(.025)}
perform('j',14);perform('j',14);ok(chain===2,'double hit')
perform('l',16);ok(finisher&&obj.disabled&&chain===3,'spinning finisher')
for(let n=0;n<14;n++)update(.025)
obj=fixture('glass',582,394)
let idleRing=walker.device.halo.scale.x
perform('k',3)
ok(walker.device.halo.scale.x>idleRing&&shots.length===1,"pulse opens on release")
ok(shots[0].o.children.length>=5,"pulse core, rings and trail")
for(let i=0;i<11;i++)update(.025)
ok(obj.disabled&&shots.length===0,'pulse shatters glass')
ok(walker.limbs.every(l=>l.ankle.children.length&&Number.isFinite(l.ankle.rotation.x)),'animated feet')

let prevZ=player.z;perform('q',15);ok(player.z>prevZ+2,'dash')
obj=fixture('building',582,player.z+1.3)
for(let i=0;i<15;i++)update(.025)
perform('q',16);ok(player.z<obj.z&&!obj.disabled,'dash respects walls')
foot=false;action=pending='';chain=0;comboTime=0;damageTime=0;updateEffects(.01)


player=original;yaw=heading=originalYaw;speed=0;keys={};peds.push(...people);traffic.push(...cars)


press('f');keys={};function frames(n){for(let i=0;i<n;i++)update(.025)}
press('e');keys={}
let rival=peds.find(o=>o.training)
ok(!!rival,'sparring partner spawned');ok(rival.g.cue&&rival.g.details,'rival animation and warning effects')
let seen=new Set(),far=0,knock=false
for(let i=0;i<480;i++){
  frames(1)
  if(rival.state)seen.add(rival.state+(rival.state==='strike'&&rival.kick?'Kick':''))
  if(rival.state==='back')far=Math.max(far,dist(player,rival.g.position))
  knock||=getup>0
}
ok(seen.has('ready')&&seen.has('strike')&&seen.has('strikeKick'),'rival winds up, punches and kicks')
ok(seen.has('back')&&far>2.1,'rival retreats after attack')
ok(knock&&balance===3&&!getup,'player knockdown and recovery')
ok(!peds.includes(rival),'sparring ends cleanly')
press('e');keys={};rival=peds.find(o=>o.training)
for(let i=0;i<100&&rival.state!=='ready';i++)frames(1)
frames(13);press('q');keys={};frames(17)
ok(balance===3&&!stagger,'dodge avoids incoming blow')
press('e');keys={};frames(50)
ok(!peds.some(o=>o.training),'cancel sparring')
player=pt(544,580);yaw=heading=0
let testNPC={g:person(0xff692e),e:nearest(player).e,s:8,t:0,dir:1}
place(testNPC.g,pt(544,581.12),PI);peds.push(testNPC)
perform('j',14);ok(testNPC.state==='hurt','ped reacts to hit')
frames(40);ok(testNPC.state==='strike'&&balance===2,'ped counterattack lands')
frames(14);ok(testNPC.state==='back','ped backs off')
place(testNPC.g,pt(544,581.12),PI)
react(testNPC,0,true)
ok(testNPC.state==='fall','third point knocks down')
frames(23);ok(testNPC.state==='down','down pose held')
let beforeHit=testNPC.timer;react(testNPC,0,true);ok(testNPC.timer===beforeHit&&testNPC.state==='down','downed NPC ignores hits')
frames(58);ok(testNPC.state==='rise','NPC begins standing')
frames(35);ok(testNPC.state==='leave','recovered NPC withdraws')
frames(74);ok(!testNPC.state,'NPC resumes walking')
scene.remove(testNPC.g);peds.splice(peds.indexOf(testNPC),1)
foot=false;player=original;speed=0;keys={};yaw=heading=originalYaw;park=original;frames(1)


window.qa=results
press('f');reset(1.1);chain=0;comboTime=0;press('j');keys={};update(.025);press('j');press('l');keys={};for(let i=0;i<40;i++)update(.025);ok(finisher&&chain>=3,'buffered JJL');cam.position.set(player.x-3.4,1.86,player.z-.9);document.getElementById("notice").hidden=true;cam.lookAt(player.x,1.04,player.z+.65);renderer.render(scene,cam)
`,
);
let js = require("esbuild").buildSync({
  stdin: { contents: src, resolveDir: process.cwd() },
  bundle: true,
  write: false,
  minify: true,
}).outputFiles[0].text;
let html = fs
  .readFileSync("ui.html", "utf8")
  .replace("MAPDATA", fs.readFileSync("map.png").toString("base64"))
  .replace("/*CODEHERE*/", () => js);
(async () => {
  let b = await chromium.launch({
    executablePath: process.env.CHROME_PATH || chromium.executablePath(),
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    let p = await b.newPage({ viewport: { width: 900, height: 540 } });
    p.on("pageerror", (e) => console.error(e.message, e.stack?.slice(0, 180)));
    await p.setContent(html);
    let r = await p.evaluate(() => window.qa);
    console.log(r?.length, "checks",r?.slice(-16));
    if (!r) throw Error("failed");
    await p.screenshot({ path: "action.jpg" });
  } finally {
    await b.close();
  }
})();
