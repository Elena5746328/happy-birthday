const loginForm = document.getElementById('login-form');
const secretCode = document.getElementById('secret-code');
const loginMessage = document.getElementById('login-message');
const loginButton = document.getElementById('login-button');
const lockIcon = document.getElementById('lock-icon');
const STORAGE_KEY = 'birthday-progress';
function saveProgress(data) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({...loadProgress(), ...data})); }
    catch(error) { console.warn('Не удалось сохранить прогресс', error); }
}
function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); }
    catch(error) { return null; }
}
let candySoundReady = false;
let candyMuted = localStorage.getItem('birthday-muted') === 'true';
// iOS may ignore HTMLMediaElement.volume entirely. Use attenuated files and
// explicitly pause the previous scene instead of waiting for volume to reach 0.
const directAudioSwitch = (() => {
    if (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return true;
    try { const probe = new Audio(); probe.volume=.5; return Math.abs(probe.volume-.5)>.01; }
    catch(error){return true;}
})();
const audioDirectory = directAudioSwitch ? 'assets/audio/ios/' : 'assets/audio/';
// One shared soundtrack controller. Each scene has its own track.
const soundtrack = {
    quest: {audio:new Audio(audioDirectory+'quest-music-v46.mp3'), volume:.22},
    candy: {audio:new Audio(audioDirectory+'candy-music.mp3'), volume:.24},
    letter:{audio:new Audio(audioDirectory+'letter-music.mp3'), volume:.22}
};
Object.values(soundtrack).forEach(({audio})=>{audio.loop=true;audio.preload='auto';if(!directAudioSwitch)audio.volume=0;});
let musicTimer, musicTarget=null;
let musicStarted=false;
// The soundtrack belongs to the saved quest, not to an independent storage key.
// A new document without unlocked progress always starts from the beginning.
const freshTracks=new Set(Object.keys(soundtrack));
const MUSIC_SESSION_KEY='birthday-music-session-v1';
const MUSIC_PROGRESS_KEY='birthday-music-progress-v1';
function clearLegacyMusic(){
    try{sessionStorage.removeItem(MUSIC_SESSION_KEY);}catch(error){}
    try{localStorage.removeItem(MUSIC_PROGRESS_KEY);}catch(error){}
}
function saveMusicSession(){
    if(!musicStarted)return;
    const progress=loadProgress();
    // In particular, do not recreate data after Chrome has cleared site storage.
    if(!progress?.unlocked)return;
    const positions={};
    for(const [key,{audio}] of Object.entries(soundtrack)){
        positions[key]=Number.isFinite(audio.currentTime)?Math.max(0,audio.currentTime):0;
    }
    try{
        localStorage.setItem(STORAGE_KEY,JSON.stringify({...progress,music:{started:true,positions}}));
    }catch(error){}
}
function restoreMusicSession(){
    clearLegacyMusic();
    const progress=loadProgress();
    const data=progress?.unlocked && progress.music;
    if(!data?.started)return;
    for(const [key,{audio}] of Object.entries(soundtrack)){
        const position=data.positions?.[key];
        if(!Number.isFinite(position)||position<0)continue;
        try{audio.currentTime=position;freshTracks.delete(key);}catch(error){}
    }
    // Try immediately. If a browser blocks autoplay, retry on the first touch.
    musicStarted=true;
}
function wantedMusic(){
    if(candyMuted || document.hidden || document.getElementById('aloy-blackout'))return null;
    const id=document.querySelector('.screen.active')?.id;
    if(['login-screen','home-screen','quest-screen','quest-next'].includes(id))return 'quest';
    if(id==='candy-screen')return 'candy';
    if(id==='letter-screen')return 'letter';
    return null;
}
function stopSoundtrack(){
    clearInterval(musicTimer);musicTimer=null;musicTarget=null;
    Object.values(soundtrack).forEach(({audio})=>{audio.pause();if(!directAudioSwitch)audio.volume=0;});
}
function syncQuestMusic(){
    const desired=wantedMusic();
    const buttons=document.querySelectorAll('#quest-sound,#candy-sound,.stage-sound');
    buttons.forEach(button=>{button.textContent=candyMuted?'♫ ×':'♫';button.setAttribute('aria-pressed',String(!candyMuted));});
    if(candyMuted||document.hidden){stopSoundtrack();return;}
    if(!musicStarted)return;
    if(directAudioSwitch){
        clearInterval(musicTimer);musicTimer=null;musicTarget=desired;
        // Pause inactive tracks regardless of their reported volume.
        for(const [key,{audio}] of Object.entries(soundtrack)){
            if(key!==desired)audio.pause();
        }
        if(!desired)return;
        const target=soundtrack[desired].audio;
        if(target.paused){
            if(freshTracks.has(desired)){
                try{target.currentTime=0;}catch(error){}
                freshTracks.delete(desired);
            }
            target.play().then(()=>{
                if(musicTarget!==desired||wantedMusic()!==desired)target.pause();
            }).catch(()=>{});
        }
        return;
    }
    if(desired===musicTarget && (!desired||!soundtrack[desired].audio.paused) && musicTimer)return;
    if(desired===musicTarget && desired && !soundtrack[desired].audio.paused && soundtrack[desired].audio.volume>=soundtrack[desired].volume-.005)return;
    musicTarget=desired;
    clearInterval(musicTimer);musicTimer=null;
    if(desired){
        const target=soundtrack[desired].audio;
        if(target.paused){
            target.volume=0;
            if(freshTracks.has(desired)){
                try{target.currentTime=0;}catch(error){}
            }
            // Never rewind a track again just because it was paused or play() was interrupted.
            freshTracks.delete(desired);
            target.play().catch(()=>{
                if(musicTarget===desired && target.paused){
                    clearInterval(musicTimer);musicTimer=null;target.volume=0;
                }
            });
        }
    }
    // Fade outgoing tracks to zero before increasing the new one.
    const tick=()=>{
        let outgoing=false;
        for(const [key,{audio}] of Object.entries(soundtrack)){
            if(key===musicTarget)continue;
            audio.volume=Math.max(0,audio.volume-.025);
            if(audio.volume<=.001){audio.volume=0;audio.pause();}
            else outgoing=true;
        }
        const current=musicTarget&&soundtrack[musicTarget];
        if(current&&!outgoing){
            const goal=(musicTarget==='candy'&&candySoundReady&&effectActive)? .08:current.volume;
            current.audio.volume=Math.max(0,Math.min(goal,current.audio.volume+.015));
            if(current.audio.volume>=goal-.001){clearInterval(musicTimer);musicTimer=null;}
        }else if(!current&&!outgoing){clearInterval(musicTimer);musicTimer=null;}
    };
    musicTimer=setInterval(tick,40);tick();
}
function musicGesture(event){
    if(event.target.closest?.('#quest-sound,#candy-sound,.stage-sound'))return;
    musicStarted=true;syncQuestMusic();
}
document.addEventListener('pointerdown',musicGesture);
document.addEventListener('pointerup',musicGesture);
document.addEventListener('touchend',musicGesture);
document.addEventListener('keydown',musicGesture);
document.addEventListener('click',musicGesture);
document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
        stopSoundtrack();
        saveMusicSession();
    }else{
        syncQuestMusic();
    }
});
window.addEventListener('pagehide',()=>{
    stopSoundtrack();
    saveMusicSession();
});
window.addEventListener('pageshow',()=>{
    if(musicStarted&&!document.hidden)syncQuestMusic();
});
window.addEventListener('focus',()=>{
    if(musicStarted&&!document.hidden)syncQuestMusic();
});
// Update periodically in case Android discards the tab without a final lifecycle event.
let lastMusicCheckpoint=0;
Object.values(soundtrack).forEach(({audio})=>audio.addEventListener('timeupdate',()=>{
    if(!musicStarted || document.hidden)return;
    const now=Date.now();
    if(now-lastMusicCheckpoint>=1000){lastMusicCheckpoint=now;saveMusicSession();}
}));
let finaleTimer;
let finaleFrame;
function showScreen(screenId) {
    if(screenId !== 'video-screen') document.getElementById('aloy-video').pause();
    clearTimeout(finaleTimer);
    cancelAnimationFrame(finaleFrame);
    document.querySelectorAll('.screen').forEach(screen => screen.classList.remove('active'));
    document.getElementById(screenId).classList.add('active');
    document.getElementById('reset-progress').hidden = screenId === 'login-screen';
    window.scrollTo(0,0);
    if(candySoundReady) syncCandySound();
    syncQuestMusic();
    if(screenId === 'quest-next') {
        const twist = document.getElementById('finale-twist');
        twist.hidden = true;
        const number = document.getElementById('finale-number');
        const arcs = document.querySelector('.finale-arcs');
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const start = performance.now();
        function animateMeter(now) {
            const progress = reduced ? 1 : Math.min(1, (now-start)/1100);
            number.textContent = Math.round(progress*100)+'%';
            arcs.style.clipPath = `polygon(50% 50%, ${Array.from({length: Math.max(2, Math.ceil(progress*80)+1)}, (_,i) => { const angle = -Math.PI/2 + 2*Math.PI*progress*i/Math.max(1,Math.ceil(progress*80)); return `${50+75*Math.cos(angle)}% ${50+75*Math.sin(angle)}%`; }).join(',')})`;
            if(progress < 1) finaleFrame = requestAnimationFrame(animateMeter);
            else arcs.style.clipPath = 'none';
        }
        animateMeter(start);
        finaleTimer = setTimeout(() => { twist.hidden = false; }, 3700);
    }
}
// Decode the quest background while the visitor is still on the code screen.
const questBackdrop = new Image();
const questBackdropReady = new Promise(resolve=>{
    questBackdrop.onload=()=>{
        if(typeof questBackdrop.decode==='function')questBackdrop.decode().then(()=>resolve(true),()=>resolve(true));
        else resolve(true);
    };
    questBackdrop.onerror=()=>resolve(false);
    questBackdrop.src='assets/backgrounds/quest.jpg';
});
const waitFor = ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function enterQuestFromLogin(){
    const login=document.getElementById('login-screen');
    const quest=document.getElementById('quest-screen');
    // Allow a slow connection to finish decoding before the fade begins.
    const ready=await Promise.race([questBackdropReady,waitFor(1500).then(()=>false)]);
    login.classList.add('glitch-out');
    await waitFor(650);
    quest.classList.add('quest-entry');
    if(!ready)quest.classList.add('quest-backdrop-pending');
    showScreen('quest-screen');
    if(!ready){
        // Never let a late image appear at full opacity.
        questBackdropReady.then(loaded=>{
            if(loaded)requestAnimationFrame(()=>requestAnimationFrame(()=>quest.classList.remove('quest-backdrop-pending')));
        });
    }
    setTimeout(()=>quest.classList.remove('quest-entry'),950);
}
loginForm.addEventListener('submit', function(event) {
    event.preventDefault();
    if(secretCode.value.trim() !== SITE_DATA.login.code) {
        loginMessage.textContent = SITE_DATA.login.wrongCode;
        loginMessage.classList.remove('success');
        secretCode.classList.add('invalid');
        return;
    }
    secretCode.classList.remove('invalid');
    loginMessage.textContent = SITE_DATA.login.success;
    loginMessage.classList.add('success');
    loginButton.disabled = true;
    secretCode.disabled = true;
    document.getElementById("toggle-code").disabled = true;
    lockIcon.classList.add('unlocked');
    musicStarted=true;syncQuestMusic();
    saveProgress({unlocked:true,screen:'quest-screen',questionIndex:0});
    setTimeout(enterQuestFromLogin,700);
});
secretCode.addEventListener('input', function() {
    secretCode.classList.remove('invalid');
    loginMessage.textContent = '';
});
const savedProgress = loadProgress();


const toggleCode = document.getElementById('toggle-code');
toggleCode.addEventListener('click', () => {
    const visible = secretCode.type === 'password';
    secretCode.type = visible ? 'text' : 'password';
    toggleCode.setAttribute('aria-pressed', String(visible));
    toggleCode.setAttribute('aria-label', visible ? 'Скрыть код' : 'Показать код');
});
document.getElementById('reset-progress').addEventListener('click', () => {
    try { localStorage.removeItem(STORAGE_KEY); } catch(error) { console.warn(error); }
    musicStarted=false;stopSoundtrack();
    clearLegacyMusic();
    location.reload();
});


const questAnswer = document.getElementById('quest-answer');
const questMessage = document.getElementById('quest-message');
const questSubmit = document.getElementById('quest-submit');
function normalizeAnswer(value) {
    return value.toLocaleLowerCase('ru').trim().replace(/[\s\-‐‑‒–—−]+/g, '');
}
const optionsBox = document.getElementById('quest-options');
let questionIndex = 0;
let selected = '';
function renderQuest(index) {
    questionIndex = index;
    selected = '';
    const second = index === 1 || index === 2 || index === 4;
    const data = index === 4 ? SITE_DATA.quest5 : index === 2 ? SITE_DATA.quest3 : SITE_DATA.quest2;
    optionsBox.classList.toggle("long-options", index === 2);
    document.querySelector('.quest-meta span:last-child').textContent = 'PERSONAL QUEST · 0' + (index + 1);
    document.querySelector('.quest-progress span:first-child').textContent = 'ИСПЫТАНИЕ  0' + (index + 1) + ' / 05';
    document.getElementById('quest-percent').textContent = index * 20 + '%';
    document.getElementById('quest-fill').style.width = index * 20 + '%';
    document.querySelector('.quest-title').textContent = index === 4 ? 'Финальная ловушка' : index === 3 ? 'Рождественское гадание' : index === 2 ? 'Проверка наблюдательности' : second ? 'Архив воспоминаний' : 'Проверка личности';
    document.querySelector('.quest-question').textContent = index === 4 ? 'Кого я называю любовью всей своей жизни? ;)' : index === 3 ? 'Какое мужское имя мне выпало в рождественском гадании?)' : index === 2 ? 'Продолжи фразу «Горячий настолько, что...»' : second ? 'Каким прозвищем я называла тебя чаще всего?' : 'Какое прозвище ты дал мне в самом начале нашего знакомства?';
    questAnswer.placeholder = index === 3 ? 'Введи имя...' : 'Введи прозвище из двух слов...';
    questAnswer.setAttribute('aria-label', 'Ответ на испытание ' + (index + 1));
    questAnswer.hidden = second;
    questAnswer.required = !second;
    questAnswer.disabled = second;
    questAnswer.value = '';
    questAnswer.classList.remove('invalid');
    questSubmit.disabled = false;
    questMessage.textContent = '';
    questMessage.classList.remove('success');
    optionsBox.hidden = !second;
    optionsBox.replaceChildren();
    if(second) data.options.forEach(option => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quest-option';
        button.textContent = option;
        button.setAttribute('aria-pressed','false');
        button.addEventListener('click', () => {
            selected = option;
            optionsBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
            questMessage.textContent = '';
        });
        optionsBox.append(button);
    });
    showScreen('quest-screen');
}
document.getElementById('quest-form').addEventListener('submit', event => {
    event.preventDefault();
    if (questSubmit.disabled) return;
    const second = questionIndex === 1 || questionIndex === 2 || questionIndex === 4;
    const textData = questionIndex === 3 ? SITE_DATA.quest4 : SITE_DATA.quest1;
    const data = questionIndex === 4 ? SITE_DATA.quest5 : questionIndex === 2 ? SITE_DATA.quest3 : SITE_DATA.quest2;
    if(second && !selected) { questMessage.textContent = 'Выбери вариант ответа.'; return; }
    const correct = second ? selected === data.answer : (textData.answers || [textData.answer]).some(answer => normalizeAnswer(questAnswer.value) === normalizeAnswer(answer));
    questMessage.textContent = second ? data.comments[selected] : correct ? textData.success : textData.wrong;
    questMessage.classList.toggle('success', correct);
    questAnswer.classList.toggle('invalid', !second && !correct);
    if (!correct) return;
    questAnswer.disabled = true;
    questSubmit.disabled = true;
    optionsBox.querySelectorAll('button').forEach(b => b.disabled = true);
    const next = questionIndex + 1;
    document.getElementById('quest-percent').textContent = next * 20 + '%';
    document.getElementById('quest-fill').style.width = next * 20 + '%';
    saveProgress({unlocked:true,screen:next < 5 ? 'quest-screen' : 'quest-next',questionIndex:next});
    setTimeout(() => next < 5 ? renderQuest(next) : showScreen('quest-next'), 1800);
});
questAnswer.addEventListener('input', () => {
    questMessage.textContent = '';
    questAnswer.classList.remove('invalid');
});
if(savedProgress && savedProgress.unlocked) {
    if(savedProgress.completed && !savedProgress.replaying) showScreen('home-screen');
    else if(savedProgress.questionIndex >= 5) showScreen(['video-screen','candy-screen','letter-screen'].includes(savedProgress.screen) ? savedProgress.screen : 'quest-next');
    else renderQuest([0,1,2,3,4].includes(savedProgress.questionIndex) ? savedProgress.questionIndex : 0);
}

const aloyVideo = document.getElementById('aloy-video');
const aloyHint = document.getElementById('aloy-hint');
aloyVideo.addEventListener('play',()=>{aloyHint.textContent='';});
aloyVideo.addEventListener('ended',()=>{aloyHint.textContent='Поздравление просмотрено :)';});
aloyVideo.addEventListener('error',()=>{aloyHint.textContent='Видео не загрузилось. Попробуй обновить страницу.';});
document.addEventListener('visibilitychange',()=>{if(document.hidden)aloyVideo.pause();});
window.addEventListener('pagehide',()=>aloyVideo.pause());
document.getElementById('finale-twist').addEventListener('click', async () => {
    if(document.getElementById('aloy-blackout')) return;
    const curtain = document.createElement('div');
    curtain.id = 'aloy-blackout';
    curtain.setAttribute('aria-hidden', 'true');
    Object.assign(curtain.style, {position:'fixed', inset:'0', background:'#000', zIndex:'2147483647', opacity:'0', pointerEvents:'auto'});
    document.body.appendChild(curtain);
    syncQuestMusic();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const animate = (element, frames, duration) => element.animate(frames,{duration:reduced?0:duration,fill:'forwards',easing:'ease-in-out'});
    const card=document.querySelector('#video-screen .aloy-card');
    const background=document.querySelector('.horizon-background');
    const scene=document.getElementById('video-screen');
    const animations=[];
    try {
        animations.push(animate(curtain,[{opacity:0},{opacity:1}],450));
        await animations.at(-1).finished;
        await wait(reduced?0:500);
        saveProgress({unlocked:true,screen:'video-screen',questionIndex:5});
        card.style.visibility='hidden';card.style.opacity='0';card.inert=true;
        background.style.filter='blur(42px)';background.style.transform='scale(1.16)';
        aloyVideo.pause();aloyVideo.currentTime=0;
        aloyHint.textContent='Нажми ▶, чтобы посмотреть поздравление';
        showScreen('video-screen');
        animations.push(animate(curtain,[{opacity:1},{opacity:0}],900));
        await animations.at(-1).finished;
        await wait(reduced?0:600);
        animations.push(animate(background,[{filter:'blur(42px)',transform:'scale(1.16)'},{filter:'blur(0px)',transform:'scale(1)'}],1800));
        await animations.at(-1).finished;
        if(!scene.classList.contains('active'))return;
        card.style.visibility='visible';
        animations.push(animate(card,[{opacity:0},{opacity:1}],1500));
        await animations.at(-1).finished;
    } finally {
        card.style.visibility='';card.style.opacity='';card.inert=false;
        background.style.filter='';background.style.transform='';
        animations.forEach(animation=>animation.cancel());
        curtain.remove();syncQuestMusic();
    }
});
document.getElementById('back-finale').addEventListener('click', () => {
    if(loadProgress()?.completed){goHome();return;}
    saveProgress({unlocked:true,screen:'quest-next',questionIndex:5});
    showScreen('quest-next');
});

document.getElementById('video-continue').addEventListener('click', () => {
    if(loadProgress()?.completed){goHome();return;}
    persistCandy();
    showScreen('candy-screen');
});

// Candy machine. Independent counters and selection persist across reloads.
const candyState = loadProgress()?.candy || {counts:[0,0,0],selected:null,comment:''};
let candyAudio;
function candyTone(notes) {
 if(candyMuted) return;
 try { candyAudio ||= new (window.AudioContext || window.webkitAudioContext)(); candyAudio.resume();
 notes.forEach((f,i)=>{const o=candyAudio.createOscillator(),g=candyAudio.createGain(),t=candyAudio.currentTime+i*.09;o.frequency.value=f;g.gain.setValueAtTime(.045,t);g.gain.exponentialRampToValueAtTime(.001,t+.13);o.connect(g);g.connect(candyAudio.destination);o.start(t);o.stop(t+.14);}); } catch(e) {}
}
// Candy machine soundtrack and comment-specific effects.
const candyEffect = new Audio();
if(!directAudioSwitch)candyEffect.volume = .65;
let effectToken = 0, effectActive = false;
function candyVisible() {
 return document.getElementById('candy-screen').classList.contains('active') && !document.hidden && !candyMuted;
}
function stopCandyEffect(){
 effectToken++;effectActive=false;candyEffect.pause();candyEffect.removeAttribute('src');candyEffect.load();
}
function syncCandySound(){if(!candyVisible())stopCandyEffect();}
function playCandyEffect(file){
 if(!candyVisible())return;
 stopCandyEffect();
 const token=effectToken;
 effectActive=true;
 if(!directAudioSwitch)soundtrack.candy.audio.volume=Math.min(soundtrack.candy.audio.volume,.08);
 candyEffect.src=audioDirectory+file+'.mp3';
 const finish=()=>{if(token!==effectToken)return;effectActive=false;syncQuestMusic();};
 candyEffect.onended=finish;candyEffect.onerror=finish;
 candyEffect.play().catch(finish);
}
function candyEffectFor(i, commentIndex){
 const effects=[
  {6:'tractor',10:'tractor'},
  {0:'squirrel',1:'squirrel',7:'doorbell',8:'wifi',13:'squirrel'},
  {7:'truck-start',8:'truck-horn',10:'truck-horn'}
 ];
 return effects[i]?.[commentIndex];
}
document.addEventListener('visibilitychange',syncCandySound);
window.addEventListener('pagehide',stopCandyEffect);
candySoundReady=true;
syncCandySound();
function persistCandy(screen='candy-screen'){saveProgress({...loadProgress(),unlocked:true,questionIndex:5,screen,candy:candyState});}
const candyOptions=document.getElementById('candy-options'), candySlots=document.getElementById('candy-slots'), candyEat=document.getElementById('candy-eat');
const candyOutline='<svg viewBox="0 0 64 40" fill="none" stroke="currentColor" stroke-width="1.5"><g transform="rotate(-25 32 20)"><ellipse cx="32" cy="20" rx="14" ry="9"/><path d="M18 17L7 11Q3 15 8 20Q3 25 7 29L18 23M46 17L57 11Q61 15 56 20Q61 25 57 29L46 23"/></g></svg>';
function renderCandy(){
 const total=candyState.counts.filter(n=>n>0).length;
 candyOptions.replaceChildren(); candySlots.replaceChildren();
 CANDIES.forEach((c,i)=>{
 const b=document.createElement('button');b.type='button';b.className='candy-choice';b.setAttribute('aria-pressed',String(candyState.selected===i));b.innerHTML=`<span class="candy-tile"><img src="assets/images/${c.image}.png" alt=""></span><span class="candy-name">${c.name}</span>`;
 b.onclick=()=>{candyState.selected=i;receiveCandy();};candyOptions.append(b);
 const slot=document.createElement('div');slot.className='candy-slot';slot.innerHTML=candyState.counts[i]?`<img src="assets/images/${c.image}.png" alt="${c.name}">`:candyOutline;candySlots.append(slot);
 });
 document.getElementById('candy-total').textContent=`${total} / 3`;
 document.getElementById('candy-comment').textContent=candyState.comment||'Выбери свою сладость';
 candyEat.textContent=loadProgress()?.completed?'На главную':total===3?'Открой меня ✉':'Съешь меня ;Р';candyEat.disabled=total!==3&&candyState.selected===null;
 document.getElementById('candy-sound').textContent=candyMuted?'♫ ×':'♫';
 document.getElementById('candy-sound').setAttribute('aria-pressed',String(!candyMuted));
}
function receiveCandy(){
 const i=candyState.selected;if(i===null)return;
 const c=CANDIES[i],n=candyState.counts[i]++;
 const commentIndex=n<c.comments.length?n:Math.floor(Math.random()*c.comments.length);
 candyState.comment=c.comments[commentIndex];
 const complete=n===0&&candyState.counts.every(n=>n>0);
 persistCandy();renderCandy();
 const effect=candyEffectFor(i,commentIndex);
 if(effect)playCandyEffect(effect);
 else {stopCandyEffect();syncQuestMusic();candyTone(i===1?[523,659,587,784]:i===0?[392,523,659]:[330,440,660]);}
 if(complete)candyTone([523,659,784,1047]);
}
candyEat.onclick=()=>{if(loadProgress()?.completed){goHome();return;}if(candyState.counts.every(n=>n>0)){persistCandy('letter-screen');showScreen('letter-screen');}else receiveCandy();};
document.getElementById('letter-back').onclick=()=>{if(letterStage.classList.contains('opened')||loadProgress()?.completed){closeLetter();goHome();}else{closeLetter();persistCandy();showScreen('candy-screen');}};

renderCandy();

// Confidential letter: the ciphertext is public; the 256-bit key lives only in the URL fragment.
const letterStage=document.querySelector('.letter-stage');
const letterPaper=document.querySelector('.letter-paper');
const letterSeal=document.getElementById('letter-seal');
const letterText=document.getElementById('letter-text');
const letterHint=document.querySelector('.letter-hint');
const originalLetterHint=letterHint.textContent;
let letterRequest=0;
function decodeLetterValue(value){
    if(typeof value!=='string'||!/^[A-Za-z0-9_-]+$/.test(value)||value.length%4===1)throw Error('Не удалось прочитать зашифрованное письмо.');
    const b64=value.replace(/-/g,'+').replace(/_/g,'/');
    return Uint8Array.from(atob(b64+'='.repeat((4-b64.length%4)%4)),ch=>ch.charCodeAt(0));
}
async function unlockPrivateLetter(){
    const match=location.hash.match(/^#letter=([A-Za-z0-9_-]{43})$/);
    if(!match)throw Error('Открой полную ссылку на подарок, которую тебе прислали.');
    if(!window.isSecureContext||!globalThis.crypto?.subtle)throw Error('Для открытия письма нужна защищённая ссылка HTTPS.');
    if(typeof LETTER_ENCRYPTED==='undefined'||LETTER_ENCRYPTED.version!==1)throw Error('Письмо пока недоступно.');
    try{
        const rawKey=decodeLetterValue(match[1]);
        const iv=decodeLetterValue(LETTER_ENCRYPTED.iv);
        const ciphertext=decodeLetterValue(LETTER_ENCRYPTED.ciphertext);
        if(rawKey.length!==32||iv.length!==12||ciphertext.length<16)throw Error();
        const key=await crypto.subtle.importKey('raw',rawKey,'AES-GCM',false,['decrypt']);
        const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv,tagLength:128},key,ciphertext);
        return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    }catch(error){throw Error('Не удалось открыть письмо. Проверь, что ссылка на подарок скопирована целиком.');}
}
function closeLetter(){
    letterRequest++;
    document.getElementById('letter-back').textContent=loadProgress()?.completed?'На главную':'Вернуться к автомату';
    document.getElementById('letter-status').textContent='PRIVATE MESSAGE';
    letterStage.classList.remove('opened');
    letterPaper.hidden=true;letterSeal.disabled=false;letterPaper.scrollTop=0;
    letterText.textContent='';letterHint.textContent=originalLetterHint;
}
letterSeal.onclick=async()=>{
    if(letterSeal.disabled)return;
    const request=++letterRequest;
    letterSeal.disabled=true;
    try{
        const text=await unlockPrivateLetter();
        if(request!==letterRequest||!document.getElementById('letter-screen').classList.contains('active'))return;
        letterText.textContent=text;
        document.getElementById('letter-back').textContent='На главную';
        document.getElementById('letter-status').textContent='ACCESS GRANTED';
        letterPaper.hidden=false;letterStage.classList.add('opened');
        candyTone([440,554,659]);letterPaper.focus({preventScroll:true});
    }catch(error){
        if(request!==letterRequest)return;
        letterText.textContent='';letterHint.textContent=error.message;
        letterSeal.disabled=false;
    }
};
window.addEventListener('hashchange',()=>closeLetter());

function goHome(){saveProgress({unlocked:true,completed:true,replaying:false,questionIndex:5,screen:'home-screen',candy:candyState});renderCandy();showScreen('home-screen');}
document.getElementById('home-video').onclick=()=>{aloyVideo.currentTime=0;aloyHint.textContent='Нажми ▶, чтобы посмотреть поздравление';document.getElementById('video-continue').textContent='На главную';showScreen('video-screen');};
document.getElementById('home-candy').onclick=()=>{renderCandy();showScreen('candy-screen');};
document.getElementById('home-letter').onclick=()=>{closeLetter();showScreen('letter-screen');};
document.getElementById('home-quest').onclick=()=>{saveProgress({unlocked:true,replaying:true,questionIndex:0,screen:'quest-screen'});renderQuest(0);};

document.querySelectorAll('#quest-sound,#candy-sound,.stage-sound').forEach(button=>{
    button.onclick=()=>{
        candyMuted=!candyMuted;
        localStorage.setItem('birthday-muted',String(candyMuted));
        musicStarted=true;syncCandySound();syncQuestMusic();
    };
});
restoreMusicSession();
syncQuestMusic();
