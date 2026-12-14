const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['6','7','8','9','10','J','Q','K','A'];
const FIL_RANK = new Map([['6♠', 0], ['J♣', 1], ['J♠', 2], ['J♥', 3], ['J♦', 4]]);
const TRUMP_POWER = new Map([['7',1],['8',2],['9',3],['10',4],['Q',5],['K',6],['A',7]]);
const NORMAL_POWER = new Map(RANKS.map((r,i)=>[r,i]));

export function makeDeck() { return SUITS.flatMap(s => RANKS.map(r => ({ id: `${r}${s}`, rank:r, suit:s }))); }
export function isFil(c) { return FIL_RANK.has(c.id); }
export function isTrump(c, trump) { return c.suit === trump || isFil(c); }
function shuffled(a) { const x=[...a]; for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];} return x; }

export function createGame(mode, seats, firstSeat) {
  const deck=shuffled(makeDeck());
  const hands={};
  seats.forEach((id,i)=>hands[id]=deck.slice(i*9,(i+1)*9));
  const firstHand=hands[seats[firstSeat]];
  const trumpChoices=shuffled(firstHand).slice(0,3).map(c=>c.id);
  return { mode, seats, firstSeat, hands, trumpChoices, trump:null, phase:'choose_trump', turn:firstSeat, trick:[], tricks:Object.fromEntries(seats.map(id=>[id,0])), trickNo:0, finished:false, result:null, history:[] };
}

export function legalCards(game, seatIndex) {
  const hand=game.hands[game.seats[seatIndex]] || [];
  if (!game.trick.length) return hand;
  const lead=game.trick[0].card;
  if (isFil(lead)) {
    const must=hand.filter(c=>isFil(c)||c.suit===game.trump);
    return must.length?must:hand;
  }
  if (lead.suit===game.trump) {
    const must=hand.filter(c=>isFil(c)||c.suit===game.trump);
    return must.length?must:hand;
  }
  const follow=hand.filter(c=>c.suit===lead.suit);
  return follow.length?follow:hand;
}

function strength(card, leadSuit, trump) {
  if (isFil(card)) return 1000-FIL_RANK.get(card.id);
  if (card.suit===trump) return 800+(TRUMP_POWER.get(card.rank)||0);
  if (card.suit===leadSuit) return 400+(NORMAL_POWER.get(card.rank)||0);
  return 0;
}
export function winnerIndex(trick, trump) {
  const leadSuit=trick[0].card.suit;
  let best=0;
  for(let i=1;i<trick.length;i++) if(strength(trick[i].card,leadSuit,trump)>strength(trick[best].card,leadSuit,trump)) best=i;
  return best;
}
export function playCard(game, seatIndex, cardId) {
  if(game.finished || game.phase!=='playing' || game.turn!==seatIndex) throw new Error('Зараз не твій хід.');
  const player=game.seats[seatIndex];
  const legal=legalCards(game,seatIndex);
  if(!legal.some(c=>c.id===cardId)) throw new Error('Цю карту зараз не можна викласти.');
  const hand=game.hands[player];
  const at=hand.findIndex(c=>c.id===cardId);
  const [card]=hand.splice(at,1);
  game.trick.push({player,card});
  if(game.trick.length<game.seats.length){game.turn=(seatIndex+1)%game.seats.length;return null;}
  const win=winnerIndex(game.trick,game.trump);
  const winner=game.trick[win].player;
  game.tricks[winner]++;
  game.history.push({cards:game.trick.map(x=>({player:x.player,card:x.card.id})),winner});
  game.trickNo++;
  game.trick=[];
  game.turn=game.seats.indexOf(winner);
  if(game.trickNo===9){game.finished=true;game.phase='finished';game.result=resolveResult(game);return game.result;}
  return {winner};
}
export function resolveResult(game) {
  const counts=game.seats.map(id=>game.tricks[id]);
  const losers=game.seats.filter(id=>game.tricks[id]===3 || game.tricks[id]===9);
  const barrel=game.seats.filter(id=>game.tricks[id]===9);
  if(game.mode==='2v2'){
    const teamOf=(i)=>i%2===0?'A':'B';
    const teamCounts={A:0,B:0}; game.seats.forEach((id,i)=>teamCounts[teamOf(i)]+=game.tricks[id]);
    const losingTeams=new Set(['A','B'].filter(t=>teamCounts[t]===3||teamCounts[t]===9));
    if(teamCounts.A===9||teamCounts.B===9) return {type:'barrel',losers:['A','B'].filter(t=>teamCounts[t]===9),winners:['A','B'].filter(t=>teamCounts[t]!==9),teamCounts};
    if(losingTeams.size) return {type:'win',losers:[...losingTeams],winners:['A','B'].filter(t=>!losingTeams.has(t)),teamCounts};
    return {type:'draw',teamCounts};
  }
  if(barrel.length) return {type:'barrel',losers:barrel,winners:game.seats.filter(id=>!barrel.includes(id)),counts:Object.fromEntries(game.seats.map(id=>[id,game.tricks[id]]))};
  if(losers.length) return {type:'win',losers,winners:game.seats.filter(id=>!losers.includes(id)),counts:Object.fromEntries(game.seats.map(id=>[id,game.tricks[id]]))};
  return {type:'draw',counts:Object.fromEntries(game.seats.map(id=>[id,game.tricks[id]]))};
}
export function publicState(game, viewerId) {
  const idx=game.seats.indexOf(viewerId);
  return {started:true,mode:game.mode,seats:game.seats,firstSeat:game.firstSeat,turn:game.turn,turnPlayer:game.seats[game.turn],phase:game.phase,trump:game.trump,trumpChoices:idx===game.firstSeat?game.trumpChoices:undefined,hand:idx>=0?game.hands[viewerId]:[],handCounts:Object.fromEntries(game.seats.map(id=>[id,game.hands[id].length])),trick:game.trick.map(x=>({player:x.player,card:x.card.id})),tricks:game.tricks,trickNo:game.trickNo,legal:idx>=0&&game.phase==='playing'?legalCards(game,idx).map(c=>c.id):[],finished:game.finished,result:game.result,history:game.finished?game.history:undefined,allHands:game.finished?game.hands:undefined};
}
