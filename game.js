(function(){
'use strict';
var W=1280,H=800,WORLD_W=3200,WORLD_H=2133,PORTRAIT=false; // whole scene map over ~3x3 screens, no tiling
function A(n){return (window.__A&&window.__A[n])||('assets/'+n);}
var cv=document.getElementById('game'),ctx=cv.getContext('2d');
var stageEl=document.getElementById('stage'),stageScale=1;
// Contain-fit the whole 1280x800 stage: scale only, never crop/stretch.
// Uses visualViewport (iOS Safari URL bar) and safe-area insets (notch).
function safeInset(name){try{var v=parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));return isNaN(v)?0:v;}catch(e){return 0;}}
function fit(){
  var vv=window.visualViewport;
  var vw=vv?vv.width:innerWidth, vh=vv?vv.height:innerHeight;
  var sl=safeInset('--sal'),sr=safeInset('--sar'),st=safeInset('--sat'),sb=safeInset('--sab');
  var aw=Math.max(1,vw-sl-sr), ah=Math.max(1,vh-st-sb);
  var aspect=aw/ah;
  // Portrait: true vertical play. The stage itself becomes portrait-shaped
  // (taller camera window over the map), so the game fills the phone screen
  // instead of shrinking into a letterbox. Landscape keeps 1280x800.
  PORTRAIT=aspect<1;
  var nW,nH;
  if(PORTRAIT){nH=1280;nW=Math.max(540,Math.min(820,Math.round(1280*aspect)));}
  else{nW=1280;nH=800;}
  if(nW!==W||nH!==H){
    W=nW;H=nH;
    stageEl.style.width=W+'px';stageEl.style.height=H+'px';
    cv.width=W;cv.height=H;
    if(typeof S!=='undefined'&&S&&S.cam){S.cam.x=Math.max(0,Math.min(WORLD_W-W,S.p.x-W/2));S.cam.y=Math.max(0,Math.min(WORLD_H-H,S.p.y-H/2));}
  }
  document.body.classList.toggle('portrait',PORTRAIT);
  stageScale=Math.min(aw/W,ah/H);
  stageEl.style.left='calc(50% + '+((sl-sr)/2)+'px)';
  stageEl.style.top='calc(50% + '+((st-sb)/2)+'px)';
  stageEl.style.transform='translate(-50%,-50%) scale('+stageScale+')';
  if(typeof layoutSelectFaces==='function')layoutSelectFaces();
}
addEventListener('resize',fit);
addEventListener('orientationchange',function(){setTimeout(fit,60);setTimeout(fit,350);});
if(window.visualViewport){visualViewport.addEventListener('resize',fit);visualViewport.addEventListener('scroll',fit);}
fit();
// Keep actors on the open ground inside the village ring (off houses/pond).
function clampGround(o){var cx=WORLD_W/2,cy=WORLD_H/2,rx=1180,ry=780;
  var dx=(o.x-cx)/rx,dy=(o.y-cy)/ry,d=dx*dx+dy*dy;
  if(d>1){var k=1/Math.sqrt(d);o.x=cx+(o.x-cx)*k;o.y=cy+(o.y-cy)*k;}}
var IMG={};['king-forms.webp','bosses.webp','mobs.webp','bg.webp','scene-carrot-castle.webp','scene-lovely-woods.webp','scene-creepy-caves.webp','scene-super-cup-race.webp','scene-boom-boom-factory.webp','scene-mount-moon.webp','scene-business-corp.webp','cover.jpg','icons.webp','sunny.webp','heroes-a.webp','heroes-b.webp','heads.webp','skill-icons.webp','equipment.webp','ui-icons.webp'].forEach(function(n){var i=new Image();
  // One retry with a cache-buster if a network load fails, so a flaky
  // connection does not leave blank icons/backgrounds for the whole run.
  i.onerror=function(){if(i.dataset.retried)return;i.dataset.retried=1;
    var s=A(n);if(s.indexOf('data:')!==0)i.src=s+(s.indexOf('?')<0?'?':'&')+'retry=1';};
  i.src=A(n);IMG[n]=i;});
document.documentElement.style.setProperty('--cover','url('+A('cover.jpg')+')');
document.documentElement.style.setProperty('--cover-portrait','url('+A('cover-portrait.jpg')+')');
document.documentElement.style.setProperty('--icons','url('+A('icons.webp')+')');
document.documentElement.style.setProperty('--heads','url('+A('heads.webp')+')');
document.documentElement.style.setProperty('--skillicons','url('+A('skill-icons.webp')+')');
document.documentElement.style.setProperty('--equip','url('+A('equipment.webp')+')');
document.documentElement.style.setProperty('--uiicons','url('+A('ui-icons.webp')+')');
document.querySelectorAll('.sceneBg').forEach(function(d){d.style.backgroundImage='url('+A('bg.webp')+')';});
document.getElementById('quizSunny').src=A('sunny.webp');

// ---------- audio ----------
var AC=null,muted=false,bgmMode='',bgmTimer=null,bgmStep=0,bgmAudio=null,bgmFade=null,voiceAudio=null,voiceQueue=[],voiceTimer=null,lastHurtVoice=0;
var BGM_VOL=0.38,sfxBus=null,sfxDuck=1,lastSfx={},coinStep=0,lastCoinT=0;
function bgmVol(){return bgmMode==='calm'?0.20:bgmMode==='king3'?0.42:BGM_VOL;}
function audioInit(){if(!AC){try{AC=new (window.AudioContext||window.webkitAudioContext)();var comp=AC.createDynamicsCompressor();comp.threshold.value=-18;comp.knee.value=24;comp.ratio.value=8;comp.attack.value=.004;comp.release.value=.18;comp.connect(AC.destination);sfxBus=AC.createGain();sfxBus.gain.value=.9;var lp=AC.createBiquadFilter();lp.type='lowpass';lp.frequency.value=5200;sfxBus.connect(lp);lp.connect(comp);}catch(e){}}
  if(AC){if(AC.state==='suspended'){var rp=AC.resume();if(rp&&rp.catch)rp.catch(function(){});}
    // Silent buffer inside the tap gesture: unlocks WebAudio on iOS Safari.
    try{var buf=AC.createBuffer(1,1,22050),src=AC.createBufferSource();src.buffer=buf;src.connect(AC.destination);src.start(0);}catch(e){}}
  ttsWarm();}
function beep(f,d,type,v,slide){if(!AC||muted)return;var o=AC.createOscillator(),g=AC.createGain();o.type=type||'square';o.frequency.value=f;if(slide)o.frequency.exponentialRampToValueAtTime(slide,AC.currentTime+d);g.gain.setValueAtTime((v||.06)*sfxDuck,AC.currentTime);g.gain.exponentialRampToValueAtTime(.001,AC.currentTime+d);o.connect(g);g.connect(sfxBus||AC.destination);o.start();o.stop(AC.currentTime+d);}
function sfx(n){
  var now=performance.now(),gap={hit:110,coin:95,boom:350,skill:250,hurt:300,good:200,select:60,start:300}[n]||0;
  if(gap&&lastSfx[n]&&now-lastSfx[n]<gap)return; // merge/throttle same-type sfx
  lastSfx[n]=now;
  if(n==='hit')beep(360,.055,'triangle',.030,170);
  else if(n==='coin'){if(now-lastCoinT>900)coinStep=0;lastCoinT=now;var f=880*Math.pow(1.059,Math.min(coinStep++,7));beep(f,.06,'sine',.038);setTimeout(function(){beep(f*1.335,.08,'sine',.030);},55);}
  else if(n==='hurt')beep(200,.20,'sawtooth',.055,90);
  else if(n==='good'){[660,880,1100].forEach(function(f,i){setTimeout(function(){beep(f,.13,'triangle',.055);},i*90);});}
  else if(n==='skill')beep(300,.32,'sawtooth',.045,1100);
  else if(n==='boom')beep(110,.42,'sawtooth',.075,42);
  else if(n==='select')beep(740,.09,'square',.045,990);
  else if(n==='start'){[523,659,784,1046].forEach(function(f,i){setTimeout(function(){beep(f,.14,'square',.05);},i*85);});}
}
// Original 8-bit BGM loops (tools/compose_bgm2.py, all composed in-house):
// calm select/shop, field grass/castle/woods/business, mystic cave/moon,
// fast race/factory, boss mid-bosses, king1/2/3 final phases, win.
// Quiz stays silent (read-aloud only); voice lines duck BGM to 35%.
var BGM_NOTES={calm:[330,392,494,392],field:[262,330,392,523,392,330],mystic:[440,392,330,294],
 fast:[294,370,440,587],boss:[196,233,262,233,185,233],king1:[196,233,294,233],
 king2:[196,220,262,311],king3:[185,220,262,349,311],win:[523,659,784,1046]};
function sceneBgm(scene){return (scene==='creepy-caves'||scene==='mount-moon')?'mystic':
  (scene==='super-cup-race'||scene==='boom-boom-factory')?'fast':'field';}
function fadeAudio(a,from,to,ms,done){
  if(!a){if(done)done();return;}
  var t0=performance.now();
  var iv=setInterval(function(){var k=Math.min(1,(performance.now()-t0)/ms);
    try{a.volume=Math.max(0,Math.min(1,from+(to-from)*k));}catch(e){}
    if(k>=1){clearInterval(iv);if(done)done();}},40);
}
function bgm(mode){
  if(bgmMode===mode&&bgmAudio&&!bgmAudio.paused)return;
  bgmMode=mode;
  if(bgmTimer){clearInterval(bgmTimer);bgmTimer=null;}
  var old=bgmAudio;bgmAudio=null;
  if(old)fadeAudio(old,old.volume,0,550,function(){old.pause();});
  if(!mode||muted)return;
  var a=new Audio(A('bgm-'+mode+'.mp3'));
  a.loop=true;a.volume=0;a.preload='auto';
  var p=a.play();
  function ok(){if(bgmMode===mode){bgmAudio=a;fadeAudio(a,0,voiceAudio?bgmVol()*0.35:bgmVol(),650);}}
  if(p&&p.then)p.then(ok).catch(function(){if(bgmMode===mode)synthBgm(mode);});
  else ok();
  a.onerror=function(){if(bgmMode===mode&&bgmAudio!==a)synthBgm(mode);};
}
function synthBgm(mode){ // fallback only if BGM file fails to load
  if(bgmTimer)clearInterval(bgmTimer);
  var notes=BGM_NOTES[mode]||BGM_NOTES.field;bgmStep=0;
  bgmTimer=setInterval(function(){if(muted||!AC)return;beep(notes[bgmStep%notes.length],.32,'triangle',.035);if(bgmStep%2===0)beep(notes[bgmStep%notes.length]/2,.4,'sine',.04);bgmStep++;},340);
}
// TTS warm-up: the first-ever utterance is often swallowed (voices not yet
// loaded / engine cold), which made quiz Q1 silent while Q2 spoke. Warm the
// engine with a silent utterance inside the cover/select tap gesture, load
// voices early, and pick an English voice explicitly.
var ttsWarmed=false,ttsVoice=null,ttsSpoken=0,ttsVoiceHook=false;
function pickTtsVoice(){try{var vs=speechSynthesis.getVoices()||[];
  for(var i=0;i<vs.length;i++){if(/^en[-_]/i.test(vs[i].lang||'')){ttsVoice=vs[i];return;}}
  if(vs.length)ttsVoice=vs[0];}catch(e){}}
function ttsWarm(){
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
  pickTtsVoice();
  if(!ttsVoiceHook){ttsVoiceHook=true;
    try{if(speechSynthesis.addEventListener)speechSynthesis.addEventListener('voiceschanged',pickTtsVoice);
        else speechSynthesis.onvoiceschanged=pickTtsVoice;}catch(e){}}
  if(ttsWarmed)return;ttsWarmed=true;
  try{if(speechSynthesis.resume)speechSynthesis.resume();
    var u=new SpeechSynthesisUtterance(' ');u.lang='en-US';u.volume=0;u.rate=1;
    if(ttsVoice)u.voice=ttsVoice;
    speechSynthesis.speak(u);}catch(e){}
}
function makeUtter(text,rate){var u=new SpeechSynthesisUtterance(text);u.lang='en-US';u.rate=rate||.8;
  if(!ttsVoice)pickTtsVoice();if(ttsVoice)u.voice=ttsVoice;return u;}
function speak(t){subtitle(t);if(muted)return;ttsWarm();
  try{if(window.speechSynthesis){speechSynthesis.cancel();
    if(speechSynthesis.resume)speechSynthesis.resume();
    setTimeout(function(){try{speechSynthesis.speak(makeUtter(t,.82));}catch(e){}},70);}}catch(e){}}
// Sequential read-aloud for the quiz: prompt first, then each answer in turn,
// highlighting the bar being read. Falls back to timers when TTS is unavailable
// or muted so the highlight walk still happens for pre-readers.
var readToken=0,readLog=[];
function speakSeq(items,done){
  var my=++readToken,i=0;
  // Interrupt whatever is reading NOW: cancel, resume (Chrome can stay
  // paused after cancel) and start after a beat - speak() in the same tick
  // as cancel() is silently dropped by Chrome, which made replay dead.
  var cold=!ttsWarmed;ttsWarm();
  if(!cold){try{if(window.speechSynthesis){speechSynthesis.cancel();if(speechSynthesis.resume)speechSynthesis.resume();}}catch(e){}}
  var rs=document.querySelectorAll('.optBtn.reading');
  for(var r=0;r<rs.length;r++)rs[r].classList.remove('reading');
  // Cold engine: give the silent warm-up utterance time to prime voices
  // before the first real line instead of cancelling it in the same tick.
  setTimeout(function(){if(my===readToken)step();},cold?420:70);
  function step(){
    if(my!==readToken)return;
    if(i>=items.length){if(done)done();return;}
    var it=items[i++];readLog.push(it.text);
    if(it.el)it.el.classList.add('reading');
    subtitle(it.text);
    var moved=false;
    function next(){if(moved||my!==readToken)return;moved=true;
      if(it.el)it.el.classList.remove('reading');
      setTimeout(step,260);}
    var est=Math.max(750,it.text.length*95);
    if(!muted&&window.speechSynthesis&&window.SpeechSynthesisUtterance){
      var attempts=0;
      (function utter(){
        var att=++attempts,started=false,ended=false;
        function retry(){if(att!==attempts||moved||my!==readToken)return;
          try{speechSynthesis.cancel();if(speechSynthesis.resume)speechSynthesis.resume();}catch(e){}
          setTimeout(function(){if(my===readToken&&!moved)utter();},140);}
        try{var u=makeUtter(it.text,.8);
          u.onstart=function(){if(att===attempts){started=true;ttsSpoken++;}};
          u.onend=function(){if(att!==attempts)return;ended=true;next();};
          u.onerror=function(){if(att!==attempts)return;
            if(!started&&attempts<2)retry();else next();};
          speechSynthesis.speak(u);
          // Watchdog: if the engine swallowed this line (no onstart),
          // replay it once instead of leaving the question silent.
          setTimeout(function(){if(!started&&!ended&&attempts<2)retry();},1100);
          setTimeout(next,est+4200); // safety: never stall on a silent engine
        }catch(e){if(attempts<2)retry();else setTimeout(next,est);}
      })();
    }else setTimeout(next,est);
  }
}
function stopRead(){readToken++;try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}
  var rs=document.querySelectorAll('.optBtn.reading');
  for(var i=0;i<rs.length;i++)rs[i].classList.remove('reading');}
var subT=null;
function subtitle(t){var el=document.getElementById('subtitle');el.textContent=t;el.classList.toggle('inSelect',S.mode==='select');el.classList.remove('hidden');clearTimeout(subT);subT=setTimeout(function(){el.classList.add('hidden');},2800);}
// Character voice clips cut from the book audio, with English subtitles.
var VOICE={
  pressStart:{file:'voice-press-start.mp3',text:'Press Start!'},
  mega:{file:'voice-mega.mp3',text:'Dig! Dig! Dig!'},
  robo:{file:'voice-robo.mp3',text:'Boop, boop! I am Robo-Rabbit Boy!'},
  billip:{file:'voice-billip.mp3',text:'Billip blip!'},
  king:{file:'voice-king.mp3',text:'Robots, attack!'},
  youWin:{file:'voice-you-win.mp3',text:'You win!'},
  gameOver:{file:'voice-game-over.mp3',text:'Game Over!'},
  hurt:{file:'voice-hurt.mp3',text:'Oh, bloop!'},
  skill:{file:'voice-skill.mp3',text:'Boing, boing! Here I go!'},
  jody:{file:'voice-jody.mp3',text:'Beep, beep!'},
  jodySkill:{file:'voice-jody-skill.mp3',text:"You'll have to try harder than that to catch me."},
  kingSkill:{file:'voice-king-skill.mp3',text:'Take that, smelly rabbit boy!'},
  kingHurt:{file:'voice-king-hurt.mp3',text:'Wah! Watch out, you crazy chicken!'},
  sunnyWin:{file:'voice-sunny-win.mp3',text:'Hooray! I did it!'},
  frog:{file:'voice-frog.mp3',text:'Ribbit!'},
  power:{file:'voice-power.mp3',text:'Sparkle!'}, // Power Princess: signature sfx, no voice line in books
  simon:{file:'voice-simon.mp3',text:'Eek! Zoom, zoom!'},
  simonHurt:{file:'voice-simon-hurt.mp3',text:'Eek!'},
  dog:{file:'voice-dog.mp3',text:'La la la!'},
  moon:{file:'voice-moon.mp3',text:"Good luck! I'll watch from up here!"},
  strong:{file:'voice-strong.mp3',text:'Good work!'},
  bossPirate:{file:'voice-boss-pirate.mp3',text:'Yo ho, here we go!'},
  bossRabbit:{file:'voice-boss-rabbit.mp3',text:'Bing, bing! Here I am.'},
  bossQueen:{file:'voice-boss-queen.mp3',text:'Wooo! I am Queen Spooky!'},
  bossMiss:{file:'voice-boss-miss.mp3',text:'My collection of heroes is priceless! Har har!'}
};
function duckBgm(on){sfxDuck=on?0.35:1;if(bgmAudio)fadeAudio(bgmAudio,bgmAudio.volume,on?bgmVol()*0.35:bgmVol(),220);}
function playVoice(key,priority){
  var v=VOICE[key];if(!v)return;
  if(muted){subtitle(v.text);return;}
  if(priority){voiceQueue=[]; // boss/win/select lines jump ahead
    if(voiceAudio){try{voiceAudio.pause();}catch(e){}voiceAudio=null;}}
  voiceQueue.push(v);
  if(!voiceAudio)nextVoice();
}
function nextVoice(){
  var v=voiceQueue.shift();
  if(!v){voiceAudio=null;duckBgm(false);return;}
  try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}
  subtitle(v.text);duckBgm(true);
  var a=new Audio(A(v.file));a.volume=0.95;voiceAudio=a;
  var done=false;
  function fin(){if(done)return;done=true;if(voiceTimer){clearTimeout(voiceTimer);voiceTimer=null;}
    if(voiceAudio===a)voiceAudio=null;nextVoice();}
  a.onended=fin;a.onerror=fin;
  var p=a.play();
  if(p&&p.catch)p.catch(fin);
  voiceTimer=setTimeout(fin,6500); // safety: never stall the queue
}
function stopVoice(){voiceQueue=[];if(voiceTimer){clearTimeout(voiceTimer);voiceTimer=null;}
  if(voiceAudio){voiceAudio.pause();voiceAudio=null;}duckBgm(false);}

// ---------- state ----------
var S=null,running=false,lastT=0;
function newState(){return{mode:'cover',wave:0,hearts:5,maxHearts:5,coins:0,atk:1,speed:330,shield:0,
  p:{x:WORLD_W/2,y:WORLD_H/2,vx:0,vy:0,face:1,anim:'idle',frame:0,ft:0,animT:0,prevAnim:'idle',prevFrame:0,blendT:0,dashT:0,dashVx:0,inv:0,atkCd:0,skillCd:0,hurtT:0,skillT:0},
  cam:{x:WORLD_W/2-W/2,y:WORLD_H/2-H/2,lx:0,ly:0},enemies:[],coinsArr:[],shots:[],parts:[],companions:[],pendingComp:[],rings:[],fx:[],
  spawnLeft:0,spawnT:0,kills:0,quizRight:0,words:[],boss:null,time:0,waveTime:0,buffT:0,items:{},skillDmgMul:1,compDmgMul:1,waveShield:0,micT:6,whaleT:5,totalWaves:8,scene:'animal-town',joy:{x:0,y:0,on:false}};}
S=newState();
// Enemy roster (atlas rows): 0 pink robot fast/weak, 1 purple robot
// slow/tanky, 2 robo lizard lunges, 3 ghost wobbles, 4 robo crab strafes
// tanky, 5 rocket robo keeps distance and shoots, 6 scary carrot hops in
// and pops, 7 elite basher.
var ETYPES=[
 {hp:2,spd:128,h:118,coin:1},{hp:7,spd:66,h:150,coin:2},
 {hp:3,spd:104,h:128,coin:1},{hp:3,spd:96,h:124,coin:1},
 {hp:6,spd:74,h:132,coin:2},{hp:3,spd:92,h:130,coin:2},
 {hp:2,spd:118,h:126,coin:1},{hp:26,spd:82,h:182,coin:8},
 {hp:5,spd:150,h:104,coin:2},{hp:2,spd:142,h:118,coin:1},
 {hp:3,spd:84,h:122,coin:2},{hp:6,spd:62,h:126,coin:6},
 {hp:34,spd:88,h:196,coin:12},{hp:30,spd:132,h:190,coin:12},
 {hp:2,spd:118,h:112,coin:1},{hp:3,spd:112,h:120,coin:1},
 {hp:4,spd:98,h:128,coin:2},{hp:3,spd:116,h:104,coin:1},
 {hp:5,spd:146,h:142,coin:2},{hp:4,spd:104,h:132,coin:2},
 {hp:34,spd:92,h:192,coin:12},{hp:30,spd:118,h:186,coin:12}];
// Game difficulty decides the run length (Stanley 2026-12-30):
// Easy 8 waves / Normal 10 / Hard 12. 8 scenes rotate; Normal/Hard revisit
// scenes strengthened. Villains are mid-run bosses in their own scenes:
// Super Rabbit Boss (castle), Princess Pirate (race), Queen Spooky (moon),
// Miss Business (business corp). Final boss fixed King Viking mech.
var SCENES={'animal-town':{name:'Animal Town',img:'bg.webp'},
 'carrot-castle':{name:'Carrot Castle',img:'scene-carrot-castle.webp'},
 'lovely-woods':{name:'Lovely Woods',img:'scene-lovely-woods.webp'},
 'creepy-caves':{name:'Creepy Caves',img:'scene-creepy-caves.webp'},
 'super-cup-race':{name:'Super Cup Race',img:'scene-super-cup-race.webp'},
 'boom-boom-factory':{name:'Boom Boom Factory',img:'scene-boom-boom-factory.webp'},
 'mount-moon':{name:'Mount Moon',img:'scene-mount-moon.webp'},
 'business-corp':{name:'Business Corp',img:'scene-business-corp.webp'}};
// types = weighted spawn table (main mob ~55%, two subs); elites spawn mid-wave.
function WV(scene,quota,types,opt){var w={scene:scene,quota:quota,types:types,hp:0,spd:.8};
  if(opt)for(var k in opt)w[k]=opt[k];return w;}
var TOWN=[0,0,0,0,1,1,1,18,18,4,4],CASTLE=[6,6,6,6,6,6,0,0,0,14,14],
 WOODS=[2,2,2,2,2,2,15,15,9,9],CAVES=[3,3,3,3,3,3,16,16,17,17],
 RACE=[8,8,8,8,8,8,18,18,15,15],FACTORY=[5,5,5,4,4,4,0,1,9,10],
 MOON=[3,3,3,3,3,3,17,17,14,14],BIZ=[19,19,19,19,19,19,11,11,10,10];
// Random route every run (Stanley 2026-12-30): the 8 scenes are shuffled,
// wave 1 is always a no-boss scene, mid bosses travel with their scene,
// the final wave is fixed King Viking. Strength (quota/hp/speed) scales
// with the wave number, not the scene. Normal/Hard extra waves revisit
// random scenes strengthened (plus), never the same scene twice in a row.
var SCENE_TYPES={'animal-town':TOWN,'carrot-castle':CASTLE,'lovely-woods':WOODS,
 'creepy-caves':CAVES,'super-cup-race':RACE,'boom-boom-factory':FACTORY,
 'mount-moon':MOON,'business-corp':BIZ};
var SCENE_BOSS={'carrot-castle':'rabbit','super-cup-race':'pirate',
 'mount-moon':'queen','business-corp':'miss'};
var NO_BOSS_SCENES=['animal-town','lovely-woods','creepy-caves','boom-boom-factory'];
var QUOTAS=[[14,16,18,20,20,22,24,26],
 [16,18,20,22,24,24,26,28,32,28],
 [18,20,22,24,24,26,28,30,32,34,36,32]];
function shuffleArr(a){a=a.slice();
  for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}
  return a;}
function buildRoute(g){
  var total=[8,10,12][g],all=Object.keys(SCENES),seq,tries=0;
  do{seq=shuffleArr(all);tries++;}
  while(tries<200&&(SCENE_BOSS[seq[0]]||(total===8&&SCENE_BOSS[seq[7]])));
  // Extra waves before the final: random revisits, no adjacent repeat.
  while(seq.length<total-1){
    var cand=all.filter(function(sc){return sc!==seq[seq.length-1];});
    seq.push(cand[Math.floor(Math.random()*cand.length)]);}
  if(total>8){ // final King wave sits in a no-boss scene, not a repeat
    var fin=NO_BOSS_SCENES.filter(function(sc){return sc!==seq[seq.length-1];});
    seq.push(fin[Math.floor(Math.random()*fin.length)]);}
  return seq.map(function(scene,i){
    var wave=i+1,w=WV(scene,QUOTAS[g][i],SCENE_TYPES[scene]);
    w.spd=.78+wave*.02; // speed by wave number
    if(wave>8)w.plus=Math.floor((wave-7)/2); // revisit strengthening
    if(wave===total){w.boss='king';w.final=true;}
    else if(SCENE_BOSS[scene])w.boss=SCENE_BOSS[scene];
    // Elites gated by wave number so an early scene stays gentle.
    if(scene==='lovely-woods'&&wave>=3)w.elites=[12];
    else if(scene==='creepy-caves'&&wave>=4)w.elites=[20];
    else if(scene==='boom-boom-factory'&&wave>=5)w.elites=wave>=9?[7,21]:[7];
    if(wave>=11)w.elites=(w.elites||[]).concat([13]);
    return w;});
}
var ROUTE=null;
function wavePlan(){if(!ROUTE||ROUTE.g!==SEL.g)ROUTE={g:SEL.g,plan:buildRoute(SEL.g)};
  return ROUTE.plan;}
function curWave(){return wavePlan()[S.wave-1]||wavePlan()[0];}
var COMP=[{name:'Mega Mole Girl',row:0,h:138,dmg:1,cd:.9,voice:'mega',line:'Dig! Dig! Dig!'},
 {name:'Robo-Rabbit Boy',row:1,h:148,dmg:1,cd:.6,voice:'robo',line:'Boop, boop!'},
 {name:'Billip',row:2,h:118,dmg:1,cd:.45,voice:'billip',line:'Billip blip!'}];
// Playable heroes: 12 good-camp heroes only (Stanley 2026-12-30).
// Villains are out of the select grid; final boss is fixed King Viking.
var PLAYABLE=12;
// Hero table (design table). atk = damage units (SRB 1 = old baseline),
// range px, rate sec/shot, cd skill cooldown sec, h display height.
var HEROES=[
 {slug:'super-rabbit-boy',short:'RABBIT BOY',name:'Super Rabbit Boy',skill:'Super Carrot Charge',voice:'skill',line:'Boing, boing, here I come!',skillVoice:'skill',hurtVoice:'hurt',hearts:5,spd:330,atk:1,range:330,rate:.55,cd:10,sp:3,pw:3,h:162,color:'#ffc61a'},
 {slug:'mega-mole-girl',short:'MEGA MOLE',name:'Mega Mole Girl',skill:'Super Dig',voice:'mega',line:'Dig! Dig! Dig!',skillVoice:'mega',hearts:6,spd:304,atk:2,range:230,rate:.8,cd:12,sp:2,pw:4,h:150,color:'#b07a45'},
 {slug:'robo-rabbit-boy',short:'ROBO',name:'Robo-Rabbit Boy',skill:'Vacuum Laser Flight',voice:'robo',line:'Boop, boop! I am Robo-Rabbit Boy.',skillVoice:'robo',hearts:4,spd:347,atk:1,range:470,rate:.42,cd:12,sp:3,pw:2,h:158,color:'#ff4fa3',pierce:1},
 {slug:'jody-racer',short:'JODY RACER',name:'Jody Racer',skill:'Turbo Dash',voice:'jody',line:'Beep, beep!',skillVoice:'jodySkill',hearts:4,spd:429,atk:1,range:280,rate:.48,cd:9,sp:5,pw:3,h:146,color:'#37c978'},
 {slug:'billip',short:'BILLIP',name:'Billip',skill:'Power-Steal Gloves',voice:'billip',line:'Billip blip!',skillVoice:'billip',hearts:4,spd:370,atk:1,range:210,rate:.38,cd:13,sp:4,pw:2,h:126,color:'#ff3b3b'},
 {slug:'sunny',short:'SUNNY ZAKI',name:'Sunny Zaki',skill:'Press Start Power!',voice:'pressStart',line:'Press Start!',skillVoice:'pressStart',winVoice:'sunnyWin',hearts:4,spd:330,atk:1,range:440,rate:.62,cd:15,sp:3,pw:2,h:150,color:'#ffd23f',tag:'PLAYER'},
 {slug:'frog-knight',short:'FROG KNIGHT',name:'Frog Knight',skill:'Shield Starburst',voice:'frog',line:'Ribbit!',skillVoice:'frog',hearts:5,spd:318,atk:2,range:240,rate:.62,cd:11,sp:3,pw:4,h:154,color:'#2fbf8f'},
 {slug:'power-princess',short:'POWER',name:'Power Princess',skill:'Super Power-Up!',voice:'power',line:'Sparkle!',skillVoice:'power',hearts:4,spd:322,atk:1,range:430,rate:.55,cd:14,sp:3,pw:4,h:158,color:'#ffd23f',pierce:1},
 {slug:'simon-the-hedgehog',short:'SIMON',name:'Simon the Hedgehog',skill:'Super Spikes',voice:'simon',line:'Eek! Zoom, zoom!',skillVoice:'simon',hurtVoice:'simonHurt',hearts:4,spd:405,atk:1,range:260,rate:.42,cd:10,sp:5,pw:2,h:140,color:'#3d8bff',pierce:1},
 {slug:'singing-dog',short:'SINGING DOG',name:'Singing Dog',skill:'Big Song',voice:'dog',line:'La la la!',skillVoice:'dog',hearts:4,spd:330,atk:1,range:380,rate:.55,cd:14,sp:3,pw:2,h:142,color:'#ffb03a',slow:1},
 {slug:'moon-girl',short:'MOON GIRL',name:'Moon Girl',skill:'Moonbeam',voice:'moon',line:"Good luck! I'll watch from up here!",skillVoice:'moon',hearts:4,spd:322,atk:1,range:450,rate:.6,cd:13,sp:3,pw:3,h:158,color:'#7fd4ff',pierce:1,slow:1},
 {slug:'strong-girl',short:'STRONG GIRL',name:'Strong Girl',skill:'Power Slam',voice:'strong',line:'Good work!',skillVoice:'strong',hearts:6,spd:300,atk:3,range:220,rate:.78,cd:12,sp:2,pw:5,h:166,color:'#ffd23f'}];
// Difficulty (Stanley): easy = current slow pace, normal = old speed + a few
// more foes, hard = faster overall + more foes. Relative to easy baseline:
var GDIFF=[{spd:1,quota:1,spawn:.85,atk:1,cap:12,hp:1},{spd:1.25,quota:1.15,spawn:.68,atk:.8,cap:15,hp:1.25},{spd:1.5,quota:1.35,spawn:.56,atk:.66,cap:18,hp:1.5}];
var SEL={hero:0,q:0,g:0};
// Storage compat layer: Xiaohongshu container Storage first, then
// localStorage guarded, then memory. Never hard-depends on localStorage.
var memStore={};
function storeSet(k,v){try{var mt=window.xhs&&window.xhs.miniTool;
  if(mt&&typeof mt.setStorage==='function'){mt.setStorage({key:k,data:v});return;}}catch(e){}
  try{localStorage.setItem(k,v);}catch(e){memStore[k]=v;}}
function storeGet(k,cb){try{var mt=window.xhs&&window.xhs.miniTool;
  if(mt&&typeof mt.getStorage==='function'){mt.getStorage({key:k,success:function(r){cb(r&&r.data);},fail:function(){cb(null);}});return;}}catch(e){}
  try{cb(localStorage.getItem(k));}catch(e){cb(memStore[k]||null);}}
function saveSel(){storeSet('press-start-select',JSON.stringify({v:3,hero:SEL.hero,q:SEL.q,g:SEL.g}));}
function heroImg(i){return IMG[i<6?'heroes-a.webp':'heroes-b.webp'];}
function compPool(){ // 12 good heroes minus the chosen one
  var pool=[];for(var i=0;i<PLAYABLE;i++)if(i!==SEL.hero)pool.push(i);return pool;}
function shuffledPool(){var pool=compPool();
  for(var i=pool.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=pool[i];pool[i]=pool[j];pool[j]=t;}
  return pool;}

function el(id){return document.getElementById(id);}
function show(id,on){el(id).classList.toggle('hidden',!on);}
function hud(){var h='';for(var i=0;i<S.maxHearts;i++)h+='<span class="'+(i<S.hearts?'':'off')+'">♥</span>';el('hearts').innerHTML=h;
 el('waveLabel').textContent=S.wave?('WAVE '+S.wave+'/'+S.totalWaves):'';
 el('coinNum').textContent=S.coins;}

function startGame(){
  paused=false;pauseFrom=null;pendingEnd=null;show('pauseMenu',false);
  if(SEL.hero<0||SEL.hero>=PLAYABLE)SEL.hero=0; // out-of-range memory fallback
  audioInit();var hero=HEROES[SEL.hero];
  S=newState();S.mode='battle';S.hero=SEL.hero;ROUTE=null;S.totalWaves=wavePlan().length;
  S.hearts=S.maxHearts=hero.hearts;S.speed=hero.spd;S.atk=hero.atk;S.skillCdMax=hero.cd;
  show('cover',false);show('select',false);show('quiz',false);show('shop',false);show('result',false);
  show('hud',true);show('joy',true);show('skillBtn',true);show('muteBtn',true);
  el('skillImg').style.backgroundPosition=(SEL.hero/11*100)+'% 0%';
  saveSel();
  playVoice(hero.voice,true);
  startWave(1,[]);
  if(!running){running=true;lastT=performance.now();requestAnimationFrame(loop);}
}
// ---- KOF select screen ----
function starStr(n){var h='';for(var i=0;i<5;i++)h+='<span class="'+(i<n?'':'off')+'">\u2605</span>';return h;}
// Equal-ratio cover crop for sprite-atlas cells: scale the whole sheet so
// the source cell covers the element, centre-crop the overflow. Percentage
// background-size stretched faces whenever cell ratio != source ratio.
function coverCrop(el,sheetW,sheetH,cellW,cellH,col,row){
  var w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;
  var sc=Math.max(w/cellW,h/cellH);
  el.style.backgroundSize=(sheetW*sc)+'px '+(sheetH*sc)+'px';
  el.style.backgroundPosition=(-(col*cellW*sc-(w-cellW*sc)/2))+'px '+(-(row*cellH*sc-(h-cellH*sc)/2))+'px';
}
var HEAD_BG=['#f7e3c8','#d8c4f0','#ffd6e8','#cdf0dc','#fff0be','#cdebff','#d6f5dc','#ffe0d6','#d6e8ff','#fff8dc','#dcf0ff','#ffeecd'];
function containCrop(el,sheetW,sheetH,cellW,cellH,col,row){
  var par=el.parentNode;if(!par)return;
  var pw=par.clientWidth,ph=par.clientHeight-(PORTRAIT?28:34);if(!pw||!ph)return;
  var sc=Math.min(pw/cellW,ph/cellH),w=cellW*sc,h=cellH*sc;
  el.style.width=w+'px';el.style.height=h+'px';
  el.style.left=((pw-w)/2)+'px';el.style.top=((ph-h)/2)+'px';el.style.right='auto';el.style.bottom='auto';
  el.style.backgroundSize=(sheetW*sc)+'px '+(sheetH*sc)+'px';
  el.style.backgroundPosition=(-(col*cellW*sc))+'px '+(-(row*cellH*sc))+'px';
}
function layoutSelectFaces(){
  var faces=document.querySelectorAll('.selCell .selFace');
  for(var i=0;i<faces.length;i++){var idx=+faces[i].getAttribute('data-i');
    faces[i].style.backgroundColor=HEAD_BG[idx]||'#f7e3c8';faces[i].parentNode.style.backgroundColor=HEAD_BG[idx]||'#f7e3c8';
    containCrop(faces[i],1440,640,240,320,idx%6,Math.floor(idx/6));}
  var art=el('selArt');
  if(art&&typeof SEL!=='undefined'&&SEL)coverCrop(art,768,4320,96,120,0,(SEL.hero%6)*6);
}
function renderSelect(){
  var hero=HEROES[SEL.hero];
  var cells=el('selGrid').children;
  for(var i=0;i<cells.length;i++)cells[i].classList.toggle('on',i===SEL.hero);
  el('selName').textContent=hero.name.toUpperCase();
  var tag=el('selTag');tag.textContent=hero.tag||'';tag.classList.toggle('hidden',!hero.tag);
  el('selDetailName').textContent=hero.name;
  var art=el('selArt');
  art.style.backgroundImage='url('+A(SEL.hero<6?'heroes-a.webp':'heroes-b.webp')+')';
  layoutSelectFaces(); // big art + faces: cover crop, no stretch
  el('selSkillIcon').style.backgroundPosition=(SEL.hero/11*100)+'% 0%';
  el('selSkillName').textContent=hero.skill;
  el('selVoiceText').textContent=hero.line;
  el('selSpeed').innerHTML=starStr(hero.sp);
  el('selPower').innerHTML=starStr(hero.pw);
  var hh='';for(var j=0;j<hero.hearts;j++)hh+='<span class="uiIcon" style="background-position:0% 0%"></span>';el('selHearts').innerHTML=hh;
  var diffs=document.querySelectorAll('.selDiff');
  for(var k=0;k<diffs.length;k++){var d=diffs[k];
    d.classList.toggle('on',+d.getAttribute('data-v')===(d.getAttribute('data-kind')==='q'?SEL.q:SEL.g));}
  var rows=document.querySelectorAll('.selOptRow');
  for(var r=0;r<rows.length;r++)rows[r].classList.toggle('kbZone',kb.zone===r+1);
}
function openSelect(){
  paused=false;pauseFrom=null;pendingEnd=null;show('pauseMenu',false);
  kb.zone=0;kbBlur();
  audioInit();S.mode='select';
  bgm('calm');sfx('select'); // select screen has sound: calm BGM + tick
  show('cover',false);show('quiz',false);show('shop',false);show('result',false);
  show('hud',false);show('joy',false);show('skillBtn',false);show('select',true);show('muteBtn',true);show('subtitle',false);
  renderSelect();
  if(!running){running=true;lastT=performance.now();requestAnimationFrame(loop);}
}
function buildSelect(){
  var grid=el('selGrid');
  HEROES.slice(0,PLAYABLE).forEach(function(hero,i){
    var b=document.createElement('button');b.type='button';b.className='selCell';
    b.setAttribute('data-hero',i);
    b.innerHTML='<span class="selFace" data-i="'+i+'"></span>'+
      (hero.tag?'<span class="selBadge">'+hero.tag+'</span>':'')+
      '<span class="selP1tag">P1</span><span class="selStrip">'+hero.short+'</span>';
    b.addEventListener('click',function(){
      audioInit();
      if(SEL.hero===i){sfx('start');startGame();return;} // tap selected again = start
      SEL.hero=i;renderSelect();sfx('select');playVoice(hero.voice,true);});
    grid.appendChild(b);
  });
  el('selVoiceBtn').innerHTML=speakerSvg();
  el('selQLabel').innerHTML='<span class="uiIcon" style="background-position:66.666% 0%"></span>QUESTIONS';
  el('selGLabel').innerHTML='<span class="uiIcon" style="background-position:33.333% 0%"></span>GAME';
  el('selVoiceBtn').addEventListener('click',function(){audioInit();sfx('select');playVoice(HEROES[SEL.hero].voice,true);});
  var diffs=document.querySelectorAll('.selDiff');
  for(var k=0;k<diffs.length;k++)(function(d){
    d.addEventListener('click',function(){
      if(d.getAttribute('data-kind')==='q')SEL.q=+d.getAttribute('data-v');
      else SEL.g=+d.getAttribute('data-v');
      audioInit();renderSelect();sfx('select');});
  })(diffs[k]);
  el('selStart').addEventListener('click',function(){audioInit();sfx('start');startGame();});
  el('selBack').addEventListener('click',function(){S.mode='cover';bgm('');stopVoice();show('select',false);show('cover',true);show('muteBtn',false);});
  storeGet('press-start-select',function(v){
    try{var o=JSON.parse(v);if(o){ // v3 = current 12; v2 hero7 was Princess Pirate (villain) -> SRB; older villain saves -> SRB
      SEL.hero=((o.v===3||o.v===2)&&(o.hero|0)>=0&&(o.hero|0)<PLAYABLE&&!(o.v===2&&(o.hero|0)===7))?(o.hero|0):0;
      SEL.q=Math.max(0,Math.min(2,o.q|0));SEL.g=Math.max(0,Math.min(2,o.g|0));}}catch(e){}
    if(S.mode==='select')renderSelect();});
}
function startWave(n,compIdx){
  S.wave=n;S.enemies=[];S.shots=[];S.coinsArr=[];S.fx=[];S.boss=null;S.waveTime=0;
  var wv=curWave();S.scene=wv.scene;
  S.spawnLeft=Math.round(wv.quota*GDIFF[SEL.g].quota);S.spawnT=0;
  S.eliteQueue=(wv.elites||[]).slice();
  if(S.waveShield)S.shield=Math.max(S.shield,S.waveShield); // Ultra Glass Shield
  document.querySelectorAll('.sceneBg').forEach(function(d){d.style.backgroundImage='url('+A(SCENES[wv.scene].img)+')';});
  S.companions=compIdx.map(function(ci,i){var c=HEROES[ci];return{ci:ci,x:S.p.x+(i-(compIdx.length-1)/2)*190,y:S.p.y+78,target:null,face:1,frame:0,ft:0,cd:0,h:Math.round(c.h*.88)};});
  if(wv.boss){spawnBoss(wv.boss);bgm(wv.final?'king1':'boss');playVoice(S.boss.voice,true);
    subtitle((wv.final?'FINAL BOSS: ':'BOSS: ')+S.boss.name+'!');}
  else{bgm(sceneBgm(wv.scene));subtitle('Wave '+n+' - '+SCENES[wv.scene].name+'!');}
  hud();
}
function spawnPos(){var a=Math.random()*Math.PI*2,d=760+Math.random()*220;
 var x=S.p.x+Math.cos(a)*d,y=S.p.y+Math.sin(a)*d*.72;
 x=Math.max(430,Math.min(WORLD_W-430,x));y=Math.max(400,Math.min(WORLD_H-400,y));return{x:x,y:y};}
function spawnEnemy(type,elite){
  var pos=spawnPos(),wv=curWave();
  var cfg=ETYPES[type];
  var hp=Math.round((cfg.hp+(elite?0:Math.floor((S.wave-1)/2)+(wv.plus||0)))*GDIFF[SEL.g].hp);
  S.enemies.push({type:type,elite:!!elite,x:pos.x,y:pos.y,hp:hp,maxhp:hp,
   spd:cfg.spd*(wv.spd+(wv.plus||0)*.04)*GDIFF[SEL.g].spd*(0.88+Math.random()*.28),h:cfg.h,frame:0,ft:Math.random()*2,
   hitT:0,face:-1,coin:cfg.coin,atkT:1+Math.random()*1.6,dashT:0,fuse:-1});
}
var BOSSES={
 pirate:{name:'PRINCESS PIRATE',row:0,voice:'bossPirate',h:300,hp:60,summon:8},
 rabbit:{name:'SUPER RABBIT BOSS',row:1,voice:'bossRabbit',h:320,hp:55,summon:0},
 queen:{name:'QUEEN SPOOKY',row:2,voice:'bossQueen',h:330,hp:70,summon:3,shoot:1},
 miss:{name:'MISS BUSINESS',row:3,voice:'bossMiss',h:310,hp:80,summon:19,shoot:1},
 king:{name:'KING VIKING',row:-1,voice:'king',h:288,hp:110,summon:0,final:true}};
// Final King Viking 3 forms (Stanley 2026-12-30): body -> mech -> giant mech.
var KING_FORMS=[{name:'KING VIKING',h:288,spd:96,voice:'king',line:'Robots, attack!'},
 {name:'KING VIKING MECH',h:348,spd:74,voice:'kingSkill',line:'Take that, smelly rabbit boy!'},
 {name:'SUPER MEGA KING VIKING',h:462,spd:54,voice:'king',line:'Robots, attack!'}];
function spawnBoss(kind){var bk=BOSSES[kind];
  var hp=Math.round(bk.hp*GDIFF[SEL.g].hp*(1+(S.wave-1)*.04));
  S.boss={kind:kind,x:S.p.x+500,y:S.p.y-120,hp:hp,maxhp:hp,frame:0,ft:0,atkT:2.2,summonT:5,face:-1,hitT:0,phase:0,
   name:bk.name,row:bk.row,voice:bk.voice,h:bk.h,final:!!bk.final,summon:bk.summon,shoot:bk.shoot||0,
   stage:0,transformT:0,whirlT:0,chargeT:0,chg:'',chgT:0,chgWind:.48,chgDur:.6,chgDist:0,chgDx:-1,chgDy:0,chgSx:0,chgSy:0,animT:0,trail:[],trailT:0};}
// ---------- quiz ----------
var quiz={qs:[],i:0,right:0,answered:false,advanceTimer:null,advToken:0};
function startQuiz(){
  S.mode='quiz';bgm('');stopVoice();show('joy',false);show('skillBtn',false);show('quiz',true);
  var tiers=['kindergarten','grade1_2','grade3_4'];
  // Three non-overlapping pools (Stanley 2026-12-30: tiers must feel
  // different). Easy = one spoken word, far-apart pictures. Normal = a
  // short sentence/action clue, same-family pictures. Hard = first
  // sound, catchphrase-to-character, or a two-clue description.
  var types=[['listen_picture'],
             ['sentence_listen'],
             ['first_sound','catchphrase','clue_listen']][SEL.q];
  var pool=window.QUIZ.filter(function(q){return q.tier===tiers[SEL.q]&&types.indexOf(q.type)>=0;}),qs=[];
  // At most one scene-word question per quiz, so the tier's type mix
  // (especially hard) is not crowded out by the scene pack.
  var scenePool=pool.filter(function(q){return q.scene===S.scene;});
  if(scenePool.length){var sq=scenePool.splice(Math.floor(Math.random()*scenePool.length),1)[0];
    qs.push(sq);pool.splice(pool.indexOf(sq),1);}
  if(pool.length<3-qs.length)pool=pool.concat(window.QUIZ.filter(function(q){return q.tier===tiers[SEL.q]&&qs.indexOf(q)<0;}));
  while(qs.length<3&&pool.length){qs.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);}
  if(quiz.advanceTimer)clearTimeout(quiz.advanceTimer);
  quiz={qs:qs,i:0,right:0,answered:false,advanceTimer:null,advToken:quiz.advToken+1,pool:shuffledPool()};
  renderCards();askQ();
}
function compCard(ci,locked){
  var d=document.createElement('div');d.className='card'+(locked?' locked':'');
  var c=document.createElement('canvas');c.width=c.height=200;
  var g=c.getContext('2d');
  g.drawImage(heroImg(ci),0,(ci%6)*6*120,96,120,30,0,140,200);
  d.appendChild(c);var t=document.createElement('div');t.textContent=locked?'? ? ?':HEROES[ci].name;d.appendChild(t);return d;
}
function renderCards(){var box=el('quizCards');box.innerHTML='';var pool=quiz.pool||compPool();
  for(var i=0;i<3;i++)box.appendChild(compCard(pool[i%pool.length],i>=quiz.right));}
var ICON_ORDER=['carrot','apple','banana','cake','egg','milk','fish','bird','cat','dog','pig','rabbit','car','bus','shoe','sock','cup','tree','sun','moon','star','ghost','king','robot','dig','jump','run','sleep','eat','read','drink','sit','sing','red','big','friend','shop-carrot','shop-shoes','shop-gloves','shop-shield','shop-star','shop-heart','speaker','coin','sunny','king viking','queen spooky','mega mole girl','billip','super rabbit boy'];
function iconPos(name){var i=ICON_ORDER.indexOf(name);if(i<0)i=ICON_ORDER.indexOf('star');
  return (i%8)/7*100+'% '+Math.floor(i/8)/6*100+'%';}
// Quiz option icons are drawn inset (background-size 720% 630% in CSS) so
// atlas artwork that touches its cell edge is not clipped and no sliver of
// the neighbouring cell shows. Position centres the 90%-sized cell.
function optIconPos(name){var i=ICON_ORDER.indexOf(name);if(i<0)i=ICON_ORDER.indexOf('star');
  return ((0.9*(i%8)-0.05)/6.2*100)+'% '+((0.9*Math.floor(i/8)-0.05)/5.3*100)+'%';}
function iconHtml(word){
  var w=String(word).toLowerCase();
  // Single-letter options (first-sound questions): one big letter block,
  // centred in the bar, nothing else (Stanley 2026-12-30: the letter was
  // duplicated small+large and the bar was mostly blank; on his phone a
  // stale cached stylesheet also shrank the block, so the core size is
  // inline and does not depend on the stylesheet being fresh).
  if(w.length===1){var ls=PORTRAIT?132:104;
    return '<span class="letterPic" style="width:'+ls+'px;height:'+ls+'px;font-size:'+
      Math.round(ls*0.66)+'px;display:flex;align-items:center;justify-content:center;'+
      'border-radius:24px;background:linear-gradient(#fff3b0,#ffd94d);border:5px solid #5b3a1a;'+
      'color:#4a2c10;font-weight:900;box-shadow:0 5px 0 rgba(60,35,5,.5)">'+w.toUpperCase()+'</span>';}
  var KW=[['mega mole','mega mole girl'],['singing dog','dog'],['queen','queen spooky'],
    ['king viking','king viking'],['rabbit','rabbit'],['robot','robot'],['castle','king'],
    ['pirate','friend'],['wizard','king'],['treasure','coin'],['magic','star'],['dig','dig'],
    ['jump','jump'],['run','run'],['sing','sing'],['fly','bird'],['swim','fish'],['eat','eat']];
  if(ICON_ORDER.indexOf(w)<0){for(var ki=0;ki<KW.length;ki++)if(w.indexOf(KW[ki][0])>=0){w=KW[ki][1];break;}}
  return '<span class="icon optIcon" style="background-position:'+optIconPos(w)+'"></span>';
}
function speakerSvg(){return '<span class="icon optIcon" style="background-position:'+optIconPos('speaker')+'"></span>';}
function starRow(n){var h='';for(var i=0;i<3;i++)h+='<span class="icon'+(i<n?'':' off')+'" style="background-position:'+iconPos('star')+'"></span>';return h;}
function burstStars(layerId,x,y){
  var layer=el(layerId);if(!layer)return;
  for(var i=0;i<16;i++){var sp=document.createElement('span');sp.className='burstStar icon';
    sp.style.backgroundPosition=iconPos(i%4===0?'shop-heart':'star');
    sp.style.left=x+'px';sp.style.top=y+'px';
    var a=Math.random()*6.28,d=130+Math.random()*230;
    sp.style.setProperty('--dx',Math.cos(a)*d+'px');
    sp.style.setProperty('--dy',(Math.sin(a)*d-90)+'px');
    layer.appendChild(sp);
    (function(n){setTimeout(function(){if(n.parentNode)n.parentNode.removeChild(n);},1000);})(sp);}
}
function quizPromptText(q){
  return q.type==='picture_word'?q.read_aloud.split('!')[0]+'!':
         q.prompt_en.replace(/^\[图:[^\]]*\]\s*/,'');
}
function askQ(){
  var q=quiz.qs[quiz.i];quiz.answered=false;quiz.picking=false;
  el('quizTitle').textContent='WAVE '+S.wave+' CLEAR!';
  el('quizStars').innerHTML=starRow(quiz.right);
  // Pre-readers: listening only. The banner never shows the answer picture
  // (Stanley 2026-12-30: hard questions displayed the answer, and the same
  // leak existed in picture_word/first_sound at every tier). The spoken
  // prompt is the clue; options are read aloud in turn as before.
  var promptHtml;
  if(q.type==='catchphrase')promptHtml='<span class="qWord">Who says it?</span><span class="qQuote">“'+q.prompt_en+'”</span>';
  else if(q.type==='first_sound')promptHtml='<span class="qWord">Listen! Which one?</span>';
  else promptHtml='<span class="qWord">Listen! Tap the picture!</span>';
  el('quizPrompt').innerHTML=promptHtml;
  el('listenBtn').innerHTML=speakerSvg();
  var box=el('quizOpts');box.innerHTML='';
  var bars=[];
  q.options.forEach(function(opt,oi){
    var b=document.createElement('button');b.type='button';
    var isLetter=String(opt).length===1;
    b.className='optBtn'+(isLetter?' letterOpt':'');b.setAttribute('data-opt',opt);
    b.addEventListener('pointerenter',function(){if(!quiz.answered&&!quiz.picking){kb.quiz=oi;kbQuizRender();}});
    // Letter options show the letter once, as a centred block; picture
    // options show icon + word. Never both a letter block and the letter
    // again as the word (that duplication was Stanley's screenshot bug).
    b.innerHTML='<span class="optPic">'+iconHtml(opt)+'</span>'+
      (isLetter?'':'<span class="optWord">'+opt+'</span>')+
      '<span class="optSpk" data-spk="1">'+speakerSvg()+'</span>';
    b.addEventListener('pointerdown',function(ev){
      if(ev.target&&ev.target.closest&&ev.target.closest('[data-spk]')){
        ev.preventDefault();ev.stopPropagation();
        var sp=ev.target.closest('[data-spk]');
        sp.classList.remove('pressPulse');void sp.offsetWidth;sp.classList.add('pressPulse');
        readOne(b,opt);return; // speaker: re-listen only, no judging, anytime
      }
    });
    b.addEventListener('click',function(ev){
      if(ev.target&&ev.target.closest&&ev.target.closest('[data-spk]'))return;
      kb.quiz=oi;kbQuizRender();pick(b,opt);
    });
    box.appendChild(b);bars.push(b);
  });
  kb.quiz=0;kbQuizRender();kbBlur();
  // Read the prompt, then every answer in turn, highlighting each bar.
  var items=[{text:quizPromptText(q),el:null}];
  q.options.forEach(function(opt,i){items.push({text:opt,el:bars[i]});});
  speakSeq(items);
}
function readOne(btn,opt){
  if(quiz.answered)return;
  quiz.picking=false; // replay interrupts a pending pick judgement
  var pk=el('quizOpts').querySelectorAll('.picked');
  for(var i=0;i<pk.length;i++)pk[i].classList.remove('picked');
  speakSeq([{text:opt,el:btn}]);
}
function replayQuiz(){
  if(quiz.answered||!quiz.qs[quiz.i])return;
  quiz.picking=false;
  var pk=el('quizOpts').querySelectorAll('.picked');
  for(var i=0;i<pk.length;i++)pk[i].classList.remove('picked');
  var q=quiz.qs[quiz.i],bars=el('quizOpts').children;
  var items=[{text:quizPromptText(q),el:null}];
  q.options.forEach(function(opt,i){items.push({text:opt,el:bars[i]});});
  speakSeq(items);
}
function pick(btn,opt){
  if(quiz.answered||quiz.picking)return;
  quiz.picking=true;btn.classList.add('picked');
  // Tap a bar: hear that answer first, then it is judged.
  speakSeq([{text:opt,el:btn}],function(){answer(btn,opt);});
}
function answer(btn,opt){
  if(quiz.answered)return;quiz.answered=true;quiz.picking=false;
  var q=quiz.qs[quiz.i],ok=opt===q.answer;
  var btns=el('quizOpts').children;
  for(var i=0;i<btns.length;i++){if(btns[i].getAttribute('data-opt')===q.answer)btns[i].classList.add('right');}
  if(ok){quiz.right++;S.quizRight++;}
  else{btn.classList.add('wrong');}
  if(S.words.indexOf(q.answer)<0)S.words.push(q.answer);
  renderCards();
  if(ok){var r=btn.getBoundingClientRect(),sr=stageEl.getBoundingClientRect();
    burstStars('burstLayer',(r.left+r.width/2-sr.left)/stageScale,(r.top+r.height/2-sr.top)/stageScale);
    var cards=el('quizCards').children;if(cards[quiz.right-1])cards[quiz.right-1].classList.add('pop');}
  el('quizStars').innerHTML=starRow(quiz.right);
  // No NEXT button (Stanley): feedback + correct-answer read-aloud, then the
  // next question (or the shop after Q3) comes by itself. Stay ~1.2s at
  // least so the child sees the star/card light up, and never cut the
  // read-aloud short; a failsafe caps a stalled TTS engine. quiz.answered
  // already blocks extra taps/replay, and advToken makes double-advance
  // impossible even if both timers fire.
  var rightBtn=null;
  for(var k=0;k<btns.length;k++)if(btns[k].getAttribute('data-opt')===q.answer)rightBtn=btns[k];
  var myToken=++quiz.advToken,shownAt=Date.now(),advanced=false;
  function go(){
    if(advanced||myToken!==quiz.advToken)return;advanced=true;
    if(quiz.advanceTimer){clearTimeout(quiz.advanceTimer);quiz.advanceTimer=null;}
    advanceQuiz();
  }
  quiz.advanceTimer=setTimeout(go,4200); // failsafe if TTS never ends
  speakSeq([{text:q.read_aloud,el:rightBtn}],function(){
    if(myToken!==quiz.advToken)return;
    if(ok)sfx('good');
    var wait=Math.max(450,1200-(Date.now()-shownAt));
    if(quiz.advanceTimer)clearTimeout(quiz.advanceTimer);
    quiz.advanceTimer=setTimeout(go,wait);
  });
}
function advanceQuiz(){
  stopRead();
  if(quiz.i<2){quiz.i++;askQ();}
  else{var pool=quiz.pool||compPool();S.pendingComp=[];for(var i=0;i<quiz.right;i++)S.pendingComp.push(pool[i%pool.length]);show('quiz',false);startShop();}
}
var listenBtnEl=el('listenBtn');
listenBtnEl.addEventListener('pointerdown',function(e){
  e.preventDefault();e.stopPropagation();
  listenBtnEl.classList.remove('pressPulse');void listenBtnEl.offsetWidth;
  listenBtnEl.classList.add('pressPulse');
  replayQuiz(); // works even mid-read-aloud: interrupts and restarts
});
listenBtnEl.addEventListener('click',function(e){e.preventDefault();});

// ---------- shop ----------
// 24 equipment (enrichment/equipment/equipment.json), original blocky icons.
// Effects are real; stack max 3 (shield refresh). Prices 15/30/45/75 (2026-12-30 coin economy: output +~40%, high tiers cut).
function itemCount(i){return S.items[i]||0;}
var SHOP=[
 {name:'Super Carrot',equip:0,ds:'+2 hearts',price:15,apply:function(){S.hearts=Math.min(S.maxHearts,S.hearts+2);hud();}},
 {name:'Fast Shoes',equip:1,ds:'Speed +10%',price:15,apply:function(){S.speed*=1.10;}},
 {name:'Big Gloves',equip:2,ds:'Attack +15%',price:30,apply:function(){S.atk*=1.15;}},
 {name:'Frog Shield',equip:3,ds:'Block 1 hit',price:30,refresh:1,apply:function(){S.shield=Math.max(S.shield,1);}},
 {name:'Spiky Hat',equip:4,ds:'Thorns hurt foes',price:30,apply:function(){}},
 {name:'Water Power-Up',equip:5,ds:'Splash shots',price:45,apply:function(){}},
 {name:'Fire Power-Up',equip:6,ds:'Burning shots',price:45,apply:function(){}},
 {name:'Light Power-Up',equip:7,ds:'Strong vs ghosts',price:45,apply:function(){}},
 {name:'Mega Wand',equip:8,ds:'Skill cools faster',price:45,apply:function(){S.skillCdMax=Math.max(4,(S.skillCdMax||10)*.8);}},
 {name:'Battery',equip:9,ds:'Skill +30%',price:30,apply:function(){S.skillDmgMul*=1.3;}},
 {name:'Turbo Boosters',equip:10,ds:'Speed +8%',price:45,apply:function(){S.speed*=1.08;}},
 {name:'Singing Mic',equip:11,ds:'Song slows foes',price:45,apply:function(){}},
 {name:'Wisdom Map',equip:12,ds:'Boss damage +25%',price:30,apply:function(){}},
 {name:'Starby Bell',equip:13,ds:'Helpers +25%',price:45,apply:function(){S.compDmgMul*=1.25;}},
 {name:'Golden Crown',equip:14,ds:'Attack +30%',price:75,apply:function(){S.atk*=1.3;}},
 {name:'Ultra Glass Shield',equip:15,ds:'2 shields each wave',price:75,refresh:1,apply:function(){S.waveShield=2;S.shield=Math.max(S.shield,2);}},
 {name:'Moon Orb',equip:16,ds:'Ghosts slow down',price:45,apply:function(){}},
 {name:'Pirate Hook',equip:17,ds:'Shots may stun',price:30,apply:function(){}},
 {name:'Digging Claws',equip:18,ds:'Bigger skill boom',price:30,apply:function(){}},
 {name:'Robot Antenna',equip:19,ds:'Extra shot target',price:45,apply:function(){}},
 {name:'Magic Mirror',equip:20,ds:'Hurt bounces back',price:45,apply:function(){}},
 {name:'Treasure Map',equip:21,ds:'More coins',price:30,apply:function(){}},
 {name:'Whale Water Gun',equip:22,ds:'Water push foes',price:45,apply:function(){}},
 {name:'Super Mega Star',equip:23,ds:'All +15%',price:75,apply:function(){S.atk*=1.15;S.speed*=1.15;S.skillDmgMul*=1.15;S.maxHearts++;S.hearts++;hud();}}];
function startShop(){
  S.mode='shop';show('shop',true);bgm('calm');
  el('shopCoins').innerHTML=iconHtml('coin')+'<span>'+S.coins+'</span>';
  var items=SHOP.filter(function(it){return it.refresh||itemCount(it.equip)<3;}),pick=[];
  var cheap=items.filter(function(it){return it.price<=15;});
  if(cheap.length)pick.push(cheap.splice(Math.floor(Math.random()*cheap.length),1)[0]);
  while(pick.length<3&&items.length){var cand=items.splice(Math.floor(Math.random()*items.length),1)[0];
    if(pick.indexOf(cand)<0)pick.push(cand);}
  var box=el('shopItems');box.innerHTML='';
  pick.forEach(function(it,si){
    var d=document.createElement('button');d.type='button';d.className='shopCard'+(S.coins<it.price?' cant':'');
    var ic=document.createElement('span');
    if(it.equip>=0){ic.className='equipIcon';ic.style.width='148px';ic.style.height='148px';
      ic.style.backgroundPosition=((it.equip%6)/5*100)+'% '+(Math.floor(it.equip/6)/3*100)+'%';}
    else{ic.className='uiIcon';ic.style.width='148px';ic.style.height='148px';ic.style.backgroundPosition='0% 0%';}
    d.appendChild(ic);
    var tx=document.createElement('div');
    var nm=document.createElement('div');nm.className='nm';nm.textContent=it.name;tx.appendChild(nm);
    var ds=document.createElement('div');ds.className='ds';ds.textContent=it.ds;tx.appendChild(ds);
    var pr=document.createElement('div');pr.className='pr';pr.innerHTML=iconHtml('coin')+'<span>'+it.price+'</span>';tx.appendChild(pr);
    d.appendChild(tx);
    d.addEventListener('pointerenter',function(){kb.shop=si;kbShopRender();});
    d.addEventListener('click',function(){
      kb.shop=si;kbShopRender();
      if(d.classList.contains('bought'))return;
      speak(it.name+'!');
      if(S.coins>=it.price){S.coins-=it.price;S.items[it.equip]=itemCount(it.equip)+1;it.apply();d.classList.add('bought');sfx('coin');el('shopCoins').innerHTML=iconHtml('coin')+'<span>'+S.coins+'</span>';hud();}
    });
    box.appendChild(d);
  });
  el('shopGo').textContent=S.wave+1>=S.totalWaves?'FINAL WAVE GO!':'下一波 GO!';
  kb.shop=0;kbShopRender();kbBlur();
}
el('shopGo').addEventListener('click',function(){
  try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}
  show('shop',false);show('joy',true);show('skillBtn',true);S.mode='battle';
  var comp=S.pendingComp.slice();
  startWave(S.wave+1,comp);
  comp.forEach(function(ci){playVoice(HEROES[ci].voice);});
});

// ---------- result ----------
function endGame(win){
  if(paused){pendingEnd=win;return;} // final-kill timer fired mid-pause
  S.mode='result';kb.result=0;kbResultRender();kbBlur();bgm(win?'win':'calm');show('joy',false);show('skillBtn',false);show('result',true);
  el('resultTitle').textContent=win?'YOU WIN!':'GOOD TRY!';
  el('resultStats').innerHTML='Waves: '+S.wave+' / '+S.totalWaves+'<br>Right answers: '+S.quizRight+'<br>Coins: '+S.coins;
  var box=el('wordCards');box.innerHTML='';
  S.words.forEach(function(w){var d=document.createElement('div');d.className='wordCard';d.innerHTML=iconHtml(w.toLowerCase())+'<span>'+w+'</span>';box.appendChild(d);});
  playVoice(win?(HEROES[SEL.hero].winVoice||'youWin'):'gameOver',true);
  saveBest();
}
function saveBest(){storeSet('press-start-best',JSON.stringify({wave:S.wave,right:S.quizRight,coins:S.coins}));}
el('againBtn').addEventListener('click',function(){audioInit();sfx('start');startGame();});
el('changeHeroBtn').addEventListener('click',openSelect);
el('cover').addEventListener('click',function(){if(S.mode==='cover')openSelect();});

// mute button (created in JS to keep cover static)
var muteBtn=document.createElement('button');muteBtn.id='muteBtn';muteBtn.type='button';muteBtn.textContent='SOUND ON';
muteBtn.style.cssText='position:absolute;right:18px;top:66px;z-index:8;background:rgba(255,248,225,.94);border:3px solid #222;border-radius:999px;font-size:18px;font-weight:900;padding:6px 18px;cursor:pointer';
muteBtn.classList.add('hidden');document.getElementById('stage').appendChild(muteBtn);
muteBtn.addEventListener('click',function(e){e.stopPropagation();muted=!muted;muteBtn.textContent=muted?'SOUND OFF':'SOUND ON';
  if(muted){if(bgmTimer)clearInterval(bgmTimer);if(bgmAudio)bgmAudio.pause();stopVoice();try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}}
  else{audioInit();var cur=bgmMode||(S.mode==='select'?'calm':'');bgmMode='';bgm(cur);}});


// ---------- pause (Stanley 2026-12-30) ----------
// Top-right button in battle/quiz/shop; Esc or P too. Menu: 继续 resume,
// 重来 back to hero select (re-pick hero + difficulty), 退出 back to cover
// (the Xiaohongshu container cannot quit the app, cover is the exit).
// While paused the loop freezes (enemies/timers/skill cooldown), BGM and
// voice clips pause in place, quiz read-aloud stops and the current
// question is re-read on resume.
var paused=false,pauseFrom=null,pendingEnd=null;
function pauseBgm(){
  if(bgmTimer){clearInterval(bgmTimer);bgmTimer=null;}
  if(bgmAudio)bgmAudio.pause();
}
function resumeBgm(){
  if(!bgmMode||muted)return;
  if(bgmAudio){var p=bgmAudio.play();
    if(p&&p.catch)p.catch(function(){});
    fadeAudio(bgmAudio,bgmAudio.volume,voiceAudio?bgmVol()*0.35:bgmVol(),350);}
  else{var m=bgmMode;bgmMode='';bgm(m);} // synth fallback / not yet loaded
}
function kbPauseRender(){
  var ids=['pauseResume','pauseRestart','pauseExit'];
  for(var i=0;i<3;i++)el(ids[i]).classList.toggle('kbFocus',i===kb.pause);
}
function openPause(){
  if(paused||(S.mode!=='battle'&&S.mode!=='quiz'&&S.mode!=='shop'))return;
  paused=true;pauseFrom=S.mode;kb.pause=0;kbPauseRender();kbBlur();
  keys={};keyOrder=[];S.joy.on=false;S.joy.x=0;S.joy.y=0;
  knob.style.transform='translate(-50%,-50%)';
  pauseBgm();
  if(voiceAudio){voiceAudio.pause();
    if(voiceTimer){clearTimeout(voiceTimer);voiceTimer=null;}}
  if(S.mode==='quiz'){
    stopRead();
    if(quiz.advanceTimer){clearTimeout(quiz.advanceTimer);quiz.advanceTimer=null;}
    quiz.advToken++; // any in-flight feedback advance is void; resume replays it
  }else{
    try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}
  }
  show('pauseMenu',true);sfx('select');
}
function closePause(){
  paused=false;pauseFrom=null;show('pauseMenu',false);
}
function resumeGame(){
  if(!paused)return;
  var from=pauseFrom;closePause();sfx('select');
  resumeBgm();
  if(voiceAudio){var p=voiceAudio.play();if(p&&p.catch)p.catch(function(){});
    var a=voiceAudio;
    voiceTimer=setTimeout(function(){if(voiceAudio===a){voiceAudio=null;nextVoice();}},6500);}
  if(from==='quiz'){
    if(!quiz.answered)replayQuiz(); // re-read the current question in full
    else{ // was in answer feedback: replay it, then advance as usual
      var q=quiz.qs[quiz.i],btns=el('quizOpts').children,rightBtn=null;
      for(var k=0;k<btns.length;k++)if(btns[k].getAttribute('data-opt')===q.answer)rightBtn=btns[k];
      var myToken=++quiz.advToken,advanced=false;
      function go(){if(advanced||myToken!==quiz.advToken||paused)return;advanced=true;
        if(quiz.advanceTimer){clearTimeout(quiz.advanceTimer);quiz.advanceTimer=null;}
        advanceQuiz();}
      quiz.advanceTimer=setTimeout(go,4200);
      speakSeq([{text:q.read_aloud,el:rightBtn}],function(){
        if(myToken!==quiz.advToken||paused)return;
        if(quiz.advanceTimer)clearTimeout(quiz.advanceTimer);
        quiz.advanceTimer=setTimeout(go,600);});
    }
  }
  if(pendingEnd!==null){var w=pendingEnd;pendingEnd=null;endGame(w);}
}
function leaveRun(){ // shared teardown for 重来 / 退出
  closePause();pendingEnd=null;
  stopRead();
  if(quiz.advanceTimer){clearTimeout(quiz.advanceTimer);quiz.advanceTimer=null;}
  quiz.advToken++;
  stopVoice();
  try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}
  keys={};keyOrder=[];
}
function restartToSelect(){leaveRun();openSelect();} // 重来: re-pick hero/difficulty
function exitToCover(){
  leaveRun();bgm('');S.mode='cover';
  show('select',false);show('quiz',false);show('shop',false);show('result',false);
  show('hud',false);show('joy',false);show('skillBtn',false);show('muteBtn',false);
  show('subtitle',false);show('cover',true);
}
el('pauseBtn').addEventListener('click',function(e){e.stopPropagation();audioInit();openPause();});
el('pauseResume').addEventListener('click',function(){audioInit();resumeGame();});
el('pauseRestart').addEventListener('click',function(){audioInit();sfx('select');restartToSelect();});
el('pauseExit').addEventListener('click',function(){audioInit();sfx('select');exitToCover();});

// ---------- keyboard menu navigation (Stanley: arrows + space) ----------
// Quiz: up/down (also left/right, Tab, W/S) move the gold frame, space
// confirms exactly like a tap (hear the answer, then judged). Select:
// arrows move the P1 cursor, Tab cycles hero/QUESTIONS/GAME zones, space
// starts. Shop: left/right pick a card or GO, space buys / goes.
var kb={quiz:0,shop:0,zone:0,result:0,pause:0};
function kbBlur(){try{if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();}catch(e){}}
function kbQuizRender(){var bs=el('quizOpts').children;
  for(var i=0;i<bs.length;i++)bs[i].classList.toggle('kbFocus',i===kb.quiz);}
function kbShopRender(){var cs=el('shopItems').children;
  for(var i=0;i<cs.length;i++)cs[i].classList.toggle('kbFocus',i===kb.shop);
  el('shopGo').classList.toggle('kbFocus',kb.shop>=cs.length);}
function kbResultRender(){el('againBtn').classList.toggle('kbFocus',kb.result===0);
  el('changeHeroBtn').classList.toggle('kbFocus',kb.result===1);}
function kbMoveQuiz(d){
  if(quiz.answered||quiz.picking)return;
  var bs=el('quizOpts').children;if(!bs.length)return;
  kb.quiz=(kb.quiz+d+bs.length)%bs.length;kbQuizRender();sfx('select');
  // Hear the focused answer (pre-readers); interrupts the prompt read,
  // R or the speaker button replays the whole question.
  speakSeq([{text:bs[kb.quiz].getAttribute('data-opt'),el:bs[kb.quiz]}]);
}
function kbConfirmQuiz(){
  if(quiz.answered||quiz.picking)return;
  var bs=el('quizOpts').children,b=bs[kb.quiz];if(!b)return;
  pick(b,b.getAttribute('data-opt')); // same path as tap: read, then judge
}
function kbMoveShop(d){
  var cs=el('shopItems').children,n=cs.length+1; // cards + GO
  kb.shop=(kb.shop+d+n)%n;kbShopRender();sfx('select');
  if(kb.shop<cs.length){var nm=cs[kb.shop].querySelector('.nm');if(nm)speak(nm.textContent+'!');}
  else speak(el('shopGo').textContent);
}
function kbConfirmShop(){
  var cs=el('shopItems').children;
  if(kb.shop<cs.length)cs[kb.shop].click();else el('shopGo').click();
}
function kbSelectHero(n){
  if(n===SEL.hero)return;
  SEL.hero=n;renderSelect();sfx('select');playVoice(HEROES[n].voice,true);
}
function menuKey(e,k){
  var mode=S.mode;
  var confirm=(k===' '||k==='enter');
  if(paused){
    if(k==='escape'||k==='p'){if(!e.repeat)resumeGame();return true;}
    if(k==='arrowdown'||k==='arrowright'||k==='s'||k==='d'||(k==='tab'&&!e.shiftKey)){
      kb.pause=(kb.pause+1)%3;kbPauseRender();sfx('select');return true;}
    if(k==='arrowup'||k==='arrowleft'||k==='w'||k==='a'||(k==='tab'&&e.shiftKey)){
      kb.pause=(kb.pause+2)%3;kbPauseRender();sfx('select');return true;}
    if(confirm){if(!e.repeat)[resumeGame,restartToSelect,exitToCover][kb.pause]();return true;}
    return true; // swallow everything else while paused
  }
  if((k==='escape'||k==='p')&&(mode==='battle'||mode==='quiz'||mode==='shop')){
    if(!e.repeat)openPause();return true;}
  if(mode==='battle')return false;
  if(mode==='cover'){
    if(confirm){if(!e.repeat){audioInit();openSelect();}return true;}
    return false;
  }
  if(mode==='quiz'){
    if(k==='arrowdown'||k==='arrowright'||k==='s'||k==='d'||(k==='tab'&&!e.shiftKey)){kbMoveQuiz(1);return true;}
    if(k==='arrowup'||k==='arrowleft'||k==='w'||k==='a'||(k==='tab'&&e.shiftKey)){kbMoveQuiz(-1);return true;}
    if(confirm){if(!e.repeat)kbConfirmQuiz();return true;}
    if(k==='r'){if(!e.repeat)replayQuiz();return true;}
    return false;
  }
  if(mode==='shop'){
    if(k==='arrowright'||k==='arrowdown'||k==='d'||k==='s'||(k==='tab'&&!e.shiftKey)){kbMoveShop(1);return true;}
    if(k==='arrowleft'||k==='arrowup'||k==='a'||k==='w'||(k==='tab'&&e.shiftKey)){kbMoveShop(-1);return true;}
    if(confirm){if(!e.repeat)kbConfirmShop();return true;}
    return false;
  }
  if(mode==='select'){
    if(k==='tab'){kb.zone=(kb.zone+(e.shiftKey?2:1))%3;renderSelect();sfx('select');return true;}
    if(confirm){if(!e.repeat){audioInit();sfx('start');startGame();}return true;}
    if(k==='escape'){el('selBack').click();return true;}
    var dx=(k==='arrowright'||k==='d')?1:(k==='arrowleft'||k==='a')?-1:0;
    var dy=(k==='arrowdown'||k==='s')?1:(k==='arrowup'||k==='w')?-1:0;
    if(!dx&&!dy)return false;
    audioInit();
    if(kb.zone===0){
      var cols=PORTRAIT?4:6;
      kbSelectHero((SEL.hero+dx+dy*cols+PLAYABLE)%PLAYABLE);
    }else{
      var key=kb.zone===1?'q':'g',d=dx||dy;
      SEL[key]=Math.max(0,Math.min(2,SEL[key]+d));renderSelect();sfx('select');
    }
    return true;
  }
  if(mode==='result'){
    if(k==='arrowright'||k==='arrowdown'||k==='d'||k==='s'||k==='tab'){kb.result=(kb.result+1)%2;kbResultRender();sfx('select');return true;}
    if(k==='arrowleft'||k==='arrowup'||k==='a'||k==='w'){kb.result=(kb.result+1)%2;kbResultRender();sfx('select');return true;}
    if(confirm){if(!e.repeat)(kb.result===0?el('againBtn'):el('changeHeroBtn')).click();return true;}
    return false;
  }
  return false;
}

// ---------- input ----------
var joyEl=el('joy'),knob=el('joyKnob'),joyId=null;
function joyMove(e){
  var r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
  var dx=e.clientX-cx,dy=e.clientY-cy,d=Math.hypot(dx,dy),max=r.width/2;
  if(d>max){dx*=max/d;dy*=max/d;}
  knob.style.transform='translate(calc(-50% + '+(dx/stageScale)+'px),calc(-50% + '+(dy/stageScale)+'px))';
  S.joy.x=dx/max;S.joy.y=dy/max;
}
joyEl.addEventListener('pointerdown',function(e){joyId=e.pointerId;S.joy.on=true;joyEl.setPointerCapture(e.pointerId);joyMove(e);e.preventDefault();});
joyEl.addEventListener('pointermove',function(e){if(e.pointerId===joyId)joyMove(e);});
function joyEnd(e){if(e.pointerId!==joyId)return;joyId=null;S.joy.on=false;S.joy.x=0;S.joy.y=0;knob.style.transform='translate(-50%,-50%)';}
joyEl.addEventListener('pointerup',joyEnd);joyEl.addEventListener('pointercancel',joyEnd);
var keys={},keyOrder=[]; // press order: last direction pressed wins per axis
function keyAxis(k){return(k==='a'||k==='arrowleft'||k==='d'||k==='arrowright')?'x':(k==='w'||k==='arrowup'||k==='s'||k==='arrowdown')?'y':null;}
function keyDir(axis){for(var i=keyOrder.length-1;i>=0;i--){var k=keyOrder[i];if(keyAxis(k)===axis)
  return(k==='a'||k==='arrowleft'||k==='w'||k==='arrowup')?-1:1;}return 0;}
addEventListener('keydown',function(e){var k=e.key.toLowerCase();
  if(k===' '||k==='tab'||k.indexOf('arrow')===0)e.preventDefault(); // no page scroll / focus jump
  if(menuKey(e,k))return; // menus: arrows + space (battle falls through)
  if(e.repeat)return; // held-key auto-repeat must not retrigger anything
  keys[k]=true;if(keyAxis(k)&&keyOrder.indexOf(k)<0)keyOrder.push(k);
  if(k===' ')useSkill();});
addEventListener('keyup',function(e){var k=e.key.toLowerCase();
  if(k===' ')e.preventDefault(); // focused button must not re-fire on space-up
  keys[k]=false;
  var i=keyOrder.indexOf(k);if(i>=0)keyOrder.splice(i,1);});
addEventListener('blur',function(){keys={};keyOrder=[];});
function useSkill(){
  if(S.mode!=='battle'||S.p.skillCd>0)return;
  var hero=HEROES[SEL.hero];
  S.p.skillCd=S.skillCdMax||hero.cd;S.p.skillT=.72;sfx('skill');playVoice(hero.skillVoice);
  var R=(SEL.hero===3?520:SEL.hero===9?480:360)*(1+itemCount(18)*.25),dmg=(3+S.atk+(SEL.hero===11?2:0))*S.skillDmgMul;
  if(SEL.hero===5){ // Sunny: Press Start Power - buff companions + heal 1
    S.buffT=8;S.hearts=Math.min(S.maxHearts,S.hearts+1);hud();
    subtitle('Press Start Power!');
  }else{
    if(SEL.hero===6){S.shield+=1;subtitle('Frog Shield!');} // Frog: shield + starburst
    if(SEL.hero===7){S.shield+=1;S.hearts=Math.min(S.maxHearts,S.hearts+1);hud();subtitle('Super Power-Up!');} // Power Princess: heal+shield+burst
    if(SEL.hero===10){S.hearts=Math.min(S.maxHearts,S.hearts+1);hud();} // Moonbeam heal
    S.enemies.slice().forEach(function(en){if(Math.hypot(en.x-S.p.x,en.y-S.p.y)<R){
      if(SEL.hero===9||SEL.hero===10)en.slowT=3.5; // Big Song / Moonbeam slow
      if(SEL.hero===7||SEL.hero===6)en.stunT=1.8; // Power-up burst / shield burst
      damageEnemy(en,dmg);}});
    if(S.boss&&Math.hypot(S.boss.x-S.p.x,S.boss.y-S.p.y)<460)damageBoss((4+S.atk)*S.skillDmgMul);
    if(SEL.hero===3||SEL.hero===8){S.p.dashT=.3;S.p.dashVx=S.p.face*800;} // Jody turbo / Simon spike dash: glide, no teleport jump
    if(itemCount(10))S.p.inv=Math.max(S.p.inv,.8); // Turbo Boosters
    if(SEL.hero===1){S.p.inv=Math.max(S.p.inv,1.2);} // Mega dig invuln
  }
  burst(S.p.x,S.p.y,hero.color,26+8*itemCount(8)+8*itemCount(9));
  fxPush('skillring',S.p.x,S.p.y,R,hero.color,.6); // claws (18) already scale R
  if(itemCount(9))fxPush('bolts',S.p.x,S.p.y-80,90+30*itemCount(9),'#ffe93c',.5);
  if(itemCount(8))fxPush('stars',S.p.x,S.p.y-90,110+24*itemCount(8),'#c77dff',.7);
}
var skillBtnEl=el('skillBtn');
el('skillCd').style.pointerEvents='none';
skillBtnEl.addEventListener('pointerdown',function(e){e.preventDefault();e.stopPropagation();useSkill();});
skillBtnEl.addEventListener('click',function(e){e.preventDefault();});

// ---------- combat ----------
function burst(x,y,color,n){for(var i=0;i<n;i++){var a=Math.random()*6.28,v=80+Math.random()*260;S.parts.push({x:x,y:y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-60,t:.55,color:color});}}
// Equipment VFX (Stanley: bought power must be visible - atk gear makes
// bullets bigger/brighter, etc). All procedural canvas, zero new assets.
function fxPush(kind,x,y,r,color,max){S.fx.push({kind:kind,x:x,y:y,r:r,color:color,t:0,max:max||.55});}
function en0h(en){return (en&&en.h?en.h:120)*.92;}
function atkStacks(){return itemCount(2)+itemCount(14)+itemCount(23);} // gloves+crown+star
function shotRadius(){return Math.min(40,13*(1+.38*itemCount(2)+.55*itemCount(14)+.38*itemCount(23)));}
function heroShot(x,y,tx,dmg,spd,color,extra){
  var sh={x:x,y:y,tx:tx,dmg:dmg,spd:spd,color:color,r:shotRadius(),
    water:itemCount(5),fire:itemCount(6),light:itemCount(7),hook:itemCount(17),fromHero:1};
  if(extra)for(var k in extra)sh[k]=extra[k];
  S.shots.push(sh);return sh;
}
function damageEnemy(en,dmg){
  en.hp-=dmg;en.hitT=.15;sfx('hit');
  if(en.hp<=0){en.dead=true;S.kills++;burst(en.x,en.y-40,'#ffd23f',12);
    // Coin economy +~40% (Stanley: coins slightly short): regular mobs
    // +30% expected via bonus-coin chance, elites x1.4, coin monster
    // (type 11) bursts 9 coins in a ring so kids notice it.
    var drop=en.type===11?9:en.elite?Math.round(en.coin*1.4):
      en.coin+(Math.random()<.3*en.coin?1:0);
    drop+=itemCount(21)&&Math.random()<.3*itemCount(21)?1:0;
    if(en.type===11){burst(en.x,en.y-50,'#ffc61a',30);sfx('coin');
      for(var i=0;i<drop;i++){var ca=i/drop*6.28;
        S.coinsArr.push({x:en.x+Math.cos(ca)*70,y:en.y+Math.sin(ca)*38,vx:0,vy:0});}}
    else for(var i=0;i<drop;i++)S.coinsArr.push({x:en.x+(Math.random()-.5)*50,y:en.y+(Math.random()-.5)*30,vx:0,vy:0});}
}
function kingTransform(b,toStage){
  b.stage=toStage;b.transformT=1.6;b.atkT=2.4;b.summonT=3.5;b.whirlT=0;b.chargeT=0;b.chg='';b.trail=[];b.ft=0;
  b.name=KING_FORMS[toStage].name;b.h=KING_FORMS[toStage].h;
  burst(b.x,b.y-b.h*.5,'#ffd23f',46);burst(b.x,b.y-60,'#ff7b1c',30);sfx('boom');
  bgm('king'+(toStage+1));playVoice(KING_FORMS[toStage].voice,true);
  subtitle(KING_FORMS[toStage].name+'!');
  for(var i=0;i<2+toStage;i++)spawnEnemy(i%2,false); // robots rush in on transform
}
function damageBoss(dmg){var b=S.boss;if(!b)return;
  if(b.transformT>0)return; // transforming: invulnerable, let kids watch
  if(itemCount(12))dmg*=1+itemCount(12)*.25; // Wisdom Map
  b.hp-=dmg;b.hitT=.15;sfx('hit');
  if(b.kind==='king'&&b.hp>0){var frac=b.hp/b.maxhp;
    var want=frac<=1/3?2:frac<=2/3?1:0;
    if(want>b.stage)kingTransform(b,want);}
  if(b.hp<=0){burst(b.x,b.y-120,'#ff7b1c',60);sfx('boom');
    var wasFinal=b.final;S.boss=null;
    for(var i=0;i<35;i++)S.coinsArr.push({x:b.x+(Math.random()-.5)*160,y:b.y+(Math.random()-.5)*80,vx:0,vy:0});
    if(wasFinal)setTimeout(function(){endGame(true);},700);
    else{subtitle(b.name+' DOWN!');bgm(sceneBgm(S.scene));}}}
function hurtPlayer(){
  if(S.p.inv>0||S.mode!=='battle')return;
  if(S.shield>0){S.shield--;S.p.inv=1;subtitle('Frog Shield!');fxPush('shieldpop',S.p.x,S.p.y-80,105,itemCount(15)?'#4fe3ff':'#7be382',.45);return;}
  S.hearts--;S.p.inv=1.1;S.p.hurtT=.5;sfx('hurt');hud();
  if(itemCount(20)){fxPush('mirror',S.p.x,S.p.y-84,120+26*itemCount(20),'#b8f1ff',.5);
    S.enemies.slice().forEach(function(en){ // Magic Mirror
    if(Math.hypot(en.x-S.p.x,en.y-S.p.y)<300)damageEnemy(en,2*itemCount(20));});}
  if(S.time-lastHurtVoice>4){lastHurtVoice=S.time;playVoice(HEROES[SEL.hero].hurtVoice||'hurt');}
  if(S.hearts<=0)endGame(false);
}
function nearest(x,y,range){
  var best=null,bd=range;
  S.enemies.forEach(function(en){var d=Math.hypot(en.x-x,en.y-y);if(d<bd){bd=d;best=en;}});
  if(S.boss){var d2=Math.hypot(S.boss.x-x,S.boss.y-y);if(d2<bd+120)best=S.boss;}
  return best;
}
// Boss charge: wind-up telegraph -> ease-in-out glide dash -> recover.
// No teleport: position is parametric in charge progress, so per-frame
// steps stay small and the animation clock restarts at wind-up.
function bossStartCharge(b,dx,dy,d,dist,dur){
  b.chg='wind';b.chgT=0;b.chgWind=.48;b.chgDur=dur;b.chgDist=dist;
  b.chgDx=dx/d;b.chgDy=dy/d;b.chgSx=b.x;b.chgSy=b.y;
  b.animT=0;b.frame=0;b.face=b.chgDx>=0?1:-1;sfx('skill');
  burst(b.x-b.chgDx*70,b.y-24,'#ffffff',10);
}
function bossChargeStep(b,dt){
  if(!b.chg)return false;
  b.animT+=dt;b.face=b.chgDx>=0?1:-1;
  if(b.chg==='wind'){
    b.chgT+=dt;var k=Math.min(1,b.chgT/b.chgWind);
    var back=36*Math.sin(k*Math.PI*.5); // pull back, easing out
    b.x=b.chgSx-b.chgDx*back+(Math.random()-.5)*7*k;
    b.y=b.chgSy-b.chgDy*back*.82;
    b.frame=k<.5?0:1;
    if(k>=1){b.chg='dash';b.chgT=0;b.chgSx=b.x;b.chgSy=b.y;sfx('boom');
      burst(b.x-b.chgDx*90,b.y-20,'#ffe9b0',16);}
  }else if(b.chg==='dash'){
    b.chgT+=dt;var k2=Math.min(1,b.chgT/b.chgDur);
    var e=k2<.5?4*k2*k2*k2:1-Math.pow(-2*k2+2,3)/2; // accel then decel
    b.x=b.chgSx+b.chgDx*b.chgDist*e;
    b.y=b.chgSy+b.chgDy*b.chgDist*e*.82;
    clampGround(b);
    b.frame=2+Math.min(5,Math.floor(k2*6)); // frames 2..7 in order
    b.trailT-=dt;
    if(b.trailT<=0){b.trailT=.035;
      b.trail.push({x:b.x,y:b.y,face:b.face,frame:b.frame,t:.34});}
    if(Math.random()<.7)burst(b.x-b.chgDx*80,b.y-14,'#ffffff',2);
    if(Math.hypot(S.p.x-b.x,S.p.y-b.y)<(b.kind==='king'?178:158))hurtPlayer();
    if(k2>=1){b.chg='recover';b.chgT=0;burst(b.x+b.chgDx*70,b.y-24,'#ffe9b0',14);}
  }else{ // recover: brief slow stop, no instant snap back to chase speed
    b.chgT+=dt;b.frame=7;
    if(b.chgT>=.38){b.chg='';b.chgT=0;b.ft=0;b.frame=0;}
  }
  return true;
}
function update(dt){
  if(S.mode!=='battle')return;
  S.time+=dt;S.waveTime+=dt;var p=S.p,wv=curWave();
  var mx=S.joy.x,my=S.joy.y,kx=keyDir('x'),ky=keyDir('y');
  if(kx)mx=kx;if(ky)my=ky; // keyboard: newest direction wins, opposite keys never cancel to a dead stop
  var ml=Math.hypot(mx,my);if(ml>1){mx/=ml;my/=ml;} // diagonal normalized
  // Smooth velocity: turns curve through instead of velocity snapping /
  // zeroing for a frame (keyboard input is discrete, joystick is analog).
  var blend=1-Math.exp(-14*dt);
  p.vx+=(mx*S.speed-p.vx)*blend;p.vy+=(my*S.speed-p.vy)*blend;
  if(ml<.05&&Math.hypot(p.vx,p.vy)<4){p.vx=0;p.vy=0;}
  p.x+=p.vx*dt;
  p.y+=p.vy*dt;
  if(p.dashT>0){p.dashT-=dt;p.x+=p.dashVx*dt;} // dash glides over .3s
  clampGround(p);
  if(Math.abs(mx)>.1)p.face=mx>0?1:-1;
  p.inv=Math.max(0,p.inv-dt);p.atkCd-=dt;p.skillCd=Math.max(0,p.skillCd-dt);
  p.hurtT=Math.max(0,p.hurtT-dt);p.skillT=Math.max(0,p.skillT-dt);
  var moving=ml>.12||Math.hypot(p.vx,p.vy)>26; // run clock keeps going through a turn
  var nextAnim=p.hurtT>0?'hurt':p.skillT>0?'skill':moving?'run':(p.atkCd>.35?'attack':'idle');
  if(nextAnim!==p.anim){p.prevAnim=p.anim;p.prevFrame=p.frame;p.blendT=.09;p.anim=nextAnim;p.animT=0;} // per-anim clock: skill always starts at frame 0
  // spawn
  S.spawnT-=dt;
  if(S.spawnLeft>0&&S.spawnT<=0&&S.enemies.length<GDIFF[SEL.g].cap){
    S.spawnT=GDIFF[SEL.g].spawn;S.spawnLeft--;
    var t=wv.types[Math.floor(Math.random()*wv.types.length)];
    spawnEnemy(t,false);
    // elites arrive mid-wave, one at a time
    if(S.eliteQueue&&S.eliteQueue.length&&S.spawnLeft<=Math.round(wv.quota*.45))
      spawnEnemy(S.eliteQueue.shift(),true);
  }
  // periodic equipment: Singing Mic slow / Whale Water Gun push
  if(itemCount(11)){S.micT-=dt;if(S.micT<=0){S.micT=9;subtitle('La la la!');
    fxPush('notering',p.x,p.y-70,300+60*itemCount(11),'#ff6fb5',.9);
    S.enemies.forEach(function(en){en.slowT=Math.max(en.slowT||0,2);});}}
  if(itemCount(22)){S.whaleT-=dt;if(S.whaleT<=0){S.whaleT=7;burst(p.x,p.y-60,'#4fc3ff',20);
    fxPush('whale',p.x,p.y,340,'#4fc3ff',.8);
    S.enemies.forEach(function(en){var dx=en.x-p.x,dy=en.y-p.y,d=Math.hypot(dx,dy)||1;
      if(d<340){en.x+=dx/d*170;en.y+=dy/d*170;clampGround(en);}});}}
  // player auto attack
  S.buffT=Math.max(0,S.buffT-dt);
  var hero=HEROES[SEL.hero];
  if(p.atkCd<=0){var tg=nearest(p.x,p.y,hero.range);
    if(tg){p.atkCd=hero.rate;if(Math.abs(p.vx)<30)p.face=tg.x>=p.x?1:-1; // no face flip-flop while running
      heroShot(p.x,p.y-76,tg,S.atk,760,hero.color,
        {pierce:hero.pierce||0,slow:hero.slow||0,coinUp:hero.coinUp||0});
      if(itemCount(19)){var tg2=null,bd2=hero.range;
        S.enemies.forEach(function(en){if(en===tg)return;var d2=Math.hypot(en.x-p.x,en.y-p.y);
          if(d2<bd2){bd2=d2;tg2=en;}});
        if(tg2)heroShot(p.x,p.y-96,tg2,S.atk*.7,760,'#4fc3ff',{r:shotRadius()*.8,antenna:1});}
      if(SEL.hero===5&&S.buffT>0){ // Sunny triple star bolts while buffed
        heroShot(p.x-24,p.y-96,tg,1,700,hero.color);
        heroShot(p.x+24,p.y-96,tg,1,700,hero.color);}}}
  // companions: independent hunters, each claims a different target
  var claimed=[];
  S.companions.forEach(function(c,i){
    if(!c.target||c.target.dead||(c.target===S.boss&&!S.boss))c.target=null;
    if(c.target&&claimed.indexOf(c.target)>=0&&c.target!==S.boss)c.target=null;
    if(!c.target){
      var best=null,bd=1050;
      S.enemies.forEach(function(en){if(claimed.indexOf(en)>=0)return;
        var dd=Math.hypot(en.x-c.x,en.y-c.y);if(dd<bd){bd=dd;best=en;}});
      if(!best&&S.boss)best=S.boss;
      c.target=best;
    }
    if(c.target)claimed.push(c.target);
    var farHome=Math.hypot(c.x-p.x,c.y-p.y)>980;
    var ch=HEROES[c.ci],gx,gy,range=ch.range>380?310:110,speed=ch.spd*1.18*(S.buffT>0?1.25:1); // ranged heroes keep distance, melee close in
    if(c.target&&!farHome){
      var tx=c.target.x,ty=c.target.y,td=Math.hypot(tx-c.x,ty-c.y)||1;
      if(td>range){gx=tx-(tx-c.x)/td*range*.8;gy=ty-(ty-c.y)/td*range*.8;}
      else if(ch.range>380&&td<210){gx=c.x-(tx-c.x)/td*120;gy=c.y-(ty-c.y)/td*120;} // Robo backs off
      else{gx=c.x;gy=c.y;}
      c.face=tx>=c.x?1:-1;
    }else{ // no target / too far: spread formation around player
      gx=p.x+(i-(S.companions.length-1)/2)*190;gy=p.y+78;
    }
    var dx=gx-c.x,dy=gy-c.y,d=Math.hypot(dx,dy);
    if(d>10){c.x+=dx/d*Math.min(d,speed*dt);c.y+=dy/d*Math.min(d,speed*dt);if(!c.target&&Math.abs(dx)>4)c.face=dx>0?1:-1;}
    clampGround(c);
    c.cd-=dt;
    if(c.cd<=0&&c.target){
      var t2=c.target,td2=Math.hypot(t2.x-c.x,t2.y-c.y);
      if(td2<Math.max(180,ch.range*.95)){c.cd=HEROES[c.ci].rate*1.4/(S.buffT>0?1.4:1);c.face=t2.x>=c.x?1:-1;
        S.shots.push({x:c.x,y:c.y-c.h*.62,tx:t2,dmg:S.compDmgMul,spd:840,color:HEROES[c.ci].color,r:Math.min(30,13*(1+.3*itemCount(13))),bell:itemCount(13)});}
    }
    c.ft+=dt;c.frame=Math.floor(c.ft*10)%8;
  });
  // shots
  S.shots=S.shots.filter(function(s){
    if(s.hostile){s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;
      if(Math.hypot(p.x-s.x,(p.y-70)-s.y)<44){hurtPlayer();return false;}
      return s.life>0;}
    if(!s.tx||s.tx.dead)return false;
    var ty=s.tx===S.boss?s.tx.y-s.tx.h*.55:s.tx.y-45;
    var dx=s.tx.x-s.x,dy=ty-s.y,d=Math.hypot(dx,dy);
    if(d<34){if(s.tx===S.boss)damageBoss(s.dmg);
      else{if(s.slow)s.tx.slowT=2;
        var sd=s.dmg;
        if(itemCount(7)&&(s.tx.type===3||s.tx.type===16||s.tx.type===20))sd*=1+itemCount(7)*.5; // Light vs ghosts
        if(itemCount(17)&&Math.random()<.18*itemCount(17)){s.tx.stunT=1.2;fxPush('stars',s.tx.x,s.tx.y-en0h(s.tx),44,'#ffd23f',.8);} // Pirate Hook
        damageEnemy(s.tx,sd);
        if(s.fire&&!s.tx.dead){burst(s.tx.x,s.tx.y-46,'#ff7b1c',6+4*s.fire);damageEnemy(s.tx,itemCount(6)*.5);} // Fire burn
        if(s.light)fxPush('glow',s.tx.x,s.tx.y-46,52+14*s.light,'#ffd23f',.4);
        if(itemCount(5)){var sx0=s.tx.x,sy0=s.tx.y;fxPush('splash',sx0,sy0-30,120,'#29a7ff',.45); // Water splash
          S.enemies.slice().forEach(function(en){if(en!==s.tx&&!en.dead&&
            Math.hypot(en.x-sx0,en.y-sy0)<130)damageEnemy(en,itemCount(5)*.6);});}
        if(s.coinUp&&Math.random()<.3)S.coinsArr.push({x:s.tx.x,y:s.tx.y,vx:0,vy:0});
        if(s.pierce>0){s.pierce--;var nx=nearest(s.x,s.y,300);
          if(nx&&nx!==s.tx&&nx!==S.boss){s.tx=nx;return true;}}}
      return false;}
    s.x+=dx/d*s.spd*dt;s.y+=dy/d*s.spd*dt;return true;
  });
  // enemies
  S.enemies.forEach(function(en){
    // aggro: some enemies chase a companion instead of the player
    if(S.companions.length&&(!en.aggroC||S.companions.indexOf(en.aggroC)<0)){
      en.aggroC=(Math.random()<.45)?S.companions[Math.floor(Math.random()*S.companions.length)]:null;
    }
    var tp=(en.aggroC&&Math.hypot(en.aggroC.x-en.x,en.aggroC.y-en.y)<760)?en.aggroC:p;
    var dx=tp.x-en.x,dy=tp.y-en.y,d=Math.hypot(dx,dy)||1;
    var dp=Math.hypot(p.x-en.x,p.y-en.y);
    var ux=dx/d,uy=dy/d,sp=en.spd,wob=0;
    en.stunT=Math.max(0,(en.stunT||0)-dt);en.slowT=Math.max(0,(en.slowT||0)-dt);
    if(en.stunT>0)sp=0;else if(en.slowT>0)sp*=.45;
    if(itemCount(16)&&(en.type===3||en.type===16||en.type===20))sp*=.55; // Moon Orb
    en.atkT-=dt;
    if(en.type===3||en.type===16||en.type===20)wob=Math.sin(S.time*4+en.ft*9)*.6; // ghost wobble
    else if(en.type===9)wob=Math.sin(S.time*6+en.ft*11)*.9;          // blue robot snake
    else if(en.type===15){wob=Math.sin(S.time*7+en.ft*9)*.5;sp*=0.7+Math.abs(Math.sin(S.time*7+en.ft*9))*.8;} // monkey leap
    else if(en.type===8||en.type===13||en.type===18||en.type===19){ // racer/skate/assistant charge
      if(en.dashT>0){en.dashT-=dt;sp=en.spd*(1+1.9*Math.sin(Math.PI*Math.max(0,1-en.dashT/.5)));}
      else if(d<520&&d>160&&en.atkT<=0){en.dashT=.5;en.atkT=2.6*GDIFF[SEL.g].atk;}}
    else if(en.type===17){ // robo snake strike
      if(en.dashT>0){en.dashT-=dt;sp=en.spd*(1+2.2*Math.sin(Math.PI*Math.max(0,1-en.dashT/.4)));}
      else if(d<400&&d>120&&en.atkT<=0){en.dashT=.4;en.atkT=3*GDIFF[SEL.g].atk;}}
    else if(en.type===4)wob=Math.sin(S.time*1.8+en.ft*7)*.85;          // crab strafe
    else if(en.type===2){                                              // lizard lunge
      if(en.dashT>0){en.dashT-=dt;sp=en.spd*(1+2.3*Math.sin(Math.PI*Math.max(0,1-en.dashT/.42)));}
      else if(d<430&&d>130&&en.atkT<=0){en.dashT=.42;en.atkT=3*GDIFF[SEL.g].atk;}
    }else if(en.type===5||en.type===10||en.type===21){                 // rocket/green: keep range + shoot
      if(d<320){ux=-ux;uy=-uy;}else if(d<430)sp=0;
      if(en.atkT<=0&&dp<580){en.atkT=3.2*GDIFF[SEL.g].atk;
        var ax=(p.x-en.x)/(dp||1),ay=((p.y-70)-(en.y-70))/(dp||1);
        S.shots.push({hostile:true,x:en.x,y:en.y-70,vx:ax*264*GDIFF[SEL.g].spd,vy:ay*264*GDIFF[SEL.g].spd,life:3,color:'#ff3b57'});}
    }else if(en.type===6){                                             // carrot hop + pop
      sp=en.spd*(0.55+Math.abs(Math.sin(S.time*5.6+en.ft*11))*1.15);
      if(en.fuse<0&&dp<125)en.fuse=.95*GDIFF[SEL.g].atk;
      if(en.fuse>=0){en.fuse-=dt;sp=0;
        if(en.fuse<0){en.dead=true;S.kills++;sfx('boom');
          burst(en.x,en.y-50,'#ff8c1a',24);
          S.coinsArr.push({x:en.x,y:en.y,vx:0,vy:0});
          if(dp<140)hurtPlayer();}}
    }
    if(!(tp!==p&&d<86)&&sp>0){en.x+=(ux-uy*wob)*sp*dt;en.y+=(uy+ux*wob)*sp*dt;}
    en.face=dx>=0?1:-1;en.ft+=dt;en.frame=Math.floor(en.ft*5)%2;en.hitT=Math.max(0,en.hitT-dt);
    if(dp<60&&en.type!==6){var wasInv=S.p.inv>0;hurtPlayer();
      if(!wasInv&&itemCount(4)&&!en.dead)damageEnemy(en,itemCount(4));} // Spiky Hat thorns
  });
  S.enemies=S.enemies.filter(function(e){return !e.dead;});
  // boss
  if(S.boss){var b=S.boss,dx2=p.x-b.x,dy2=p.y-b.y,d2=Math.hypot(dx2,dy2)||1;
    if(!b.chg)b.face=dx2>=0?1:-1;
    b.ft+=dt;if(!b.chg)b.frame=b.kind==='king'?Math.floor(b.ft*8)%8:Math.floor(b.ft*2)%2;
    b.hitT=Math.max(0,b.hitT-dt);
    b.trail=b.trail.filter(function(g){g.t-=dt;return g.t>0;});
    b.phase=b.hp<b.maxhp*.5?1:0;
    if(b.transformT>0){ // transform animation: shake, glow bursts, no attacks
      b.transformT-=dt;
      if(Math.random()<.5)burst(b.x+(Math.random()-.5)*220,b.y-Math.random()*b.h,'#ffd23f',3);
    }else if(b.kind==='king'){
      var kf=KING_FORMS[b.stage],bsp=kf.spd*GDIFF[SEL.g].spd;
      b.whirlT=Math.max(0,b.whirlT-dt);
      if(!bossChargeStep(b,dt)){
        if(d2>(b.stage===2?250:185)){b.x+=dx2/d2*bsp*dt;b.y+=dy2/d2*bsp*dt;}
        b.atkT-=dt;
        if(b.atkT<=0){
          if(b.stage===0){ // body: axe whirlwind spin
            b.atkT=3.4*GDIFF[SEL.g].atk;b.whirlT=.95;sfx('skill');
            burst(b.x,b.y-90,'#ffb020',22);
            if(d2<255)hurtPlayer();
          }else if(b.stage===1){ // mech: glide charge at range, heavy fist up close
            b.atkT=2.9*GDIFF[SEL.g].atk;
            if(d2>330&&d2<860)bossStartCharge(b,dx2,dy2,d2,Math.min(d2+70,610),.64);
            else{sfx('boom');burst(b.x+b.face*180,b.y-50,'#ff7b1c',20);
              if(Math.hypot(p.x-(b.x+b.face*180),p.y-b.y)<205)hurtPlayer();}
          }else{ // giant: ground slam shockwave ring
            b.atkT=3.6*GDIFF[SEL.g].atk;sfx('boom');
            burst(b.x,b.y-30,'#c77dff',34);
            S.rings.push({x:b.x,y:b.y,r:60,max:560,hit:false});
          }}}
      b.summonT-=dt; // king calls robots in every form
      if(b.summonT<=0){b.summonT=b.stage===2?6.5:8;
        if(S.enemies.length<3+SEL.g*2+b.stage)spawnEnemy(Math.random()<.5?0:1,false);}
      if(d2<(b.stage===2?185:125))hurtPlayer();
    }else{
      var bsp2=(b.phase?84:62)*GDIFF[SEL.g].spd;
      if(!bossChargeStep(b,dt)){
        if(d2>210){b.x+=dx2/d2*bsp2*dt;b.y+=dy2/d2*bsp2*dt;}
        b.atkT-=dt;
        if(b.atkT<=0){b.atkT=(b.phase?2.3:3.1)*GDIFF[SEL.g].atk;
          if((b.kind==='pirate'||b.kind==='rabbit')&&d2>280&&d2<780){
            // glide charge with wind-up, replaces the old 230px teleport
            bossStartCharge(b,dx2,dy2,d2,Math.min(d2+50,550),.58);
          }else{sfx('boom');burst(b.x+b.face*170,b.y-40,'#ff7b1c',18);
            if(Math.hypot(p.x-(b.x+b.face*170),p.y-b.y)<190)hurtPlayer();
            if(b.shoot&&d2<760){var ax2=(p.x-b.x)/d2,ay2=((p.y-70)-(b.y-140))/d2;
              S.shots.push({hostile:true,x:b.x,y:b.y-140,vx:ax2*300*GDIFF[SEL.g].spd,vy:ay2*300*GDIFF[SEL.g].spd,life:3,color:'#c77dff'});}}}}
      b.summonT-=dt; // boss calls its scene mob, capped
      if(b.summonT<=0){b.summonT=b.phase?7:10;
        if(S.enemies.length<3+SEL.g*2)spawnEnemy(b.summon,false);}
      if(d2<150)hurtPlayer();
    }
  }
  // giant slam shockwaves: expanding ring, jump distance = safety
  S.rings=S.rings.filter(function(rg){rg.r+=430*dt;
    if(!rg.hit&&Math.abs(Math.hypot(p.x-rg.x,p.y-rg.y)-rg.r)<46){rg.hit=true;hurtPlayer();}
    return rg.r<rg.max;});
  // coins
  S.coinsArr=S.coinsArr.filter(function(c){
    var dx=p.x-c.x,dy=(p.y-40)-c.y,d=Math.hypot(dx,dy);
    if(d<190){c.x+=dx/d*560*dt;c.y+=dy/d*560*dt;}
    if(d<46){S.coins++;sfx('coin');hud();return false;}
    return true;
  });
  S.parts=S.parts.filter(function(pt){pt.t-=dt;pt.x+=pt.vx*dt;pt.y+=pt.vy*dt;pt.vy+=500*dt;return pt.t>0;});
  S.fx=S.fx.filter(function(f){f.t+=dt;return f.t<f.max;});
  // camera
  var cBlend=1-Math.exp(-7*dt);
  S.cam.lx+=(mx*70-S.cam.lx)*cBlend;S.cam.ly+=(my*50-S.cam.ly)*cBlend;
  var camTX=Math.max(0,Math.min(WORLD_W-W,p.x-W/2+S.cam.lx));
  var camTY=Math.max(0,Math.min(WORLD_H-H,p.y-H/2+S.cam.ly));
  S.cam.x+=(camTX-S.cam.x)*cBlend;S.cam.y+=(camTY-S.cam.y)*cBlend;
  // skill cooldown label
  el('skillCd').textContent=p.skillCd>0?Math.ceil(p.skillCd):'';
  // wave clear
  if(S.spawnLeft<=0&&S.enemies.length===0&&!S.boss&&S.mode==='battle'){
    // Wave-clear bonus + auto-collect leftover coins so kids never lose
    // drops they did not walk over: +4 bonus each cleared wave.
    var bonus=4+S.coinsArr.length;S.coins+=bonus;S.coinsArr=[];hud();
    subtitle('Wave clear! +'+bonus+' coins');sfx('coin');startQuiz();}
  p.animT+=dt;p.blendT=Math.max(0,p.blendT-dt);
  var fps=p.anim==='run'?12:p.anim==='idle'?8:11;
  p.frame=p.anim==='skill'?Math.min(7,Math.floor(p.animT*11)):Math.floor(p.animT*fps)%8; // skill plays 0..7 once, no mid-sequence jump
}

// ---------- draw ----------
function drawSheet(img,cw,ch,col,row,x,y,h,face){
  var w=cw*h/ch;ctx.save();ctx.translate(x,y);ctx.scale(face,1);
  ctx.drawImage(img,col*cw,row*ch,cw,ch,-w/2,-h,w,h);ctx.restore();
}
function shadow(x,y,w){ctx.fillStyle='rgba(0,0,0,.20)';ctx.beginPath();ctx.ellipse(x,y,w,w*.24,0,0,6.29);ctx.fill();}

// ---- equipment VFX drawing (procedural, no assets) ----
function starPath(x,y,r,rot){ctx.beginPath();
  for(var i=0;i<10;i++){var a=rot+i*Math.PI/5-Math.PI/2,rr=i%2?r*.45:r;
    var px=x+Math.cos(a)*rr,py=y+Math.sin(a)*rr;i?ctx.lineTo(px,py):ctx.moveTo(px,py);}
  ctx.closePath();}
function heartPath(x,y,r){ctx.beginPath();ctx.moveTo(x,y+r*.85);
  ctx.bezierCurveTo(x-r*1.25,y,x-r*.55,y-r*1.05,x,y-r*.35);
  ctx.bezierCurveTo(x+r*.55,y-r*1.05,x+r*1.25,y,x,y+r*.85);ctx.closePath();}
function noteShape(x,y,r,color){ctx.fillStyle=color;ctx.strokeStyle=color;
  ctx.beginPath();ctx.ellipse(x,y,r*.72,r*.52,-.35,0,6.29);ctx.fill();
  ctx.lineWidth=Math.max(3,r*.22);ctx.beginPath();ctx.moveTo(x+r*.62,y-r*.1);
  ctx.lineTo(x+r*.62,y-r*1.7);ctx.quadraticCurveTo(x+r*1.35,y-r*1.45,x+r*1.15,y-r*.75);ctx.stroke();}
function charmShape(kind,x,y,t){
  ctx.save();ctx.translate(x,y);ctx.lineWidth=3;ctx.strokeStyle='#222';
  if(kind==='carrot'){ctx.rotate(.5);ctx.fillStyle='#ff8c1a';ctx.beginPath();
    ctx.moveTo(-9,-8);ctx.lineTo(9,-8);ctx.lineTo(0,20);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.strokeStyle='#2fae4e';ctx.lineWidth=4;ctx.beginPath();
    ctx.moveTo(0,-8);ctx.lineTo(-7,-20);ctx.moveTo(0,-8);ctx.lineTo(0,-22);ctx.moveTo(0,-8);ctx.lineTo(8,-19);ctx.stroke();}
  else if(kind==='wand'){ctx.rotate(.6);ctx.strokeStyle='#7a4a21';ctx.lineWidth=5;
    ctx.beginPath();ctx.moveTo(0,16);ctx.lineTo(0,-8);ctx.stroke();
    starPath(0,-16,13,t*2);ctx.fillStyle='#ffd23f';ctx.fill();ctx.strokeStyle='#222';ctx.lineWidth=2.5;ctx.stroke();}
  else if(kind==='battery'){ctx.fillStyle='#3fae5a';ctx.fillRect(-10,-16,20,32);ctx.strokeRect(-10,-16,20,32);
    ctx.fillStyle='#222';ctx.fillRect(-5,-21,10,5);
    ctx.fillStyle='#ffe93c';ctx.beginPath();ctx.moveTo(3,-11);ctx.lineTo(-6,2);ctx.lineTo(0,2);
    ctx.lineTo(-3,12);ctx.lineTo(7,-2);ctx.lineTo(1,-2);ctx.closePath();ctx.fill();}
  else if(kind==='mirror'){ctx.fillStyle='#b8f1ff';ctx.beginPath();ctx.ellipse(0,-4,12,17,0,0,6.29);ctx.fill();ctx.stroke();
    ctx.strokeStyle='#c9962e';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(0,13);ctx.lineTo(0,24);ctx.stroke();
    ctx.strokeStyle='rgba(255,255,255,.95)';ctx.lineWidth=3.5;ctx.beginPath();ctx.moveTo(-6,4);ctx.lineTo(4,-13);ctx.stroke();}
  else if(kind==='map'){ctx.rotate(-.18);ctx.fillStyle='#ffe9b8';ctx.fillRect(-16,-12,32,24);ctx.strokeRect(-16,-12,32,24);
    ctx.strokeStyle='#c0392b';ctx.lineWidth=3.5;ctx.beginPath();
    ctx.moveTo(6,-6);ctx.lineTo(12,0);ctx.moveTo(12,-6);ctx.lineTo(6,0);ctx.stroke();
    ctx.strokeStyle='#8a6a35';ctx.lineWidth=2.5;ctx.setLineDash([4,4]);
    ctx.beginPath();ctx.moveTo(-12,8);ctx.quadraticCurveTo(-2,-4,7,-3);ctx.stroke();ctx.setLineDash([]);}
  else if(kind==='drop'){ctx.fillStyle='#29a7ff';ctx.beginPath();ctx.moveTo(0,-20);
    ctx.quadraticCurveTo(14,-2,12,7);ctx.quadraticCurveTo(10,18,0,18);
    ctx.quadraticCurveTo(-10,18,-12,7);ctx.quadraticCurveTo(-14,-2,0,-20);ctx.fill();ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,.8)';ctx.beginPath();ctx.ellipse(-4,4,3.4,6,.4,0,6.29);ctx.fill();}
  else if(kind==='star'){starPath(0,0,18,t*1.6);ctx.fillStyle='#ffd23f';ctx.fill();ctx.stroke();
    ctx.fillStyle='#222';ctx.beginPath();ctx.arc(-4.5,-2,2,0,6.29);ctx.arc(4.5,-2,2,0,6.29);ctx.fill();
    ctx.strokeStyle='#222';ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(0,2,5,.25,2.9);ctx.stroke();}
  ctx.restore();
}
function drawEquipBehind(sx,sy,p){
  var t=S.time,sp=Math.hypot(p.vx,p.vy);
  // Fast Shoes / Turbo: speed lines + afterimage ghosts while running
  if((itemCount(1)||itemCount(10))&&sp>70){
    var ux=p.vx/sp,uy=p.vy/sp,n=3+itemCount(1)+2*itemCount(10);
    ctx.strokeStyle=itemCount(10)?'rgba(79,195,255,.85)':'rgba(255,255,255,.8)';
    ctx.lineWidth=5;ctx.lineCap='round';
    for(var i=0;i<n;i++){var off=(i-(n-1)/2)*22,len=42+((i*37)%30);
      var bx=sx-ux*44-uy*off,by=sy-52-uy*44+ux*off;
      ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(bx-ux*len,by-uy*len*.6);ctx.stroke();}
    ctx.lineCap='butt';
  }
  // Moon Orb: moonlight ring on the ground + orbiting crescent
  if(itemCount(16)){
    ctx.strokeStyle='rgba(150,190,255,.75)';ctx.lineWidth=5;
    ctx.beginPath();ctx.ellipse(sx,sy,96+8*Math.sin(t*2.4),30,0,0,6.29);ctx.stroke();
    var ma=t*1.7,mx=sx+Math.cos(ma)*92,my=sy-96+Math.sin(ma)*26;
    ctx.fillStyle='#ffeeb0';ctx.beginPath();
    ctx.arc(mx,my,15,.9,5.4);ctx.arc(mx+9,my-3,12.5,5.1,1.15,true);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#d9a92e';ctx.lineWidth=2.5;ctx.stroke();
  }
  // Super Mega Star aura
  if(itemCount(23)){
    ctx.strokeStyle='rgba(255,210,63,'+(.55+.3*Math.sin(t*5))+')';ctx.lineWidth=6;
    ctx.beginPath();ctx.ellipse(sx,sy-6,72+6*Math.sin(t*5),24,0,0,6.29);ctx.stroke();
  }
}
function drawEquipFront(sx,sy,p){
  var t=S.time,hh=HEROES[SEL.hero].h,top=sy-hh;
  // shield bubble (Frog green / Ultra Glass cyan double layer)
  if(S.shield>0&&(itemCount(3)||itemCount(15)||SEL.hero===6||SEL.hero===7)){
    var glass=itemCount(15)>0;
    ctx.fillStyle=glass?'rgba(120,230,255,.16)':'rgba(140,255,170,.16)';
    ctx.strokeStyle=glass?'rgba(79,227,255,.95)':'rgba(80,220,120,.95)';ctx.lineWidth=5;
    ctx.beginPath();ctx.ellipse(sx,sy-hh*.52,74,hh*.58,0,0,6.29);ctx.fill();ctx.stroke();
    if(glass||S.shield>1){ctx.lineWidth=3;ctx.beginPath();
      ctx.ellipse(sx,sy-hh*.52,84,hh*.64,0,0,6.29);ctx.stroke();}
    ctx.strokeStyle='rgba(255,255,255,.9)';ctx.lineWidth=6;ctx.lineCap='round';
    ctx.beginPath();ctx.ellipse(sx,sy-hh*.52,62,hh*.5,0,3.6,4.5);ctx.stroke();ctx.lineCap='butt';
  }
  // Spiky Hat: row of spikes on the head
  if(itemCount(4)){
    ctx.fillStyle='#8a5a2b';ctx.strokeStyle='#222';ctx.lineWidth=3;
    for(var i=0;i<5;i++){var hx=sx+(i-2)*19,hy=top+38+Math.abs(i-2)*6;
      ctx.beginPath();ctx.moveTo(hx-10,hy);ctx.lineTo(hx,hy-30-6*itemCount(4));ctx.lineTo(hx+10,hy);
      ctx.closePath();ctx.fill();ctx.stroke();}
  }
  // Golden Crown
  if(itemCount(14)){
    var cy=top+(itemCount(4)?6:28);ctx.fillStyle='#ffc61a';ctx.strokeStyle='#8a5f00';ctx.lineWidth=3.5;
    ctx.beginPath();ctx.moveTo(sx-34,cy);ctx.lineTo(sx-34,cy-26);ctx.lineTo(sx-17,cy-10);
    ctx.lineTo(sx,cy-34);ctx.lineTo(sx+17,cy-10);ctx.lineTo(sx+34,cy-26);ctx.lineTo(sx+34,cy);
    ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle='#ff3b57';ctx.beginPath();ctx.arc(sx,cy-8,6,0,6.29);ctx.fill();
    ctx.fillStyle='#29a7ff';ctx.beginPath();ctx.arc(sx-20,cy-6,4.5,0,6.29);ctx.arc(sx+20,cy-6,4.5,0,6.29);ctx.fill();
  }
  // Robot Antenna: stem + blinking ball + radio waves
  if(itemCount(19)){
    var ax=sx+30*p.face,ay=top+34;
    ctx.strokeStyle='#555';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(ax,ay);ctx.lineTo(ax+8*p.face,ay-42);ctx.stroke();
    var blink=.55+.45*Math.sin(t*6);
    ctx.fillStyle='rgba(255,59,87,'+blink+')';ctx.beginPath();ctx.arc(ax+8*p.face,ay-48,9,0,6.29);ctx.fill();
    ctx.strokeStyle='#222';ctx.lineWidth=2.5;ctx.stroke();
    ctx.strokeStyle='rgba(79,195,255,'+(.35+.35*Math.sin(t*6))+')';ctx.lineWidth=4;
    for(var wv=1;wv<=2;wv++){ctx.beginPath();
      ctx.arc(ax+8*p.face,ay-48,15+wv*13+3*Math.sin(t*6-wv),-2.4,-.7);ctx.stroke();}
  }
  // Singing Mic: notes floating around the hero
  if(itemCount(11)){
    for(var ni=0;ni<3;ni++){var na=t*1.5+ni*2.1;
      noteShape(sx+Math.cos(na)*86,sy-hh*.62+Math.sin(na*1.3)*30,13,'#ff6fb5');}
  }
  // Super Carrot: little hearts orbiting
  if(itemCount(0)){
    for(var hi=0;hi<3;hi++){var ha=t*2+hi*2.1;
      heartPath(sx+Math.cos(ha)*70,sy-hh*.78+Math.sin(ha*1.4)*18,10);
      ctx.fillStyle='#ff6b8a';ctx.fill();ctx.strokeStyle='#c22b4a';ctx.lineWidth=2;ctx.stroke();}
  }
  // orbiting charms for passive gear (wand/battery/mirror/map/whale/star)
  var charms=[[8,'wand'],[9,'battery'],[20,'mirror'],[21,'map'],[22,'drop'],[23,'star']]
    .filter(function(c){return itemCount(c[0])>0;});
  charms.forEach(function(c,i){
    var a=t*.9+i*(6.283/Math.max(1,charms.length));
    charmShape(c[1],sx+Math.cos(a)*104,sy-hh*.55+Math.sin(a)*40,t+i);
  });
}
function drawFxLayer(){
  var cam=S.cam;
  S.fx.forEach(function(f){
    var k=f.t/f.max,sx=f.x-cam.x,sy=f.y-cam.y;
    ctx.save();ctx.globalAlpha=Math.max(0,1-k);
    if(f.kind==='skillring'||f.kind==='notering'||f.kind==='splash'){
      var r=f.r*(.25+.75*k);
      ctx.strokeStyle=f.color;ctx.lineWidth=f.kind==='skillring'?13:8;
      ctx.beginPath();ctx.ellipse(sx,sy,r,r*.42,0,0,6.29);ctx.stroke();
      ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=4;
      ctx.beginPath();ctx.ellipse(sx,sy,r*.82,r*.35,0,0,6.29);ctx.stroke();
      if(f.kind==='notering')for(var i=0;i<6;i++){var a=i*1.047+k*2;
        noteShape(sx+Math.cos(a)*r,sy+Math.sin(a)*r*.42-16,15,'#ff6fb5');}
      if(f.kind==='splash')for(var j=0;j<8;j++){var a2=j*.785;
        ctx.fillStyle='#7fd4ff';ctx.beginPath();
        ctx.arc(sx+Math.cos(a2)*r*.8,sy+Math.sin(a2)*r*.34-14-k*36,7,0,6.29);ctx.fill();}
    }else if(f.kind==='glow'||f.kind==='shieldpop'||f.kind==='mirror'){
      var gr=f.r*(.6+.55*k);
      var g=ctx.createRadialGradient(sx,sy,4,sx,sy,gr);
      g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.45,f.color);g.addColorStop(1,'rgba(255,255,255,0)');
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(sx,sy,gr,0,6.29);ctx.fill();
      if(f.kind==='mirror'){ctx.strokeStyle='rgba(255,255,255,.95)';ctx.lineWidth=5;
        for(var m=0;m<4;m++){var ma=m*1.57+k*1.2;
          ctx.beginPath();ctx.moveTo(sx+Math.cos(ma)*gr*.35,sy+Math.sin(ma)*gr*.35);
          ctx.lineTo(sx+Math.cos(ma)*gr,sy+Math.sin(ma)*gr);ctx.stroke();}}
    }else if(f.kind==='stars'){
      for(var si=0;si<5;si++){var sa=S.time*4+si*1.257;
        starPath(sx+Math.cos(sa)*f.r*.62,sy+Math.sin(sa)*15-6,13,sa);
        ctx.fillStyle=f.color;ctx.fill();ctx.strokeStyle='#b97e00';ctx.lineWidth=2;ctx.stroke();}
    }else if(f.kind==='bolts'){
      ctx.strokeStyle=f.color;ctx.lineWidth=6;ctx.lineJoin='round';
      for(var bi=0;bi<4;bi++){var ba=bi*1.57+.6,bx=sx+Math.cos(ba)*f.r*.55,by=sy+Math.sin(ba)*f.r*.3;
        ctx.beginPath();ctx.moveTo(bx+12,by-34);ctx.lineTo(bx-8,by-2);ctx.lineTo(bx+2,by-2);
        ctx.lineTo(bx-12,by+34);ctx.stroke();}
    }else if(f.kind==='whale'){
      // water column: jets arc out from the hero and push foes (ring = range)
      ctx.strokeStyle='rgba(79,195,255,.8)';ctx.lineWidth=7;
      ctx.beginPath();ctx.ellipse(sx,sy,f.r*k,f.r*k*.42,0,0,6.29);ctx.stroke();
      for(var wi=0;wi<10;wi++){var wa=wi*.628,wr=f.r*(.25+.7*k);
        ctx.fillStyle='#4fc3ff';ctx.beginPath();
        ctx.ellipse(sx+Math.cos(wa)*wr,sy+Math.sin(wa)*wr*.42-46*(1-k),9,15,wa,0,6.29);ctx.fill();}
      ctx.fillStyle='rgba(160,225,255,.85)';
      ctx.beginPath();ctx.ellipse(sx,sy-70*(1-k*.5),26,58*(1-k*.4),0,0,6.29);ctx.fill();
    }
    ctx.restore();
  });
}
function drawShotFx(s){
  var cam=S.cam,sx=s.x-cam.x,sy=s.y-cam.y,r=s.r||13;
  if(s.hostile){ctx.fillStyle=s.color;ctx.strokeStyle='#222';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(sx,sy,r,0,6.29);ctx.fill();ctx.stroke();return;}
  // direction of travel (toward target) for the trail
  var dx=1,dy=0;
  if(s.tx){var ty=s.tx===S.boss?s.tx.y-s.tx.h*.55:s.tx.y-45;
    var ddx=s.tx.x-s.x,ddy=ty-s.y,dd=Math.hypot(ddx,ddy)||1;dx=ddx/dd;dy=ddy/dd;}
  // trail: element colour, longer/brighter with stacks
  var trailCol=s.fire?'rgba(255,123,28,':s.water?'rgba(41,167,255,':s.light?'rgba(255,210,63,':null;
  if(trailCol||atkStacks()>0){
    var steps=4+2*Math.max(s.fire||0,s.water||0,s.light||0,atkStacks()>2?2:0);
    for(var i=steps;i>=1;i--){
      ctx.fillStyle=(trailCol||'rgba(255,220,120,')+(.34*(1-i/(steps+1)))+')';
      ctx.beginPath();ctx.arc(sx-dx*i*r*.85,sy-dy*i*r*.85,r*(1-i/(steps+2.4)),0,6.29);ctx.fill();}
  }
  // light halo
  if(s.light){var g=ctx.createRadialGradient(sx,sy,2,sx,sy,r*2.3);
    g.addColorStop(0,'rgba(255,246,190,.95)');g.addColorStop(1,'rgba(255,210,63,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(sx,sy,r*2.3,0,6.29);ctx.fill();}
  // fire flame body (flickering teardrop behind the core)
  if(s.fire){var fl=1+.22*Math.sin(S.time*34+s.x*.05);
    ctx.fillStyle='rgba(255,90,20,.9)';ctx.beginPath();
    ctx.moveTo(sx+dx*r*.7,sy+dy*r*.7);
    ctx.quadraticCurveTo(sx-dy*r*.95,sy+dx*r*.95,sx-dx*r*2.1*fl,sy-dy*r*2.1*fl);
    ctx.quadraticCurveTo(sx+dy*r*.95,sy-dx*r*.95,sx+dx*r*.7,sy+dy*r*.7);ctx.fill();
    ctx.fillStyle='rgba(255,205,60,.95)';ctx.beginPath();
    ctx.arc(sx-dx*r*.5,sy-dy*r*.5,r*.62,0,6.29);ctx.fill();}
  // core: bigger + brighter with attack gear
  var core=s.fire?'#ff8c1a':s.water?'#29a7ff':s.light?'#ffd23f':s.color;
  if(atkStacks()>0){var g2=ctx.createRadialGradient(sx,sy,2,sx,sy,r*1.9);
    g2.addColorStop(0,'rgba(255,255,230,.9)');g2.addColorStop(1,'rgba(255,210,63,0)');
    ctx.fillStyle=g2;ctx.beginPath();ctx.arc(sx,sy,r*1.9,0,6.29);ctx.fill();}
  ctx.fillStyle=core;ctx.strokeStyle='#222';ctx.lineWidth=Math.max(3,r*.16);
  ctx.beginPath();ctx.arc(sx,sy,r,0,6.29);ctx.fill();ctx.stroke();
  ctx.fillStyle='rgba(255,255,255,.92)';
  ctx.beginPath();ctx.arc(sx-r*.34,sy-r*.36,r*.3,0,6.29);ctx.fill();
  // water ring + droplets around the core
  if(s.water){ctx.strokeStyle='rgba(140,220,255,.95)';ctx.lineWidth=4;
    ctx.beginPath();ctx.arc(sx,sy,r+6+2*Math.sin(S.time*18),0,6.29);ctx.stroke();
    ctx.fillStyle='#7fd4ff';
    for(var di=0;di<3;di++){var da=S.time*9+di*2.1;
      ctx.beginPath();ctx.arc(sx+Math.cos(da)*(r+13),sy+Math.sin(da)*(r+13),5,0,6.29);ctx.fill();}}
  // pirate hook: little hook riding the shot
  if(s.hook){ctx.strokeStyle='#8a8f98';ctx.lineWidth=5;ctx.lineCap='round';
    ctx.beginPath();ctx.arc(sx+dx*(r+8),sy+dy*(r+8),10,Math.atan2(dy,dx)+2.4,Math.atan2(dy,dx)+5.6);ctx.stroke();
    ctx.lineCap='butt';}
  // antenna second shot: electric ring
  if(s.antenna){ctx.strokeStyle='rgba(79,195,255,.9)';ctx.lineWidth=3.5;
    ctx.beginPath();ctx.arc(sx,sy,r+7,0,6.29);ctx.stroke();}
}

function draw(){
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.clearRect(0,0,W,H);
  var cam=S.cam,bg=IMG[SCENES[S.scene].img]||IMG['bg.webp'];
  if(bg.complete&&bg.naturalWidth){
    // One whole-map Animal Town image (paths/trees/houses as-is), camera crops a window. No tiling/repeat.
    var bw=bg.naturalWidth,bh=bg.naturalHeight;
    ctx.drawImage(bg,cam.x/WORLD_W*bw,cam.y/WORLD_H*bh,W/WORLD_W*bw,H/WORLD_H*bh,0,0,W,H);
  }else{ctx.fillStyle='#7ec850';ctx.fillRect(0,0,W,H);}
  var ents=[];
  S.coinsArr.forEach(function(c){ents.push({y:c.y,f:function(){var sx=c.x-cam.x,sy=c.y-cam.y;
    var cr=itemCount(21)?19:15,bob=itemCount(21)?Math.sin(S.time*6+c.x)*4:0;
    if(itemCount(21)){var cg=ctx.createRadialGradient(sx,sy+bob,2,sx,sy+bob,40);
      cg.addColorStop(0,'rgba(255,240,170,.95)');cg.addColorStop(1,'rgba(255,198,26,0)');
      ctx.fillStyle=cg;ctx.beginPath();ctx.arc(sx,sy+bob,40,0,6.29);ctx.fill();
      starPath(sx+16,sy-16+bob,9,S.time*3+c.x);ctx.fillStyle='#fff3b0';ctx.fill();}
    ctx.fillStyle='#ffc61a';ctx.strokeStyle='#b97e00';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(sx,sy+bob,cr,0,6.29);ctx.fill();ctx.stroke();
    ctx.fillStyle='#7a5200';ctx.font='900 '+(itemCount(21)?21:17)+'px sans-serif';ctx.textAlign='center';ctx.fillText('$',sx,sy+bob+7);}});});
  S.enemies.forEach(function(en){ents.push({y:en.y,f:function(){var sx=en.x-cam.x,sy=en.y-cam.y;
    shadow(sx,sy,en.h*.34);
    if(en.hitT>0)ctx.globalAlpha=.55;
    var eh=en.h*(en.fuse>=0?1+Math.sin(S.time*26)*.09:1);
    drawSheet(IMG['mobs.webp'],200,200,en.frame,en.type,sx,sy,eh,en.face);
    ctx.globalAlpha=1;
    if(en.stunT>0){for(var sti=0;sti<3;sti++){var sta=S.time*5+sti*2.1;
      starPath(sx+Math.cos(sta)*34,sy-en.h-8+Math.sin(sta)*8,12,sta);
      ctx.fillStyle='#ffd23f';ctx.fill();ctx.strokeStyle='#b97e00';ctx.lineWidth=2;ctx.stroke();}}
    if(en.slowT>0){ctx.strokeStyle='rgba(150,200,255,.8)';ctx.lineWidth=4;
      ctx.beginPath();ctx.ellipse(sx,sy,en.h*.4,en.h*.13,0,0,6.29);ctx.stroke();}
    if(en.fuse>=0){ctx.strokeStyle='#ff3b57';ctx.lineWidth=5;
      ctx.beginPath();ctx.arc(sx,sy-40,66+Math.sin(S.time*26)*7,0,6.29);ctx.stroke();}
    if(en.maxhp>=8){ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(sx-42,sy-en.h*.66-16,84,11);
      ctx.fillStyle='#ff3b57';ctx.fillRect(sx-40,sy-en.h*.66-14,80*Math.max(0,en.hp/en.maxhp),7);}
  }});});
  S.companions.forEach(function(c){ents.push({y:c.y,f:function(){var sx=c.x-cam.x,sy=c.y-cam.y;
    if(itemCount(13)){ctx.strokeStyle='rgba(255,210,63,'+(.6+.3*Math.sin(S.time*4+c.x))+')';ctx.lineWidth=5;
      ctx.beginPath();ctx.ellipse(sx,sy,c.h*.42,c.h*.15,0,0,6.29);ctx.stroke();
      starPath(sx,sy-c.h-14+Math.sin(S.time*4+c.x)*5,13,S.time*2);
      ctx.fillStyle='#ffd23f';ctx.fill();ctx.strokeStyle='#b97e00';ctx.lineWidth=2;ctx.stroke();}
    shadow(sx,sy,c.h*.32);drawSheet(heroImg(c.ci),96,120,c.frame,(c.ci%6)*6+1,sx,sy,c.h,c.face);}});});
  if(S.boss){var b=S.boss;ents.push({y:b.y,f:function(){var sx=b.x-cam.x,sy=b.y-cam.y;
    shadow(sx,sy,b.kind==='king'?60+b.stage*42:120);if(b.hitT>0)ctx.globalAlpha=.6;
    var dh=b.h;
    if(b.transformT>0){var tk=1-b.transformT/1.6;dh=b.h*(0.72+0.28*tk)+Math.sin(tk*18)*10;
      sx+=(Math.random()-.5)*10;}
    // charge afterimages (oldest first, fading)
    b.trail.forEach(function(g){ctx.globalAlpha=Math.max(0,g.t/.34)*.34;
      if(b.row<0)drawSheet(IMG['king-forms.webp'],300,300,g.frame%8,b.stage,g.x-cam.x,g.y-cam.y,dh,g.face);
      else drawSheet(IMG['bosses.webp'],320,320,g.frame%2,b.row,g.x-cam.x,g.y-cam.y,b.h,g.face);});
    ctx.globalAlpha=b.hitT>0?.6:1;
    if(b.chg==='wind'){ // telegraph lane + warning mark so kids can dodge
      var ex=sx+b.chgDx*b.chgDist,ey=sy+b.chgDy*b.chgDist*.82;
      ctx.strokeStyle='rgba(255,59,87,.22)';ctx.lineWidth=b.h*.34;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(sx,sy-b.h*.34);ctx.lineTo(ex,ey-b.h*.34);ctx.stroke();
      ctx.lineCap='butt';ctx.fillStyle='#ff3b57';ctx.font='900 54px sans-serif';
      ctx.textAlign='center';ctx.fillText('!',sx,sy-dh-16);}
    if(b.chg==='dash'){ // speed lines trailing behind
      ctx.strokeStyle='rgba(255,255,255,.75)';ctx.lineWidth=6;
      for(var li=0;li<5;li++){var lo=(li-2)*b.h*.17;
        var lx=sx-b.chgDx*b.h*.42-b.chgDy*lo,ly=sy-b.h*.42-b.chgDy*b.h*.34+b.chgDx*lo*.6;
        ctx.beginPath();ctx.moveTo(lx,ly);
        ctx.lineTo(lx-b.chgDx*(90+((li*37)%60)),ly-b.chgDy*60);ctx.stroke();}}
    if(b.row<0)drawSheet(IMG['king-forms.webp'],300,300,b.frame%8,b.stage,sx,sy,dh,b.face);
    else drawSheet(IMG['bosses.webp'],320,320,b.frame%2,b.row,sx,sy,b.h,b.face);
    ctx.globalAlpha=1;
    if(b.whirlT>0){ctx.strokeStyle='rgba(255,176,32,.9)';ctx.lineWidth=10;
      ctx.beginPath();ctx.ellipse(sx,sy-90,175,56,0,0,6.29);ctx.stroke();
      ctx.strokeStyle='rgba(255,255,255,.75)';ctx.lineWidth=5;
      ctx.beginPath();ctx.ellipse(sx,sy-90,140,44,S.time*9,0,4.2);ctx.stroke();}
    var bw=b.kind==='king'?360:300;var by=Math.max(96,sy-dh-38);sx=Math.max(bw/2+8,Math.min(W-bw/2-8,sx));
    ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(sx-bw/2,by,bw,20);
    ctx.fillStyle=b.kind==='king'&&b.stage===2?'#c77dff':'#ff3b57';
    ctx.fillRect(sx-bw/2+3,by+3,(bw-6)*Math.max(0,b.hp/b.maxhp),14);
    if(b.kind==='king'){ctx.fillStyle='#fff'; // third-segment ticks = form thresholds
      ctx.fillRect(sx-bw/6-2,by,4,20);ctx.fillRect(sx+bw/6-2,by,4,20);
      for(var pi=0;pi<3;pi++){ctx.beginPath();ctx.arc(sx-30+pi*30,by+34,8,0,6.29);
        ctx.fillStyle=pi<=b.stage?'#ffd23f':'rgba(255,255,255,.35)';ctx.fill();
        ctx.strokeStyle='#222';ctx.lineWidth=2;ctx.stroke();}}
    ctx.fillStyle='#fff';ctx.font='900 22px sans-serif';ctx.textAlign='center';ctx.fillText(b.name,sx,by-8);
    if(itemCount(12)){var wx=b.x-cam.x,wy=b.y-cam.y-dh*.55,wr=44+7*Math.sin(S.time*5);
      ctx.strokeStyle='#ff3b57';ctx.lineWidth=6;ctx.setLineDash([16,11]);
      ctx.lineDashOffset=-S.time*46;ctx.beginPath();ctx.arc(wx,wy,wr,0,6.29);ctx.stroke();ctx.setLineDash([]);
      ctx.lineWidth=5;ctx.beginPath();
      ctx.moveTo(wx-wr-16,wy);ctx.lineTo(wx-wr+12,wy);ctx.moveTo(wx+wr-12,wy);ctx.lineTo(wx+wr+16,wy);
      ctx.moveTo(wx,wy-wr-16);ctx.lineTo(wx,wy-wr+12);ctx.moveTo(wx,wy+wr-12);ctx.lineTo(wx,wy+wr+16);ctx.stroke();
      starPath(wx,wy,15,S.time*3);ctx.fillStyle='#ffd23f';ctx.fill();
      ctx.strokeStyle='#b97e00';ctx.lineWidth=2.5;ctx.stroke();}
  }});}
  ents.push({y:S.p.y,f:function(){var p=S.p,sx=p.x-cam.x,sy=p.y-cam.y;
    ctx.strokeStyle='#ff8c1a';ctx.lineWidth=6;ctx.beginPath();ctx.ellipse(sx,sy,46,13,0,0,6.29);ctx.stroke();
    shadow(sx,sy,42);
    if(p.inv>0&&Math.floor(S.time*14)%2===0)ctx.globalAlpha=.45;
    if(SEL.hero===5){ctx.strokeStyle=S.buffT>0?'rgba(255,210,63,.95)':'rgba(255,210,63,.5)';
      ctx.lineWidth=5;ctx.beginPath();ctx.ellipse(sx,sy-8,150,42,0,0,6.29);ctx.stroke();}
    drawEquipBehind(sx,sy,p);
    var rows={idle:0,run:1,attack:2,skill:3,hurt:4,victory:5};
    if((itemCount(1)||itemCount(10))&&Math.hypot(p.vx,p.vy)>90){
      for(var gi=2;gi>=1;gi--){ctx.globalAlpha=.16;
        drawSheet(heroImg(SEL.hero),96,120,p.frame,(SEL.hero%6)*6+rows[p.anim],
          sx-p.vx*.045*gi,sy-p.vy*.045*gi,HEROES[SEL.hero].h,p.face);}
      ctx.globalAlpha=1;}
    if(p.blendT>0){var ba=p.blendT/.09;ctx.globalAlpha*=(.25+.75*ba); // 90ms crossfade from previous pose
      drawSheet(heroImg(SEL.hero),96,120,p.prevFrame,(SEL.hero%6)*6+rows[p.prevAnim],sx,sy,HEROES[SEL.hero].h,p.face);
      ctx.globalAlpha/=(.25+.75*ba);ctx.globalAlpha*=(1-.75*ba);}
    drawSheet(heroImg(SEL.hero),96,120,p.frame,(SEL.hero%6)*6+rows[p.anim],sx,sy,HEROES[SEL.hero].h,p.face);
    ctx.globalAlpha=1;drawEquipFront(sx,sy,p);}});
  ents.sort(function(a,b2){return a.y-b2.y;}).forEach(function(e){e.f();});
  S.rings.forEach(function(rg){ctx.strokeStyle='rgba(199,125,255,.9)';ctx.lineWidth=14;
    ctx.beginPath();ctx.ellipse(rg.x-cam.x,rg.y-cam.y,rg.r,rg.r*.42,0,0,6.29);ctx.stroke();
    ctx.strokeStyle='rgba(255,255,255,.8)';ctx.lineWidth=5;
    ctx.beginPath();ctx.ellipse(rg.x-cam.x,rg.y-cam.y,rg.r,rg.r*.42,0,0,6.29);ctx.stroke();});
  drawFxLayer();
  S.shots.forEach(drawShotFx);
  S.parts.forEach(function(pt){ctx.globalAlpha=Math.max(0,pt.t*1.8);ctx.fillStyle=pt.color;
    ctx.fillRect(pt.x-cam.x-6,pt.y-cam.y-6,12,12);ctx.globalAlpha=1;});
}
function loop(t){
  var dt=Math.min(.05,(t-lastT)/1000);lastT=t;
  if(paused)dt=0; // frozen: enemies, timers and cooldowns all hold
  show('pauseBtn',!paused&&(S.mode==='battle'||S.mode==='quiz'||S.mode==='shop'));
  // Skill cooldown ticks in every mode so it can never stay locked after
  // quiz/shop; button brightness follows the cooldown state.
  if(S&&S.mode!=='battle'&&S.p.skillCd>0)S.p.skillCd=Math.max(0,S.p.skillCd-dt);
  if(S){var cd=S.p.skillCd;el('skillCd').textContent=cd>0?Math.ceil(cd):'';
    skillBtnEl.style.filter=cd>0?'grayscale(.75) brightness(.75)':'';}
  update(dt);draw();
  requestAnimationFrame(loop);
}
buildSelect();
// test hooks (headless verification)
window.__PS={state:function(){return{mode:S.mode,wave:S.wave,hearts:S.hearts,coins:S.coins,enemies:S.enemies.length,spawnLeft:S.spawnLeft,companions:S.companions.length,boss:S.boss?S.boss.hp:null,px:Math.round(S.p.x),py:Math.round(S.p.y)};},
 clearWave:function(){S.enemies=[];S.spawnLeft=0;},
 giveCoins:function(n){S.coins+=n;hud();return S.coins;},
 giveItem:function(i,n){for(var j=0;j<(n||1);j++){S.items[i]=itemCount(i)+1;SHOP[i].apply();}return itemCount(i);},
 summon:function(ci){var c=HEROES[ci];S.companions.push({ci:ci,x:S.p.x-190,y:S.p.y+78,target:null,face:1,frame:0,ft:0,cd:0,h:Math.round(c.h*.88)});return S.companions.length;},
 fxInfo:function(){return{fx:S.fx.length,shots:S.shots.length,shotR:shotRadius(),atkStacks:atkStacks(),
   items:JSON.parse(JSON.stringify(S.items)),shield:S.shield};},
 killBoss:function(){if(S.boss)damageBoss(9999);},
 bossCharge:function(){if(!S.boss||S.boss.chg)return false;var b=S.boss,dx=S.p.x-b.x,dy=S.p.y-b.y,d=Math.hypot(dx,dy)||1;bossStartCharge(b,dx,dy,d,Math.min(d+50,b.kind==='king'?610:550),b.kind==='king'?.64:.58);return true;},
 damageBoss:function(d){damageBoss(d);},
 bossInfo:function(){return S.boss?{kind:S.boss.kind,name:S.boss.name,stage:S.boss.stage||0,x:Math.round(S.boss.x),y:Math.round(S.boss.y),
   hp:Math.round(S.boss.hp),maxhp:S.boss.maxhp,h:S.boss.h,transformT:S.boss.transformT||0,chg:S.boss.chg,frame:S.boss.frame,trail:S.boss.trail.length,
   rings:S.rings.length,bgmMode:bgmMode}:null;},
 teleport:function(x,y){S.p.x=x;S.p.y=y;S.cam.x=Math.max(0,Math.min(WORLD_W-W,x-W/2));S.cam.y=Math.max(0,Math.min(WORLD_H-H,y-H/2));},
 quizAnswer:function(){return quiz.qs[quiz.i]?quiz.qs[quiz.i].answer:null;},
 quizAt:function(idx){S.mode='quiz';bgm('');show('cover',false);show('select',false);show('shop',false);
   show('result',false);show('hud',false);show('joy',false);show('skillBtn',false);show('quiz',true);
   if(quiz.advanceTimer)clearTimeout(quiz.advanceTimer);
   quiz={qs:[window.QUIZ[idx]],i:0,right:0,answered:false,advanceTimer:null,advToken:quiz.advToken+1,pool:compPool()};
   renderCards();askQ();return window.QUIZ[idx];},
 quizInfo:function(){return{i:quiz.i,answered:quiz.answered,picking:!!quiz.picking,right:quiz.right,readLog:readLog.slice(),bgmMode:bgmMode,kb:kb.quiz};},
 kb:function(){return{quiz:kb.quiz,shop:kb.shop,zone:kb.zone,result:kb.result,pause:kb.pause,hero:SEL.hero,q:SEL.q,g:SEL.g};},
 pauseInfo:function(){return{paused:paused,from:pauseFrom,mode:S.mode,
   btnVisible:!el('pauseBtn').classList.contains('hidden'),
   menuVisible:!el('pauseMenu').classList.contains('hidden'),
   bgmMode:bgmMode,bgmPlaying:!!(bgmAudio&&!bgmAudio.paused),
   skillCd:S.p.skillCd,time:S.time,waveTime:S.waveTime,
   enemy0:S.enemies.length?{x:Math.round(S.enemies[0].x),y:Math.round(S.enemies[0].y)}:null};},
 enemyTypes:function(){return S.enemies.map(function(e){return e.type;});},
 spawnType:function(t){spawnEnemy(t,false);},
 heal:function(){S.hearts=S.maxHearts;S.p.inv=2;hud();},
 sizes:function(){return{player:HEROES[SEL.hero].h,comp:S.companions.map(function(c){return{x:Math.round(c.x),y:Math.round(c.y),h:c.h,target:!!c.target};}),enemies:S.enemies.map(function(e){return e.h;})};},
 skill:function(){return{cd:S.p.skillCd,cdMax:S.skillCdMax||10,mode:S.mode,anim:S.p.anim,frame:S.p.frame,px:Math.round(S.p.x)};},move:function(){return{x:S.p.x,y:S.p.y,vx:S.p.vx,vy:S.p.vy,face:S.p.face,anim:S.p.anim,animT:S.p.animT,camX:S.cam.x,camY:S.cam.y};},useSkill:function(){S.p.skillCd=0;useSkill();},
 waveInfo:function(){return{wave:S.wave,total:S.totalWaves,scene:S.scene,
   plan:wavePlan().map(function(w){return{scene:w.scene,boss:w.boss||null,quota:w.quota,types:w.types.slice(),elites:(w.elites||[]).slice()};}),
   bossName:S.boss?S.boss.name:null,items:Object.keys(S.items).length};},
 gotoWave:function(n){S.mode='battle';show('cover',false);show('select',false);show('quiz',false);
   show('shop',false);show('result',false);show('hud',true);show('joy',true);show('skillBtn',true);
   startWave(Math.max(1,Math.min(S.totalWaves,n)),[]);},
 shop:function(){return SHOP.map(function(it){return it.name;});},
 hero:function(){return{hero:SEL.hero,name:HEROES[SEL.hero].name,q:SEL.q,g:SEL.g,hearts:S.hearts,maxHearts:S.maxHearts,speed:S.speed,atk:S.atk,bossName:S.boss?S.boss.name:null,pool:compPool()};},
 select:function(i,q,g){SEL.hero=(i>=0&&i<PLAYABLE)?i:0;if(q!=null)SEL.q=q;if(g!=null)SEL.g=g;renderSelect();},
 start:function(){startGame();},openSelect:function(){openSelect();},
 audio:function(){return{bgmMode:bgmMode,bgmPlaying:!!(bgmAudio&&!bgmAudio.paused),bgmSrc:bgmAudio?bgmAudio.src.split('/').pop().slice(0,40):null,voicePlaying:!!voiceAudio,voiceQueue:voiceQueue.length,muted:muted,ttsWarmed:ttsWarmed,ttsSpoken:ttsSpoken};}};
})();
