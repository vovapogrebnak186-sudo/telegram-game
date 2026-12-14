const tg=window.Telegram?.WebApp;tg?.ready();tg?.expand();
const socket=io({auth:{initData:tg?.initData||''}});let mode='2v2',roomCode='',myId=null,lastState=null;
const $=id=>document.getElementById(id);const suits=['♠','♥','♦','♣'];
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('selected',x===b));});document.querySelector('[data-mode="2v2"]').classList.add('selected');
function act(event,data){return new Promise(resolve=>socket.emit(event,data,r=>resolve(r||{})));}
$('create').onclick=async()=>{const r=await act('createRoom',{mode});if(r.ok){roomCode=r.code;$('roomCode').value=r.code;}else alert(r.error);};$('join').onclick=async()=>{const r=await act('joinRoom',{code:$('roomCode').value});if(!r.ok)alert(r.error);else roomCode=r.code;};$('start').onclick=async()=>{const r=await act('startGame',{});if(!r.ok)alert(r.error);};
socket.on('connect',()=>$('status').textContent='З’єднання встановлено');socket.on('connect_error',e=>$('status').textContent='Помилка підключення: '+e.message);socket.on('welcome',d=>{myId=d.user.id;});socket.on('state',s=>{lastState=s;render(s);});
function cardHTML(id,click,disabled=false){const red=id.endsWith('♥')||id.endsWith('♦');const b=document.createElement('button');b.className='card '+(red?'red':'');b.textContent=id;b.disabled=disabled;b.onclick=click;return b;}
function render(s){if(!s.started){$('lobby').classList.remove('hidden');$('game').classList.add('hidden');$('roomInfo').textContent=s.roomCode?`Кімната ${s.roomCode} · Гравців: ${s.players.length} · Режим: ${s.mode}`:'';$('start').classList.toggle('hidden',!s.roomCode||s.host!==myId);return;}
$('lobby').classList.add('hidden');$('game').classList.remove('hidden');$('trump').textContent='Козир: '+(s.trump||'обирається');$('trickCount').textContent=`Взятка ${Math.min(s.trickNo+1,9)} з 9`;
$('players').innerHTML=s.seats.map((id,i)=>`<div class="player ${s.turn===i?'active':''}"><span>${id===myId?'Ти':`Гравець ${i+1}`} ${s.turn===i?' · хід':''}</span><span>${s.tricks[id]??0} взяток</span></div>`).join('');
$('trick').innerHTML=s.trick.map(x=>`<div class="playcard ${x.card.endsWith('♥')||x.card.endsWith('♦')?'red':''}">${x.card}</div>`).join('');
$('hand').innerHTML='';s.hand.forEach(c=>$('hand').appendChild(cardHTML(c.id,async()=>{const r=await act('playCard',{cardId:c.id});if(!r.ok)alert(r.error);},!s.legal.includes(c.id)||s.turnPlayer!==myId)));
$('choice').classList.toggle('hidden',s.phase!=='choose_trump');$('choices').innerHTML='';(s.trumpChoices||[]).forEach(id=>$('choices').appendChild(cardHTML(id,async()=>{const r=await act('chooseTrump',{cardId:id});if(!r.ok)alert(r.error);})));$('hint').textContent=s.phase==='choose_trump'?'Обери одну з трьох карт — її масть стане козирем.':s.turnPlayer===myId?'Твій хід.':'Очікуємо хід іншого гравця.';
if(s.finished){$('hint').textContent='Партію завершено: '+JSON.stringify(s.result);$('hand').innerHTML='';$('hand').textContent='Усі карти відкриті після завершення партії.';}}
async function leaders(){try{const r=await fetch('/api/leaderboard').then(x=>x.json());$('leaders').innerHTML=r.length?r.map((p,i)=>`<div class="player"><span>${i+1}. ${p.name}</span><span>🏆 ${p.wins} · Партій ${p.played}</span></div>`).join(''):'Поки немає результатів.';}catch{}}
leaders();setInterval(leaders,15000);
