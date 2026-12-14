import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { createGame, publicState, playCard } from './game.js';
import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const app=express(); const server=http.createServer(app); const io=new Server(server,{cors:{origin:true,credentials:true}});
const db=new Database(path.join(__dirname,'stats.sqlite'));
db.exec(`CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, name TEXT, avatar TEXT, played INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, losses INTEGER DEFAULT 0, draws INTEGER DEFAULT 0, barrels INTEGER DEFAULT 0);`);
app.use(express.json()); app.use(express.static(path.join(__dirname,'../web')));
const rooms=new Map();
function verifyTelegram(initData){
  if(process.env.NODE_ENV!=='production' && !process.env.BOT_TOKEN) return {id:'dev-user',first_name:'Тестовий гравець'};
  if(!initData||!process.env.BOT_TOKEN) throw new Error('Telegram авторизація не налаштована.');
  const p=new URLSearchParams(initData); const hash=p.get('hash'); p.delete('hash');
  const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('\n');
  const secret=crypto.createHmac('sha256','WebAppData').update(process.env.BOT_TOKEN).digest();
  const calculated=crypto.createHmac('sha256',secret).update(check).digest('hex');
  if(!hash||!crypto.timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(calculated,'hex'))) throw new Error('Не вдалося перевірити Telegram.');
  const user=JSON.parse(p.get('user')||'{}'); if(!user.id) throw new Error('Немає даних гравця.'); return user;
}
function upsertPlayer(u){db.prepare(`INSERT INTO players(id,name,avatar) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, avatar=excluded.avatar`).run(String(u.id),[u.first_name,u.last_name].filter(Boolean).join(' ')||'Гравець',u.photo_url||'');}
function roomFor(socket){for(const r of rooms.values()) if(r.members.has(socket.user.id)) return r;return null;}
function emitRoom(room){for(const id of room.members.keys()){const s=io.sockets.sockets.get(room.members.get(id));if(s)s.emit('state',room.game?publicState(room.game,id):{roomCode:room.code,players:[...room.members.keys()],mode:room.mode,started:false,host:room.host});}}
function finishStats(room){const g=room.game,r=g.result; for(const id of g.seats){const p=db.prepare('SELECT * FROM players WHERE id=?').get(id);if(!p)continue;let win=false,loss=false,draw=r.type==='draw',barrel=false;if(g.mode==='2v2'){const team=g.seats.indexOf(id)%2===0?'A':'B';win=r.winners?.includes(team)||false;loss=r.losers?.includes(team)||false;barrel=r.type==='barrel'&&r.losers?.includes(team);}else{win=r.winners?.includes(id)||false;loss=r.losers?.includes(id)||false;barrel=r.type==='barrel'&&r.losers?.includes(id);}db.prepare('UPDATE players SET played=played+1,wins=wins+?,losses=losses+?,draws=draws+?,barrels=barrels+? WHERE id=?').run(+win,+loss,+draw,+barrel,id);}}

io.use((socket,next)=>{try{socket.user=verifyTelegram(socket.handshake.auth?.initData||'');upsertPlayer(socket.user);next();}catch(e){next(new Error(e.message));}});
io.on('connection',socket=>{
  socket.emit('welcome',{user:{id:String(socket.user.id),name:socket.user.first_name||'Гравець'}});
  socket.on('createRoom',({mode},cb=()=>{})=>{try{if(!['2v2','1v1','1v1v1'].includes(mode))throw Error('Невідомий режим.');if(roomFor(socket))throw Error('Ти вже у кімнаті.');const code=crypto.randomBytes(3).toString('hex').toUpperCase();const room={code,mode,host:String(socket.user.id),members:new Map([[String(socket.user.id),socket.id]]),game:null};rooms.set(code,room);socket.join(code);cb({ok:true,code});emitRoom(room);}catch(e){cb({ok:false,error:e.message});}});
  socket.on('joinRoom',({code},cb=()=>{})=>{try{const room=rooms.get(String(code||'').toUpperCase());if(!room)throw Error('Кімнату не знайдено.');if(room.game)throw Error('Партія вже почалася.');if(roomFor(socket))throw Error('Ти вже у кімнаті.');const max=room.mode==='2v2'?4:room.mode==='1v1'?2:3;if(room.members.size>=max)throw Error('У кімнаті немає вільних місць.');room.members.set(String(socket.user.id),socket.id);socket.join(room.code);cb({ok:true,code:room.code});emitRoom(room);}catch(e){cb({ok:false,error:e.message});}});
  socket.on('startGame',(_,cb=()=>{})=>{try{const room=roomFor(socket);if(!room||room.host!==String(socket.user.id))throw Error('Почати гру може лише творець кімнати.');const need=room.mode==='2v2'?4:room.mode==='1v1'?2:3;if(room.members.size!==need)throw Error(`Потрібно гравців: ${need}.`);const joined=[...room.members.keys()];const seats=room.mode==='2v2'?[joined[0],joined[2],joined[1],joined[3]]:joined;room.game=createGame(room.mode,seats,0);cb({ok:true});emitRoom(room);}catch(e){cb({ok:false,error:e.message});}});
  socket.on('chooseTrump',({cardId},cb=()=>{})=>{try{const room=roomFor(socket),g=room?.game;if(!g||g.phase!=='choose_trump'||g.seats[g.firstSeat]!==String(socket.user.id))throw Error('Зараз не можна обрати козир.');if(!g.trumpChoices.includes(cardId))throw Error('Обери одну з трьох запропонованих карт.');g.trump=cardId.slice(-1);g.phase='playing';cb({ok:true});emitRoom(room);}catch(e){cb({ok:false,error:e.message});}});
  socket.on('playCard',({cardId},cb=()=>{})=>{try{const room=roomFor(socket),g=room?.game;if(!g)throw Error('Партію не знайдено.');const idx=g.seats.indexOf(String(socket.user.id));const result=playCard(g,idx,cardId);if(g.finished)finishStats(room);cb({ok:true,result});emitRoom(room);}catch(e){cb({ok:false,error:e.message});}});
  socket.on('disconnect',()=>{const room=roomFor(socket);if(room){emitRoom(room);/* seat and hand remain reserved for reconnect */}});
});
app.get('/api/health',(_,res)=>res.json({ok:true,service:'cherkasy-fillet'}));
app.get('/api/leaderboard',(_,res)=>res.json(db.prepare('SELECT id,name,played,wins,losses,draws,barrels FROM players ORDER BY wins DESC, barrels ASC, played DESC LIMIT 50').all()));
const port=Number(process.env.PORT||3000);server.listen(port,()=>console.log(`Cherkasy Fillet listening on ${port}`));
