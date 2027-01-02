// The board: everything you see and tap. Logins, saving and alerts are in phone.js.
{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const iso=(n=0,b=new Date())=>{const d=new Date(b.getFullYear(),b.getMonth(),b.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const parse=s=>{const[y,m,d]=String(s).split('-').map(Number);return new Date(y,m-1,d)};
const nice=s=>s===iso()?'Today':s===iso(-1)?'Yesterday':parse(s).toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});
const id=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const WINDOW=35,VIEWS=['today','feed','history','group'];
const KIND={meal:'Meal',workout:'Workout'},SLOTS=['breakfast','lunch','dinner'],ALL=['workout',...SLOTS],cap=x=>x[0].toUpperCase()+x.slice(1);
let db,assets,uid=null,me=null,view='today',photo=null,pokeTo=null,floor=iso(-WINDOW),busy=false;
const people=new Map,posts=new Map,days=new Map,nudges=new Map,loaded={};
const weights=new Map,goals=new Map,cheats=new Map,plans=new Map,checks=new Map,TYPE={crossfit:'CrossFit',cardio:'Run or cardio',recovery:'Recovery day',other:'Other'};
const notes=new Map,food=new Map,diet=new Map,profile=new Map,aims=new Map,paid=new Map,groups=new Map,mine=new Map,comments=new Map,strangers=new Map,calls=new Map;let gid=null;let wWho=null,woOn=null;

/* saving */
const chain={};
const save=(path,fn)=>chain[path]=(chain[path]||Promise.resolve()).catch(()=>{}).then(()=>fn(db.doc(path)));
let toastT;
function toast(t,undo){const e=$('toast');e.textContent=t;if(undo){const b=document.createElement('button');b.textContent='Undo';b.onclick=()=>{e.hidden=true;undo()};e.append(b)}e.hidden=false;try{e.hidePopover();e.showPopover()}catch{}clearTimeout(toastT);toastT=setTimeout(()=>e.hidden=true,undo?7000:4000)}
function fail(e){console.warn(e);toast(e?.say||"That didn't save. Check your connection and try again.")}

/* everyone owes the same four photos a day */
const everyone=()=>[...people].sort((a,b)=>String(a[1].at).localeCompare(String(b[1].at)));
/* the board opens to Everyone: you, then people with public profiles. Or it shows one of your groups */
const myGroups=()=>[...groups.values()].sort((a,b)=>String(a.joined?.[me]).localeCompare(String(b.joined?.[me])));
/* After Keeper was closed it opens to the page this person picked as home. With no pick, to the last one they had open.
   A reload while it's still open stays put: "here" lasts only until the app is closed */
const here={get(){try{return sessionStorage.getItem('bk-here-'+me)}catch{return null}},set(v){try{sessionStorage.setItem('bk-here-'+me,v)}catch{}}};
const homeOf=()=>store.get('bk-home-'+me)||'last'; /* last, all, or a group */
const group=()=>{if(gid===null&&me){const h=homeOf();gid=here.get()??(h==='all'?'':h!=='last'?h:store.get('bk-last-'+me)||'');here.set(gid)}return groups.get(gid)};
const order=()=>{const g=group();return everyone().filter(([p,x])=>g?g.members.includes(p):p===me||x.pub&&!x.open)};
/* the last thing each person did. Whoever posted last goes first */
const lastOf=p=>{let b=null;for(const[m,t]of[[posts,0],[checks,'Check-in'],[cheats,'Check-in'],[weights,'Weigh-in']])for(const x of m.values())if(x.pid===p&&!x.auto&&x.at&&(!b||x.at>b.at))b={at:x.at,t:t||what(x)};return b};
const ago=at=>{const d=new Date(at);return isNaN(d)?'':(iso(0,d)===iso()?'today':iso(0,d)===iso(-1)?'yesterday':d.toLocaleDateString(undefined,{month:'short',day:'numeric'}))+', '+d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})};
/* open: a spot kept for someone who hasn't joined yet */
const live=()=>order().filter(x=>!x[1].open);
const matesOf=()=>[...new Set([...groups.values()].flatMap(g=>g.members))].filter(p=>p!==me&&people.has(p)&&!people.get(p).open);
const isMate=p=>[...groups.values()].some(g=>g.members.includes(p));
const col=p=>'c'+Math.max(0,everyone().findIndex(x=>x[0]===p))%8;
const name=p=>people.get(p)?.name||strangers.get(p)?.name||'Someone';
/* anything counts with a photo, a screenshot or just words */
const SNACKS=2; /* snacks a day before it turns red */
const ok=x=>!!(x.photo||x.caption||x.hid); /* hid: you may see that it was posted, not what it was */
/* nothing counts before the start day; anyone who joins later starts on the day they join */
/* the test version started a few days early, so there's something to answer right away */
const TEST=/--|^localhost$/.test(location.hostname),START=TEST?'2026-12-29':'2027-01-01';
const joined=p=>{if(TEST)return START;const d=iso(0,new Date(people.get(p).at));return d>START?d:START};
function status(p,d){
 const of=d>=joined(p)?ALL.length:0;
 if(d<floor){const x=days.get(p+'_'+d)||{};return{got:x.got||0,of,full:!!x.full,has:new Set,workout:0,meal:0}}

 const has=new Set;let extra=0;for(const x of posts.values())if(x.pid===p&&x.date===d&&x.kind!=='snack'&&ok(x)){if(x.kind==='workout')has.add('workout');else if(SLOTS.includes(x.slot))has.add(x.slot);else extra++}
 /* photos posted before meals had names fill the first open meals */
 for(const k of SLOTS)if(extra&&!has.has(k)){has.add(k);extra--}
 const got=has.size;return{got,of,full:of>0&&got===ALL.length,has,workout:+has.has('workout'),meal:SLOTS.filter(k=>has.has(k)).length}}
/* the streak comes from the morning check-in, which answers for the day before.
   No answer by midnight and the server marks it as a bad day */
const miss=(p,d)=>cheats.has(p+'_'+d),kept=(p,d)=>checks.has(p+'_'+d)&&!miss(p,d),answered=(p,d)=>miss(p,d)||kept(p,d);
/* before the start day everything is practice. On the start day everyone goes back to 0 */
const practice=()=>!TEST&&iso()<START,counts=(p,d)=>practice()||d>=joined(p);
const pending=p=>counts(p,iso(-1))&&!answered(p,iso(-1))?[iso(-1)]:[];
const runTo=(p,d,all)=>{let n=0;while(n<3000){const x=iso(-n,parse(d));if(!kept(p,x)||!all&&!counts(p,x))break;n++}return n};
const streak=p=>runTo(p,iso(answered(p,iso(-1))?-1:-2));
/* streaks start over each month. The all-time one keeps going */
const monthStreak=p=>Math.min(streak(p),[...checks.values()].filter(x=>x.pid===p&&String(x.date).startsWith(iso().slice(0,7))&&kept(p,x.date)&&counts(p,x.date)).length);
/* the longest run ever, and the order of the leaderboard: longest current streak first */
const best=p=>{const l=[...checks.values()].filter(x=>x.pid===p&&kept(p,x.date)&&counts(p,x.date)).map(x=>x.date).sort();let top=0,run=0,was='';for(const d of l){run=was&&iso(1,parse(was))===d?run+1:1;was=d;top=Math.max(top,run)}return top};
const ranks=()=>{const r=live().map(([p])=>({p,n:streak(p),b:best(p)})).sort((a,b)=>b.n-a.n||b.b-a.b);return r.map(x=>({...x,pl:1+r.filter(y=>y.n>x.n).length}))};
const offDays=p=>[...cheats.values()].filter(x=>x.pid===p&&String(x.date).startsWith(iso().slice(0,7))).length;
function syncDay(d){const s=status(me,d),x={pid:me,date:d,got:s.got,of:s.of,full:s.full};days.set(me+'_'+d,x);return save('days/'+me+'_'+d,r=>r.set(x))}

/* drawing */
const put=(e,h)=>{if(e._h!==h){e._h=h;e.innerHTML=h}};
function count(kind,title,n,max,mine,s){const bar=kind==='meal'?`<span class="bar abc">${SLOTS.map(k=>`<i class="${s.has.has(k)?'y':''}" title="${cap(k)}">${cap(k)[0]}</i>`).join('')}</span>`:`<span class="bar"><i class="${n?'y':''}"></i></span>`,h=`<span>${title}<span class="big">${n}<small>/${max}</small></span></span>${bar}`,left=kind==='meal'?SLOTS.filter(k=>!s.has.has(k)):[];
 return mine&&n<max?`<button class="count" data-new="${kind}" aria-label="${title}, ${n} of ${max}. ${left.length?'Still to post: '+left.join(', '):'Post it'}">${h}</button>`:`<div class="count">${h}</div>`}
/* weigh-ins, goals, cheat days and the weekly workout plan */
const lbs=p=>[...weights.values()].filter(x=>x.pid===p&&+x.lb>0&&x.date).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
const r1=n=>Math.round(n*10)/10,short=d=>parse(d).toLocaleDateString(undefined,{month:'short',day:'numeric'});
function dots(l,w,h,g){const t=x=>parse(x.date).getTime(),a=t(l[0]),b=t(l.at(-1)),v=l.map(x=>+x.lb),lo=Math.min(...v),hi=Math.max(...v);return l.map(x=>[r1(b===a?w/2:g+(t(x)-a)/(b-a)*(w-2*g)),r1(hi===lo?h/2:g+(hi-x.lb)/(hi-lo)*(h-2*g))])}
const change=l=>{const c=r1(l.at(-1).lb-l[0].lb);return(c<0?`Down ${-c} lb`:c>0?`Up ${c} lb`:'No change')+' since '+short(l[0].date)};
function foodLine(p){const g=diet.get(p);if(p===me||!g?.on)return'';const t=totals(iso(),p),n=x=>Math.round(x).toLocaleString();return`<div class="wbox fl"><span>Food today</span><span>${n(t.cal)}${g.cal?' / '+n(g.cal):''} cal, ${n(t.pro)}${g.pro?' / '+n(g.pro):''}g protein</span></div>`}
function weightBox(p,mine){const l=lbs(p),x=l.at(-1);if(!x&&!mine)return weights.has(p+'_'+iso())?'<div class="wbox one"><span>Weighed in ✓</span></div>':'<div class="wbox one"><span>Not weighed in yet today</span></div>';if(!x)return mine?'<button class="wbox" data-checkin><span>Add your weight</span></button>':'';const now=x.date===iso();
 return`<button class="wbox" data-weight="${esc(p)}" aria-label="${esc(name(p))}: ${r1(+x.lb)} pounds, ${esc(nice(x.date))}. See the trend"><span><span class="big">${r1(+x.lb)}<small> lb</small></span><small>${esc(nice(x.date))}</small></span><span>${l.length>1?`<svg viewBox="0 0 140 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${dots(l,140,40,3).map(x=>x.join()).join(' ')}" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><small>${esc(change(l))}</small>`:'<small>The trend starts with the next weigh-in</small>'}</span></button>`}
const habit=s=>{const t=String(s),i=t.indexOf(':');return i>0&&i<30?`<b>${esc(t.slice(0,i))}</b><br>${esc(t.slice(i+1).trim())}`:esc(t)};
const goalsOf=p=>{const g=goals.get(p)?.items;return Array.isArray(g)?g.filter(Boolean).slice(0,5):[]};
const shownH=new Set;
document.addEventListener('toggle',e=>{const k=e.target.dataset?.hab;if(k)e.target.open?shownH.add(k):shownH.delete(k)},true);
function snackBox(p,mine){const n=[...posts.values()].filter(x=>x.pid===p&&x.kind==='snack'&&x.date===iso()&&ok(x)).length,T=mine?'button':'div',left=SNACKS-n;
 return`<${T} class="snk${left<0?' over':''}" ${mine?`data-new="snack" aria-label="Add a snack. ${n} of ${SNACKS} today"`:''}><span>Snacks<small>${!n?'None today':left>0?left+' left today':left===0?'At the limit':-left+' over the limit'}</small></span><span class="big">${n}<small>/${SNACKS}</small></span>${mine?'<span class="plus" aria-hidden="true">+</span>':''}</${T}>`}
function goalList(p,mine){const g=goalsOf(p);if(!mine&&!g.length)return`<details class="goals" data-hab="${esc(p)}" ${shownH.has(p)?'open':''}><summary>Habits <span></span></summary><p class="dim">${shares(p,'habits')?'None yet.':'Private'}</p></details>`;return g.length?`<details class="goals" data-hab="${esc(p)}" ${shownH.has(p)?'open':''}><summary>Habits <span>${g.length}${mine?{me:', only you see these',group:', your groups see these',all:', everyone sees these'}[lvl('habits')]:''}</span></summary><ol>${g.map(t=>`<li>${habit(t)}</li>`).join('')}</ol>${mine?'<button data-goals>Edit habits</button>':''}</details>`:mine?'<button class="addh" data-goals>Add habits</button>':''}
/* stays at the top of every screen */
function aimBox(p,mine){const t=aims.get(p)?.text;return t?`<${mine?'button data-aim aria-label="Edit my goal"':'div'} class="aim"><span>Goal</span><b>${esc(t)}</b></${mine?'button':'div'}>`:mine?'<button class="aim ask" data-aim><span>Goal</span><b>Are you working towards anything?</b></button>':''}
function lead(){return ranks().map(x=>`<button class="${col(x.p)}${x.n&&x.pl===1?' top':''}" data-jump="${esc(x.p)}" aria-label="${esc(name(x.p))}: ${x.n} day streak${x.n?', place '+x.pl:''}, best ever ${x.b}"><b>${esc(name(x.p))}</b><span class="big">${x.n}</span><small>Best ${x.b}</small></button>`).join('')}
/* groups */
const gpic=g=>/^[a-f0-9]{32}$/.test(g?.photo||'')?`<img src="/api/photo/${g.photo}" alt="">`:`<span>${esc((g?.name||'?').slice(0,1).toUpperCase())}</span>`;
const chip=(on,attr,t)=>`<button ${attr} aria-pressed="${on}">${esc(t)}</button>`;
function callBar(){return[...calls].map(([k,c])=>`<div class="call"><span class="grow"><b>${esc(c.from)}</b> invited you to <b>${esc(c.group)}</b></span><button data-accept="${esc(k)}">Join</button><button class="text" data-decline="${esc(k)}">No thanks</button></div>`).join('')}
const waiting=g=>g.asks?.length?`${g.asks.length} waiting to join`:'';
function switchList(){const l=myGroups(),now=group();return`<button class="gsel" data-group="" aria-pressed="${!now}"><span class="gpic"><span>★</span></span><span><b>Everyone</b><small>People with public profiles</small></span><span aria-hidden="true">${now?'':'✓'}</span></button>`+l.map((g,i)=>`<button class="gsel" data-group="${esc(g.id)}" aria-pressed="${g===now}"><span class="gpic">${gpic(g)}</span><span><b>${esc(g.name)}</b><small>${[g.members.length+(g.members.length===1?' person':' people'),waiting(g)].filter(Boolean).join(', ')}</small></span><span aria-hidden="true">${g===now?'✓':''}</span></button>`).join('')}
const lines=t=>esc(t||'').replace(/\n/g,'<br>');
function groupView(){const g=group(),new1='<div class="row"><button class="grow" data-find>Find a group</button><button class="grow" data-newgroup>+ New group</button></div>';
 if(!g)return`<div class="wrap stack gv"><h2>Your groups</h2>${myGroups().map(x=>`<button class="gsel" data-group="${esc(x.id)}"><span class="gpic">${gpic(x)}</span><span><b>${esc(x.name)}</b><small>${[x.members.length+(x.members.length===1?' person':' people'),waiting(x)].filter(Boolean).join(', ')}</small></span><span aria-hidden="true">›</span></button>`).join('')||'<p>You\'re not in one yet. Find one and ask to join, or start your own.</p>'}${new1}<button data-joinlink>I have an invite link</button><section class="gcard"><h3>Everyone</h3><p>The main page shows people who made their profile public. ${mine.get(me)?.pub?"You're on it.":"You're not on it."}</p><button data-vis>Change who sees me</button></section></div>`;
 const boss=g.owner===me,r=ranks(),n=g.news,inv=g.invites||[];
 return`<div class="wrap stack gv">${new1}<header class="ghead"><span class="gpic">${gpic(g)}</span><div class="grow"><h2>${esc(g.name)}</h2><p class="dim">${g.owner?`${esc(name(g.owner))} runs this group`:'No admin yet'}. Only members see what's inside. ${g.hide?'Hidden from search.':'People can find it and ask to join.'}</p></div></header>
 ${n&&n.at>new Date(Date.now()-14*864e5).toISOString()?`<p class="gnews"><b>${esc(name(n.admin))} is the new admin.</b> ${esc(n.left)} left the group.</p>`:''}
 ${boss?'<button data-editgroup>Edit name, photo, rules and prizes</button>':''}
 ${g.asks?.length?`<section class="gcard"><h3>Want to join</h3>${g.asks.map(a=>`<div class="ginv"><span><b>${esc(a.name)}</b></span><button data-letin="${esc(a.pid)}">Let in</button><button data-turnaway="${esc(a.pid)}">No</button></div>`).join('')}</section>`:''}<section class="gcard"><h3>Leaderboard</h3><div class="lrow head"><span></span><span></span><span>Streak</span><span>Best ever</span></div>${r.map(x=>`<div class="lrow ${col(x.p)}"><span class="big">${x.n?x.pl:'-'}</span><b>${esc(name(x.p))}</b><span class="big">${x.n}</span><span class="big dim">${x.b}</span></div>`).join('')}</section>
 <section class="gcard"><h3>Rules</h3><p>${lines(g.rules)||'<span class="dim">None yet.</span>'}</p></section>
 <section class="gcard"><h3>Prizes</h3><p>${lines(g.prizes)||'<span class="dim">None yet.</span>'}</p></section>
 <section class="gcard"><h3>Members</h3>${g.members.map(p=>`<div class="grow1"><span class="dot ${col(p)}" aria-hidden="true">${esc(name(p).slice(0,1).toUpperCase())}</span><span class="grow"><b>${esc(name(p))}</b>${p===g.owner?' <small>Admin</small>':people.get(p)?.open?' <small>Not joined yet</small>':''}</span>${boss&&p!==me?`<button data-kick="${esc(p)}" aria-label="Remove ${esc(name(p))}">Remove</button>`:''}</div>`).join('')}<button class="go" data-invite>Add someone</button></section>
 ${inv.length?`<section class="gcard"><h3>Your invites</h3>${inv.map(v=>{const d=Math.ceil((v.exp-Date.now())/864e5);return`<div class="ginv"><span><b>${esc(v.email)}</b><small>${d>0?`Waiting. ${d} ${d===1?'day':'days'} left`:'Expired'}</small></span><button data-resend="${esc(v.id)}">Resend</button><button data-revoke="${esc(v.id)}">Take back</button></div>`}).join('')}</section>`:''}
 <button class="text" data-leave>Leave this group</button></div>`}
function startNote(){return practice()?`Practice until ${esc(nice(START))}. Then everyone starts at 0.`:iso()===START?'Day one is today. Everyone starts at 0.':''}
function tiles(p,n){const m=monthStreak(p);return`<div class="tiles"><div class="ok"><span>Streak<small>This month</small></span><span class="big">${m}<small> ${m===1?'day':'days'}</small></span>${n>m?`<span class="all">All time: <b>${n} ${n===1?'day':'days'}</b></span>`:''}</div><div class="bad"><span>Bad Days<small>This month</small></span><span class="big">${offDays(p)}</span></div></div>`}
function offLine(p,d){return miss(p,d)?'<p class="cl"><b>Bad day.</b></p>':kept(p,d)?'<p class="cl kl"><b>Habits kept.</b></p>':''}
function moves(){const m=monday(),t=iso();return live().sort((a,b)=>(b[0]===me)-(a[0]===me)).map(([p])=>{const mine=p===me,w=[...posts].filter(([,x])=>x.pid===p&&x.kind==='workout'&&ok(x)),pl=plans.get(p),now=w.filter(([,x])=>x.date===t);
 const rows=['crossfit','cardio','recovery'].map(k=>{const n=new Set(w.filter(([,x])=>x.type===k&&x.date>=m&&x.date<=t).map(([,x])=>x.date)).size,g=Math.min(7,Math.max(0,Math.round(+pl?.[k]||0)));return g||n?`<div class="tl"><span>${TYPE[k]}</span><span class="bar">${[...Array(Math.max(g,n))].map((_,i)=>`<i class="${i<n?'y':''}"></i>`).join('')}</span><span class="big">${n}${g?'/'+g:''}</span></div>`:''}).join('');
 return`<div class="mv ${col(p)}"><h3>${esc(name(p))}</h3>${now.map(([k,x])=>`<div class="row"><p class="grow"><b>${what(x)}</b>${x.caption?'<br>'+esc(x.caption):''}</p>${mine?`<button data-wo="${esc(k)}">Edit</button>`:''}</div>`).join('')||'<p class="dim">No workout posted yet today.</p>'}${rows?'<b>This week</b>'+rows:''}${mine?`<div><button data-plan>${pl?'Change weekly plan':'Set a weekly plan'}</button></div>`:''}</div>`}).join('')}
function side(p){const s=status(p,iso()),mine=p===me,n=streak(p);
 if(people.get(p).open&&!mine)return`<article class="side wait ${col(p)}"><h2>${esc(name(p))}</h2><p>Not joined yet. Send the app link and the family code.</p></article>`;
 const todo=mine&&(pending(p).length||!weights.has(p+'_'+iso()));
 return`<article class="side ${col(p)}" id="c-${esc(p)}"><header class="nm"><div><h2>${esc(name(p))}</h2>${lastOf(p)?`<small class="last">${esc(lastOf(p).t)}, ${esc(ago(lastOf(p).at))}</small>`:''}</div>${mine&&!todo?'<button class="edit" data-checkin>Edit check-in</button>':''}</header>${todo?`<button class="ci" data-checkin>${pending(p).length?'Check in: how was yesterday?':'Check in'}</button>`:''}${tiles(p,n)}${weightBox(p,mine)}<div class="two">${count('workout','Workout',s.workout,1,mine,s)}${count('meal','Meals',s.meal,3,mine,s)}</div>${mine?'<div class="duo"><button data-new="workout">Add workout</button><button data-new="meal">Add meal</button></div>':''}${snackBox(p,mine)}${foodLine(p)}${goalList(p,mine)}${aimBox(p,mine)}<div class="end">${mine||!isMate(p)?'':`<button data-poke="${esc(p)}">Nudge ${esc(name(p))}</button>`}</div></article>`}
const monday=(n=0)=>iso(n*7-(new Date().getDay()+6)%7);
const names=a=>a.length<2?a[0]||'':a.slice(0,-1).join(', ')+' and '+a.at(-1);
/* the monthly bet: shortest best streak of the month pays everyone else. Ties go to whoever had fewer bad days */
const PAY=10,monthName=m=>parse(m+'-01').toLocaleDateString(undefined,{month:'long'});
function table(m){const last=iso(-1,parse(iso(32,parse(m+'-01')).slice(0,8)+'01'));
 return live().filter(([p])=>TEST||joined(p)<=m+'-01'&&iso(0,new Date(group()?.joined?.[p]||0))<=m+'-01').map(([p])=>{let run=0,top=0;for(let d=m+'-01';d<=last;d=iso(1,parse(d))){run=kept(p,d)?run+1:0;top=Math.max(top,run)}
  return{p,top,bad:[...cheats.values()].filter(x=>x.pid===p&&String(x.date).startsWith(m)).length,done:answered(p,last)||iso(-1)>last}}).sort((a,b)=>b.top-a.top||a.bad-b.bad)}
function losers(t){const z=t.at(-1),low=t.filter(x=>x.top===z?.top&&x.bad===z.bad);return t.length>1&&low.length<t.length?low.map(x=>x.p):[]}
function week(){if(!group()?.bet)return'';const m=iso().slice(0,7),pm=iso(-1,parse(m+'-01')).slice(0,7),t=table(m),low=losers(t),old=table(pm),lost=losers(old),soon=iso()<START;
 const rows=t.map(x=>`<div class="mrow ${col(x.p)}"><i></i><b>${esc(name(x.p))}</b><span>${x.bad}</span><span class="big">${x.top}</span></div>`).join('');
 const final=old.length>1&&old.every(x=>x.done)&&old.some(x=>x.top||x.bad);let bill='';
 if(final&&!lost.length)bill=`<p class="owe"><b>${esc(monthName(pm))}:</b> everyone tied, so nobody pays.</p>`;
 if(final&&lost.length){const win=old.map(x=>x.p).filter(p=>!lost.includes(p));bill=lost.map(l=>{const did=paid.get(l)?.months?.[pm],mine=l===me;
  return`<div class="owe stack"><p><b>${esc(monthName(pm))}:</b> ${mine?'you came':esc(name(l))+' came'} in last and ${mine?'owe':'owes'} ${esc(names(win.map(name)))} $${PAY}${win.length>1?' each':''}.${did?' <b>Paid.</b>':''}</p>${mine&&!did?`<div><button data-paid="${pm}">I paid everyone</button></div>`:''}</div>`}).join('')}
 return`<div class="wrap stack"><h2>${esc(monthName(soon?START.slice(0,7):m))} bet</h2><p>Last place in streaks Venmos everyone else $${PAY}. You all get a reminder when the month ends.</p>${soon?`<p class="dim">It starts ${esc(nice(START))}.</p>`:t.length<2?'<p class="dim">It takes at least two people who were here on the 1st.</p>':`<div class="mrow head"><i></i><b></b><span>Bad Days</span><span>Best streak</span></div>${rows}<p>${low.length?`If it ended today, <b>${esc(names(low.map(name)))}</b> would pay.`:'All tied right now.'}</p>`}${bill}</div>`}
function board(){const ps=order().map(([p,x])=>({p,open:!!x.open,at:lastOf(p)?.at||''})).sort((a,b)=>(b.p===me)-(a.p===me)||a.open-b.open||b.at.localeCompare(a.at));
 return ps.map(x=>side(x.p)).join('')+(!group()&&ps.length<2?'<p class="none">Nobody else has made their profile public yet. Tap the name at the top to open one of your groups.</p>':'')}
const blob=x=>/^[\w-]{8,64}$/.test(x.photo||'')?'/api/photo/'+x.photo:'';
const pic=x=>blob(x)?`<img src="${blob(x)}" alt="">`:`<em class="typed">${esc(x.caption)}</em>`;
const sorted=()=>[...posts].filter(x=>people.has(x[1].pid)&&(blob(x[1])||x[1].caption)).sort((a,b)=>b[1].date.localeCompare(a[1].date)||String(b[1].at).localeCompare(String(a[1].at)));
/* check-ins show up in the feed too */
const events=()=>[['checks',checks],['cheats',cheats],['weights',weights]].flatMap(([c,m])=>[...m].filter(([k,x])=>x.date>=floor&&people.has(x.pid)&&(c!=='checks'||kept(x.pid,x.date))).map(([k,x])=>[c+'/'+k,{...x,good:c==='checks',w:c==='weights',ev:true}]));
/* one group's posts, or on Everyone: yours and the ones from public profiles. Posts from before groups belong to the first one */
const inScope=x=>{const g=group();return g?g.members.includes(x.pid)&&(x.groups?x.groups.includes(g.id):g.id==='family'||x.pid===me&&x.at>=g.at):x.pid===me||!!people.get(x.pid)?.pub};
const feed=()=>[...sorted(),...events()].filter(([,x])=>inScope(x)).sort((a,b)=>String(b[1].at).localeCompare(String(a[1].at)));
/* reactions: one emoji each. Likes from before count as 💪 */
const EMOJI=['💪','🔥','👏','❤️','😂','👀'],rx=(x,p)=>x.props?.[p]===true?'💪':x.props?.[p]||'';let rxOpen='';
const talkOn=k=>[...comments].filter(([,c])=>c.on===(k.includes('/')?k:'posts/'+k)).sort((a,b)=>a[1].at.localeCompare(b[1].at));
const said=([k,c],full,owner)=>`<div class="say"><p><b>${esc(name(c.pid))}</b> ${esc(c.text)}</p>${full?`<small>${esc(new Date(c.at).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}${c.pid===me||owner===me?` <button class="text" data-unsay="${esc(k)}">Delete</button>`:''}</small>`:''}</div>`;
function acts(k,x){const K=esc(k),by={};for(const p of Object.keys(x.props||{})){const e=rx(x,p);if(e)(by[e]??=[]).push(name(p))}const my=rx(x,me),show=EMOJI.filter(e=>by[e]||e==='💪'),t=talkOn(k);
 return`<div class="acts">${show.map(e=>`<button class="rx" data-rx="${K}" data-e="${e}" aria-pressed="${my===e}" aria-label="${e}, ${by[e]?.length||0}">${e}${by[e]?`<b>${by[e].length}</b>`:''}</button>`).join('')}<button class="rx" data-rxmore="${K}" aria-expanded="${rxOpen===k}" aria-label="More reactions">+</button><button class="cm" data-talk="${K}">${t.length?`${t.length} ${t.length===1?'comment':'comments'}`:'Comment'}</button></div>${rxOpen===k?`<div class="acts more">${EMOJI.map(e=>`<button class="rx" data-rx="${K}" data-e="${e}" aria-pressed="${my===e}" aria-label="React ${e}">${e}</button>`).join('')}</div>`:''}${Object.keys(by).length?`<p class="who">${Object.entries(by).map(([e,n])=>e+' '+esc(names(n))).join(' &nbsp; ')}</p>`:''}`}
const talkPeek=k=>{const t=talkOn(k);return t.length?`<div class="says">${t.slice(-2).map(c=>said(c)).join('')}${t.length>2?`<button class="text" data-talk="${esc(k)}">See all ${t.length}</button>`:''}</div>`:''};
const what=x=>{if(x.w)return'Weigh-in';if(x.ev)return'Check-in';if(x.kind==='snack')return'Snack';if(x.kind==='meal'&&SLOTS.includes(x.slot))return cap(x.slot);if(x.kind!=='meal')return Object.hasOwn(TYPE,x.type||'')?'Workout - '+TYPE[x.type]:'Workout';const n=[...posts.values()].filter(y=>y.pid===x.pid&&y.date===x.date&&y.kind==='meal'&&y.photo&&y.at<=x.at).length;return'Meal '+n};
const streakWord=x=>{const d=iso(-1,parse(x.date)),n=runTo(x.pid,d,d<START);return kept(x.pid,d)?`<p>Streak continued: ${n} ${n===1?'day':'days'}</p>`:miss(x.pid,d)?'<p>Streak broke yesterday</p>':''};
function card([k,x]){const run=x.good?runTo(x.pid,x.date,x.date<START):0,K=esc(k),t=new Date(x.at),n=esc(name(x.pid));
 return`<article class="post ${col(x.pid)}" id="p-${K}"><header><span class="dot" aria-hidden="true">${esc(name(x.pid).slice(0,1).toUpperCase())}</span><div class="grow" style="line-height:1.25"><button class="nmb" data-prof="${esc(x.pid)}">${n}</button><br><span class="dim">${what(x)}</span></div>${x.pid===me&&!x.ev?`<button class="text" data-wo="${K}">Edit</button><button class="text" data-del="${K}">Delete</button>`:''}</header>${x.w?`<div class="shot txt win" data-shot="${K}"><div><span class="big">${+x.lb>0?r1(+x.lb)+' lb':'Weighed in ✓'}</span>${+x.lb>0&&x.pid===me&&lvl('weight')==='me'?'<p>Only you see the number. Everyone else sees "Weighed in ✓".</p>':''}${streakWord(x)}</div></div>`:x.ev?`<div class="shot txt ${x.good?'good':'badday'}" data-shot="${K}"><div>${x.good?`<span class="big">${run}</span><p>${run===1?'day. A new streak starts.':'days. Streak continued!'}</p>`:`<span class="big">Bad day</span><p>${x.auto?"No check-in, so it counts.":'Fell off. Starting fresh.'}</p>`}</div></div>`:blob(x)?`<div class="shot${x.kind==='workout'?' fit':''}" data-shot="${K}"><img src="${blob(x)}" loading="lazy" draggable="false" alt="${what(x)} from ${n}"></div>`:`<div class="shot txt" data-shot="${K}"><p>${esc(x.caption)}</p></div>`}${acts(k,x)}${x.caption&&blob(x)?`<p style="padding:2px 20px 0;overflow-wrap:anywhere;white-space:pre-line"><b>${n}</b> ${esc(x.caption)}</p>`:''}<p class="dim" style="padding:2px 20px 0;font-size:14px">${x.ev&&!x.w?'For '+esc(nice(x.date).replace(/^(Y|T)/,c=>c.toLowerCase())).replace(/^tuesday|^thursday/,c=>c[0].toUpperCase()+c.slice(1)):esc(nice(x.date))}${isNaN(t)?'':', '+esc(t.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}))}${x.edited?', edited':''}${x.pid===me&&!group()&&!(mine.get(me)?.pub&&(x.ev||lvl('posts')==='all'))?'. '+(x.ev||lvl('posts')!=='me'?'Only your groups see this':'Only you see this'):''}</p>${x.pid===me&&x.kind==='workout'&&!x.type?`<button class="fixit" data-wo="${K}">Pick the workout type so it counts in your week</button>`:''}${talkPeek(k)}</article>`}
const myNudge=()=>{const last=[...posts.values()].reduce((a,x)=>x.pid===me&&x.at>a?x.at:a,'');return[...nudges].map(([k,v])=>({k,...v})).filter(n=>(n.to||n.k)===me&&!n.seen&&(n.cheat||n.at>last)).sort((a,b)=>b.at.localeCompare(a.at))[0]};
function draw(){
 $('gear').hidden=!me;$('date').textContent=new Date().toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
 if(!loaded.people)return;
 if(me&&!people.has(me))me=null;
 if(!me&&people.has(uid))me=uid;
 $('app').hidden=$('nav').hidden=!me;
 if(!me)return;
 put($('calls'),callBar());put($('gswT'),group()?'Group: '+esc(group().name):'Everyone');$('gsw').classList.toggle('dotted',myGroups().some(g=>g.asks?.length));if($('switchDlg').open)put($('swList'),switchList());put($('lead'),lead());
 const nu=myNudge();
 $('nudge').hidden=!nu;$('nudge').classList.toggle('bad',!!nu?.cheat);if(nu)$('nudgeText').textContent=name(nu.from)+': '+nu.text;
 for(const s of document.querySelectorAll('[data-view]'))s.hidden=s.dataset.view!==view;
 for(const b of document.querySelectorAll('[data-go]'))b.dataset.go===view?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');
 if(view==='today'){$('board').className=people.size>2?'many':'';put($('diet'),dietBar());put($('startNote'),startNote());$('startNote').hidden=!startNote();put($('board'),board());put($('moves'),moves());put($('week'),week());$('week').hidden=!week();const l=sorted().filter(x=>x[1].date===iso()&&inScope(x[1]));put($('todayFeed'),l.length?'<div class="thumbs">'+l.map(([k,x])=>`<button class="${col(x.pid)}" data-see="${esc(k)}" aria-label="${what(x)} from ${esc(name(x.pid))}">${pic(x)}<span>${what(x)}</span></button>`).join('')+'</div>':'<p class="none">Nothing yet today. First one to post sets the pace.</p>')}
 if(view==='group')put($('groupView'),groupView());
 if(view==='feed')put($('allFeed'),feed().map(card).join('')||'<p class="none" style="padding-inline:16px">Nothing here yet. Tap Post to add the first one.</p>');
 if(view==='history')put($('grid'),live().map(([p])=>{let c='';for(let i=-34;i<=0;i++){const d=iso(i),s=status(p,d);c+=`<button data-day="${d}" data-who="${esc(p)}" ${s.of?'':'disabled'} class="${s.full?'full':!s.of?'no':''}${miss(p,d)?' ch':kept(p,d)?' kp':''}" style="--p:${s.of?Math.round(s.got/s.of*100):0}%" aria-label="${esc(name(p))}, ${esc(nice(d))}: ${s.got} of ${s.of} done${miss(p,d)?', bad day':kept(p,d)?', habits kept':''}">${parse(d).getDate()}</button>`}return`<div class="${col(p)} stack"><h3 style="font-size:24px">${esc(name(p))}, ${streak(p)}-day streak</h3><div class="cells">${c}</div></div>`}).join(''));
 if($('dayview').open)drawDay();
 if($('weigh').open)drawWeigh();if($('talk').open)drawTalk();if($('settings').open)drawSet();
}

let dayOn=null,dayWho=null;
function drawDay(){const d=dayOn,ps=live().map(x=>x[0]).filter(p=>joined(p)<=d).sort((a,b)=>(b===dayWho)-(a===dayWho)),first=live().map(x=>joined(x[0])).sort()[0];
 $('dayTitle').textContent=nice(d);$('dayPrev').disabled=d<=first||d<=iso(-34);$('dayNext').disabled=d>=iso();
 put($('dayBody'),ps.map(p=>{const s=status(p,d),l=sorted().filter(x=>x[1].pid===p&&x[1].date===d).reverse(),tile=([k,x])=>`<button data-see="${esc(k)}" aria-label="${what(x)}. Open in feed">${pic(x)}<span>${what(x)}</span></button>`;
  const slots=ALL.map(k=>l.filter(([,x])=>k==='workout'?x.kind==='workout':x.kind==='meal'&&x.slot===k).map(tile).join('')||(s.has.has(k)?'':`<div>No ${k}${d===iso()?' yet':''}</div>`)).join(''),extra=l.filter(([,x])=>x.kind==='snack'||x.kind==='meal'&&!SLOTS.includes(x.slot)).map(tile).join('');
  return`<section class="${col(p)}"><h3>${esc(name(p))}</h3><p class="dim">Workout ${s.workout}/1, meals ${s.meal}/3${+weights.get(p+'_'+d)?.lb>0?`, ${r1(+weights.get(p+'_'+d).lb)} lb`:weights.has(p+'_'+d)?', weighed in ✓':''}</p>${offLine(p,d)}${p===me&&notes.get(p+'_'+d)?.text?`<p class="mynote"><b>Your private note:</b> ${esc(notes.get(p+'_'+d).text)}</p>`:''}${l.filter(([,x])=>x.caption).map(([,x])=>`<p style="overflow-wrap:anywhere;white-space:pre-line"><b>${what(x)}:</b> ${esc(x.caption)}</p>`).join('')}<div class="slots">${slots+extra}</div></section>`}).join('')||'<p class="none">Nobody was on the board yet.</p>')}
$('dayPrev').onclick=()=>{dayOn=iso(-1,parse(dayOn));drawDay();$('dayview').scrollTop=0};$('dayNext').onclick=()=>{dayOn=iso(1,parse(dayOn));drawDay();$('dayview').scrollTop=0};

/* composer */
const kind=()=>document.querySelector('[name=kind]:checked').value;
const setKind=k=>{(document.getElementById('k-'+k)||$('k-breakfast')).checked=true;kindUI()};
const postDay=()=>iso(+document.querySelector('[name=day]:checked').value);
function kindUI(){const k=kind(),w=k==='workout';$('typeWrap').hidden=!w;$('capWrap').hidden=false;$('capText').textContent=w?'What did you do?':'What did you have?';$('caption').placeholder=w?'3 mile run, or type out your CrossFit workout':k==='snack'?'Protein bar, handful of almonds':'Eggs, sausage and fruit';$('pick').classList.add('short');$('postTitle').textContent='Post '+k;$('pickText').textContent=w?'Add a screenshot or photo, or just type it below':'Add a photo, or just type it below';if(!busy)$('send').textContent='Post '+k+(postDay()===iso()?'':' for yesterday');sendUI()}
function sendUI(){$('send').disabled=busy||!(photo||$('caption').value.trim())}
function dayUI(){const a=status(me,postDay()).has;for(const e of document.querySelectorAll('[name=kind]')){const l=e.nextElementSibling;l.textContent=cap(e.value);if(a.has(e.value)){const m=document.createElement('small');m.textContent='Already added';l.append(m)}}kindUI()}
$('caption').oninput=sendUI;for(const e of document.querySelectorAll('[name=day]'))e.onchange=dayUI;
for(const e of document.querySelectorAll('[name=kind]'))e.onchange=kindUI;
const nextMeal=(h,d=iso())=>{const i=h<11?0:h<16?1:2,a=status(me,d).has;return[SLOTS[i],...SLOTS.slice(i+1),...SLOTS.slice(0,i)].find(k=>!a.has(k))||SLOTS[i]};
function photoUI(){$('pickImg').hidden=!photo;$('pickText').hidden=!!photo;photo?$('pickImg').src=photo:$('pickImg').removeAttribute('src');$('retake').textContent=photo?'Retake':'Open camera';sendUI()}
/* the camera must be opened in the same tap, so nothing here waits */
function compose(k,day=0){$('d-'+(day?1:0)).checked=true;if(k==='meal')k=nextMeal(day?0:new Date().getHours(),iso(day));setKind(k);dayUI();$('caption').value='';$('wtype').value='';photo=null;photoUI();$('post').showModal();$('post').scrollTop=0;if(!day&&SLOTS.includes(k))$('cam').click()}
async function shrink(f){const u=URL.createObjectURL(f);try{const i=new Image;i.src=u;await i.decode();const r=Math.min(1,1400/Math.max(i.naturalWidth,i.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(i.naturalWidth*r);c.height=Math.round(i.naturalHeight*r);c.getContext('2d').drawImage(i,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.8)}finally{URL.revokeObjectURL(u)}}
const toBlob=s=>new Blob([Uint8Array.from(atob(s.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/jpeg'});
for(const f of ['cam','lib'])$(f).onchange=async e=>{const x=e.target.files[0];if(!x)return;$('pickText').textContent='Loading photo…';$('send').disabled=true;try{photo=await shrink(x)}catch{toast("That photo couldn't be read. Try another one.")}e.target.value='';kindUI();photoUI()};
$('library').onclick=()=>$('lib').click();
$('postForm').onsubmit=async e=>{e.preventDefault();if(busy||!photo&&!$('caption').value.trim())return;busy=true;$('send').disabled=true;$('send').textContent='Posting…';
 try{if(photo&&!assets)throw{code:'invalid_argument'};const ph=photo?(await assets.upload(toBlob(photo))).id:'',x={pid:me,...(kind()==='workout'?{kind:'workout',type:$('wtype').value,caption:$('caption').value.trim()}:kind()==='snack'?{kind:'snack',caption:$('caption').value.trim()}:{kind:'meal',slot:kind(),caption:$('caption').value.trim()}),photo:ph,date:postDay(),at:new Date().toISOString(),props:{}},k=id();
  await save('posts/'+k,r=>r.set(x));posts.set(k,x);$('post').close();photo=null;draw();toast(what(x)+' posted.');guess(k,x);await syncDay(x.date);draw()
 }catch(err){fail(err)}finally{busy=false;kindUI();photoUI()}};
async function react(k,e,only){const[c,i]=k.includes('/')?k.split('/'):['posts',k],m={posts,checks,cheats,weights}[c],x=m.get(i);if(!x)return;const was=rx(x,me);if(only&&was)return;const v=was===e?false:e;rxOpen='';m.set(i,{...x,props:{...x.props,[me]:v}});draw();try{await save(c+'/'+i,r=>r.update({props:{[me]:v}}))}catch(err){m.set(i,x);draw();fail(err)}}
let tap={};
$('allFeed').addEventListener('click',e=>{const s=e.target.closest('[data-shot]');if(!s)return;const k=s.dataset.shot,n=Date.now();if(tap.k===k&&n-tap.t<350){tap={};react(k,'💪',true);const f=document.querySelector(`[data-shot="${CSS.escape(k)}"]`);f.classList.remove('pop');void f.offsetWidth;f.classList.add('pop');setTimeout(()=>f.classList.remove('pop'),850)}else tap={k,t:n}});

/* for other people the server says yes or no. For yourself it gives the level: me, group or all */
const lvl=k=>mine.get(me)?.levels?.[k]||(k==='posts'?'group':'me'),shares=(p,k)=>p===me?lvl(k)!=='me':profile.get(p)?.share?.[k]===true;
const LVW={me:'Only me',group:'My groups',all:'Everyone'};
function visUI(){const p=document.querySelector('[name=pub]:checked')?.value==='1';for(const e of document.querySelectorAll('[data-lv]')){e.options[2].disabled=!p;if(!p&&e.value==='all')e.value='group'}}
function openVis(){const m=mine.get(me)||{};for(const e of document.querySelectorAll('[name=pub]'))e.checked=(m.chose||m.pub)?(e.value==='1')===!!m.pub:false;for(const e of document.querySelectorAll('[data-lv]')){e.options[2].disabled=false;e.value=lvl(e.dataset.lv)}visUI();$('visDlg').showModal();$('visDlg').scrollTop=0;$('visT').focus()}
for(const e of document.querySelectorAll('[name=pub]'))e.onchange=visUI;
$('visForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{const pub=document.querySelector('[name=pub]:checked').value==='1',share=Object.fromEntries([...document.querySelectorAll('[data-lv]')].map(x=>[x.dataset.lv,x.value]));
 /* what you hide is hidden before you go public */
 await save('profile/'+me,r=>r.set({pid:me,share}));await acct({pub,chose:true});$('visDlg').close();toast(pub?'Saved. You show on the main page.':'Saved. Only your groups see you.')}catch(err){fail(err)}finally{busy=false}};

/* calories and protein: optional, and only a best guess */
const tracking=()=>!!diet.get(me)?.on;
const eats=(d,p=me)=>[...posts].filter(([,x])=>x.pid===p&&x.date===d&&x.kind!=='workout').sort((a,b)=>String(a[1].at).localeCompare(String(b[1].at)));
function totals(d,p=me){const f=food.get(p+'_'+d)?.items||{},t={cal:0,pro:0};for(const[k]of eats(d,p))if(f[k]){t.cal+=+f[k].cal||0;t.pro+=+f[k].pro||0}return t}
function dietBar(){if(!tracking())return'';const g=diet.get(me),t=totals(iso()),n=x=>Math.round(x).toLocaleString(),f=food.get(me+'_'+iso())?.items||{},l=eats(iso());
 const row=(label,v,goal,u)=>`<div><span class="dl">${label}</span><b><span class="big">${n(v)}</span>${u}</b>${goal?`<span class="dm"><i style="width:${Math.min(100,v/goal*100)}%"></i></span><small>${v<=goal?n(goal-v)+u+' left':n(v-goal)+u+' over'} of ${n(goal)}${u}</small>`:''}</div>`;
 return`<section class="fcard" aria-label="Your food today"><header><h3>Food today</h3><small>${{me:'Only you see this',group:'Your groups see this',all:'Anyone who can see you sees this'}[lvl('food')]}</small><button data-diet>Edit</button></header><div class="two">${row('Calories',t.cal,g.cal,'')}${row('Protein',t.pro,g.pro,'g')}</div>${l.length?`<ul>${l.map(([k,x])=>`<li><span><b>${esc(what(x))}</b>${x.caption?' '+esc(x.caption.length>60?x.caption.slice(0,60)+'…':x.caption):''}</span><span>${f[k]?`${n(+f[k].cal||0)} cal, ${n(+f[k].pro||0)}g`:'No numbers yet'}</span></li>`).join('')}</ul>`:'<p class="dim">Nothing logged yet today.</p>'}</section>`}
const setFood=(d,fn)=>save('food/'+me+'_'+d,async r=>{const items={...food.get(me+'_'+d)?.items};fn(items);const x={pid:me,date:d,items,at:new Date().toISOString()};await r.set(x);food.set(me+'_'+d,x)});
async function guess(k,x){if(!tracking()||x.kind==='workout')return;try{const g=await window.keeper.api('/estimate',{method:'POST',body:{what:what(x),text:x.caption||'',photo:x.photo||''}});await setFood(x.date,i=>i[k]={cal:g.cal,pro:g.pro});draw();if($('dietDlg').open)drawFood();toast(`About ${g.cal} calories, ${g.pro}g protein.`)}catch(e){toast(e?.say||"Couldn't guess that one. Tap your totals to type it in.")}}
function drawFood(){const f=food.get(me+'_'+iso())?.items||{},l=eats(iso());put($('foodRows'),tracking()?l.map(([k,x])=>`<div class="frow"><p><b>${esc(what(x))}</b>${x.caption?' '+esc(x.caption.slice(0,80)):''}</p><label>Calories<input data-f="${esc(k)}" data-n="cal" type="number" inputmode="numeric" min="0" max="5000" value="${f[k]?+f[k].cal:''}"></label><label>Protein<input data-f="${esc(k)}" data-n="pro" type="number" inputmode="numeric" min="0" max="400" value="${f[k]?+f[k].pro:''}"></label>${f[k]?'':`<button type="button" data-guess="${esc(k)}">Guess for me</button>`}</div>`).join('')||'<p class="dim">Meals and snacks you log today will show up here.</p>':'')}
function openDiet(){const g=diet.get(me)||{};$('gCal').value=g.cal||'';$('gPro').value=g.pro||'';$('dietOff').hidden=!tracking();$('foodRows')._h=null;drawFood();$('dietDlg').showModal()}
$('dietForm').noValidate=true;
$('dietForm').onsubmit=async e=>{e.preventDefault();if(busy)return;const cal=Math.round(+$('gCal').value||0),pro=Math.round(+$('gPro').value||0);
 if(cal&&cal<1200)return toast("That's too low to set here. Talk to a doctor or dietitian before going under 1,200.");if(cal>6000||pro>400||pro<0)return toast('Check those numbers.');busy=true;
 try{const x={pid:me,cal,pro,on:true,at:new Date().toISOString()};await save('diet/'+me,r=>r.set(x));diet.set(me,x);const inputs=[...document.querySelectorAll('[data-f]')];
  if(inputs.length)await setFood(iso(),i=>{for(const n of inputs){const k=n.dataset.f;if(n.value==='')continue;i[k]={cal:0,pro:0,...i[k],[n.dataset.n]:Math.min(n.dataset.n==='cal'?5000:400,Math.max(0,Math.round(+n.value||0)))}}});
  $('dietDlg').close();draw();toast('Saved. Your food card is on the Today screen.')}catch(err){fail(err)}finally{busy=false}};
$('dietOff').onclick=async()=>{try{const x={...diet.get(me),on:false};await save('diet/'+me,r=>r.set(x));diet.set(me,x);$('dietDlg').close();draw();toast('Food tracking is off.')}catch(err){fail(err)}};

/* weight chart */
function drawWeigh(){const p=wWho,l=lbs(p);$('weighTitle').textContent=p===me?'Your weight':name(p)+"'s weight";
 if(!l.length)return put($('wChart'),'<p class="dim">No weigh-ins yet. The trend starts with the second one.</p>');
 const d=dots(l,480,170,12),v=l.map(x=>+x.lb),wk=l.filter(x=>x.date>iso(-7)),avg=wk.length?r1(wk.reduce((a,x)=>a+ +x.lb,0)/wk.length):null;
 put($('wChart'),`<div class="stack ${col(p)}"><div class="stats"><div><span class="big">${r1(v.at(-1))}</span>${esc(nice(l.at(-1).date))}</div><div><span class="big">${avg??'–'}</span>7-day average</div><div><span class="big">${r1(Math.min(...v))}</span>Lowest</div></div>${l.length>1?`<div><svg viewBox="0 0 480 170" role="img" aria-label="${esc(change(l))}"><polyline points="${d.map(x=>x.join()).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>${d.slice(-60).map(x=>`<circle cx="${x[0]}" cy="${x[1]}" r="6" fill="var(--c)" stroke="var(--ink)" stroke-width="2"/>`).join('')}</svg><div class="ends dim"><span>${esc(short(l[0].date))}: ${r1(v[0])} lb</span><span>${esc(short(l.at(-1).date))}: ${r1(v.at(-1))} lb</span></div></div><p><b>${esc(change(l))}</b></p>`:'<p class="dim">The trend line starts with the next weigh-in.</p>'}</div>`)}
function openWeigh(p){wWho=p;drawWeigh();$('weigh').showModal()}

/* the morning check-in, all on one screen: weight, a private note, then yesterday's habits */
let backToCheck=false,askedAt=0;
const yday=()=>iso(-1);
function drawCheck(){const d=yday(),on=counts(me,d),h=new Date().getHours();$('ckHi').textContent=(h<12?'Good morning, ':h<17?'Good afternoon, ':'Good evening, ')+name(me);$('ckB').hidden=!on;tick('ckW1',1,weights.has(me+'_'+iso()));tick('ckB1',2,answered(me,d));$('ckWho').textContent={me:'Only you see the number. Everyone else just sees that you weighed in.',group:'Your groups can see this number.',all:'Anyone who can see you sees this number.'}[lvl('weight')];
 $('ckSave').textContent=on&&!answered(me,d)?'Save weight and notes only':'Save';if(!on)return;
 const all=habitsOf(me).filter(h=>!h.gone&&h.on),g=all.filter(h=>h.rem).map(h=>h.t),s=status(me,d),gone=[!s.workout&&['workout','a workout'],s.meal<3&&['meal','a meal']].filter(Boolean);
 put($('ckHabits'),g.length?`<ol class="ckl">${g.map(t=>`<li>${habit(t)}</li>`).join('')}</ol>`:all.length?'<p>Your habits are hidden from this reminder. Change that in Settings.</p>':'<p>You haven\'t picked your habits yet.</p><button type="button" data-goals style="margin-top:10px">Pick my habits</button>');
 put($('ckAdd'),gone.length?`<div class="row"><span class="dim grow">Forgot to log?</span>${gone.map(([k,t])=>`<button type="button" data-late="${k}">Add ${t}</button>`).join('')}</div>`:'');
 for(const b of document.querySelectorAll('[data-answer]'))b.setAttribute('aria-pressed',b.dataset.answer==='yes'?kept(me,d):miss(me,d))}
const tick=(i,n,y)=>{$(i).textContent=y?'✓':n;$(i).className=y?'y':''};
function openCheck(){askedAt=Date.now();$('ckW').value=weights.get(me+'_'+iso())?.lb||'';$('ckN').value=notes.get(me+'_'+yday())?.text||'';drawCheck();$('check').showModal();$('check').scrollTop=0;$('ckHi').focus()}
/* returns false if the weight doesn't make sense */
async function saveNotes(){const raw=$('ckW').value.trim(),n=r1(parseFloat(raw.replace(',','.'))),t=$('ckN').value.trim(),now=new Date().toISOString(),k=me+'_'+iso(),q=me+'_'+yday();
 if(raw&&!(n>=50&&n<=800)){toast('Enter a weight in pounds, like 182.4.');return false}
 if(raw&&weights.get(k)?.lb!==n){const x={pid:me,date:iso(),lb:n,at:now};await save('weights/'+k,r=>r.set(x));weights.set(k,x)}
 if(t!==(notes.get(q)?.text||'')){if(t){const x={pid:me,date:yday(),text:t,at:now};await save('notes/'+q,r=>r.set(x));notes.set(q,x)}else{await save('notes/'+q,r=>r.delete());notes.delete(q)}}
 return true}
$('ckForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{if(await saveNotes()){$('check').close();draw();toast('Saved.')}}catch(err){fail(err)}finally{busy=false}};
async function answer(yes){if(busy)return;busy=true;const d=yday(),k=me+'_'+d,x={pid:me,date:d,at:new Date().toISOString()};
 try{if(!await saveNotes())return;
  if(yes){if(miss(me,d)){await save('cheats/'+k,r=>r.delete());cheats.delete(k)}if(!checks.has(k)){await save('checks/'+k,r=>r.set({...x,kept:true}));checks.set(k,{...x,kept:true})}}
  else if(!miss(me,d)){await save('cheats/'+k,r=>r.set(x));cheats.set(k,x);if(checks.has(k)){await save('checks/'+k,r=>r.delete());checks.delete(k)}
   for(const p of matesOf())await save('nudges/'+p+'_'+k,r=>r.set({from:me,to:p,text:'Had a bad day yesterday. Starting fresh today.',at:x.at,seen:false,cheat:true})).catch(console.warn)}
  $('check').close();draw();const n=streak(me);toast(yes?`Streak continued: ${n} ${n===1?'day':'days'}.`:'Logged. Today is a fresh start.')
 }catch(err){fail(err)}finally{busy=false}}
$('post').addEventListener('close',()=>{if(backToCheck){backToCheck=false;openCheck()}});
$('goalsBox').addEventListener('close',()=>{if(backToCheck){backToCheck=false;openCheck()}else maybeAsk()});
/* pops up by itself when there's something to answer, and in the morning when there's no weight yet */
function maybeAsk(){if(!me||document.hidden||document.querySelector('dialog[open]'))return;if(!aims.has(me)&&!store.get('bk-aim')){store.set('bk-aim','asked');return openAim()}if(Date.now()-askedAt<18e5)return;if(pending(me).length||new Date().getHours()<12&&!weights.has(me+'_'+iso()))openCheck()}
$('gear').addEventListener('click',()=>{$('dietBtn').textContent=tracking()?'Edit my goals or turn it off':'Turn on food tracking';const l=[...notes.values()].filter(x=>x.text).sort((a,b)=>b.date.localeCompare(a.date));put($('noteList'),l.map(x=>`<p class="mynote"><b>${esc(nice(x.date))}</b><br>${esc(x.text)}</p>`).join('')||'<p>No notes yet. You can add one at your morning check-in.</p>')});
/* habits: each can show in the morning reminder, be paused, or be archived */
const habitsOf=p=>{const g=goals.get(p);return Array.isArray(g?.habits)?g.habits:goalsOf(p).map((t,i)=>({id:'old'+String(i).padStart(4,'0'),t,rem:true,on:true}))};
async function saveHabits(l){const x={pid:me,habits:l,items:l.filter(h=>h.on&&!h.gone).map(h=>h.t),at:new Date().toISOString()};await save('goals/'+me,r=>r.set(x));goals.set(me,x);draw()}
let hab=[];
const readHab=()=>{for(const t of document.querySelectorAll('[data-hi]'))hab.find(h=>h.id===t.dataset.hi).t=t.value.trim()};
function drawHab(){const a=hab.filter(h=>!h.gone),o=hab.filter(h=>h.gone);$('habRows').innerHTML=a.map((h,i)=>`<div class="habrow"><label>Habit ${i+1}<textarea data-hi="${esc(h.id)}" maxlength="240">${esc(h.t)}</textarea></label><div class="row"><span class="grow dim">${h.on?'':'Paused'}</span><button type="button" data-arch="${esc(h.id)}">${h.fresh?'Remove':'Archive'}</button></div></div>`).join('')||'<p class="dim">No habits yet.</p>';
 $('habAdd').hidden=a.length>=5;$('habOld').hidden=!o.length;$('habOldList').innerHTML=o.map(h=>`<div class="row"><span class="grow">${habit(h.t)}</span><button type="button" data-back="${esc(h.id)}">Bring back</button></div>`).join('')}
const freshHab=()=>({id:'h'+id(),t:'',rem:true,on:true,fresh:true});
function openGoals(){hab=habitsOf(me).map(h=>({...h}));if(!hab.some(h=>!h.gone))hab.push(freshHab());drawHab();$('goalsBox').showModal();$('goalsBox').scrollTop=0}
$('habAdd').onclick=()=>{readHab();hab.push(freshHab());drawHab();[...document.querySelectorAll('[data-hi]')].at(-1)?.focus()};
$('goalsBox').addEventListener('click',e=>{const d=e.target.closest('button')?.dataset||{};if(!d.arch&&!d.back)return;readHab();const h=hab.find(x=>x.id===(d.arch||d.back));
 if(d.arch){if(h.fresh||!h.t)hab=hab.filter(x=>x!==h);else h.gone=true}else{if(hab.filter(x=>!x.gone).length>=5)return toast('Five at most. Archive one first.');delete h.gone;h.on=true}drawHab()});
$('goalsForm').onsubmit=async e=>{e.preventDefault();readHab();const old=habitsOf(me),l=hab.map(({fresh,...h})=>h.t?h:{...old.find(o=>o.id===h.id),gone:true}).filter(h=>h.t);try{await saveHabits(l);$('goalsBox').close();toast('Habits saved.')}catch(err){fail(err)}};
const acct=async x=>{await window.keeper.api('/me',{method:'POST',body:x});await window.keeper.load()};
function drawSet(){const m=mine.get(me)||{},l=habitsOf(me).filter(h=>!h.gone),tz=Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g,' ');
 put($('setHabits'),l.map(h=>`<div class="habset"><p>${habit(h.t)}</p><label class="sw"><span>Show in morning reminder</span><input type="checkbox" role="switch" data-hab-rem="${esc(h.id)}" ${h.rem?'checked':''} ${h.on?'':'disabled'}></label><label class="sw"><span>${h.on?'Active':'Paused'}</span><input type="checkbox" role="switch" data-hab-on="${esc(h.id)}" ${h.on?'checked':''}></label></div>`).join('')||'<p class="dim">No habits yet.</p>');
 if(document.activeElement!==$('myEmail'))$('myEmail').value=m.email||'';$('remTime').value=m.rem?.time||'07:00';$('remMail').checked=!!m.email&&m.rem?.email===true;
 $('remState').textContent=`Times are for where you are (${tz}).`+(!m.mail?" Email isn't switched on for the app yet, so it comes as a phone alert.":!m.email?' Add your email below to get it by email.':'');
 put($('visNow'),`<p>${m.pub?'<b>Everyone</b> on the app can see you.':'<b>Only your groups</b> can see you.'}</p><ul class="vnow">${[['posts','Posts'],['weight','Weight number'],['habits','Habits'],['goal','Goal'],['plan','Weekly plan'],['food','Calories and protein']].map(([k,t])=>`<li><span>${t}</span><span>${LVW[lvl(k)]}</span></li>`).join('')}</ul>`)}
$('gear').addEventListener('click',drawSet);
document.addEventListener('change',async e=>{const t=e.target,d=t.dataset||{};try{
 if(d.habRem||d.habOn){const k=d.habRem||d.habOn;await saveHabits(habitsOf(me).map(h=>h.id===k?{...h,[d.habRem?'rem':'on']:t.checked}:h));drawSet();toast('Saved.')}
 else if(t.id==='remTime'||t.id==='remMail'){if(t.id==='remMail'&&t.checked&&!mine.get(me)?.email){t.checked=false;return toast('Add your email first.')}await acct({rem:{time:$('remTime').value,email:t.id==='remMail'?t.checked:mine.get(me)?.rem?.email??null}});toast('Saved.')}
}catch(err){drawSetAgain();fail(err)}});
const drawSetAgain=()=>{$('setHabits')._h=null;drawSet()};
$('emailSet').onsubmit=async e=>{e.preventDefault();try{$('myEmail').blur();await acct({email:$('myEmail').value.trim()});toast('Email saved.')}catch(err){fail(err)}};
/* groups, invites, comments and profiles */
const call=async(path,body)=>{const o=await window.keeper.api(path,{method:'POST',body});await window.keeper.load();return o};
function showGroup(g){gid=g;store.set('bk-last-'+me,g);here.set(g);scrollTo(0,0);draw()}
function drawHome(){const h=homeOf();$('homeSel').innerHTML='<option value="last">The last one I had open</option><option value="all">Everyone</option>'+myGroups().map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');$('homeSel').value=h==='last'||h==='all'||groups.has(h)?h:'last'}
$('homeSel').onchange=()=>{store.set('bk-home-'+me,$('homeSel').value);toast('Saved. Keeper opens there after it\'s been closed.')};
let findT,findN=0;
async function find(){const n=++findN;try{const{found}=await window.keeper.api('/group/find',{method:'POST',body:{q:$('fdIn').value}});if(n!==findN)return;put($('fdList'),found.map(g=>`<div class="ginv"><span><b>${esc(g.name)}</b><small>Run by ${esc(g.admin)}, ${g.size} ${g.size===1?'person':'people'}</small></span>${g.asked?`<button data-unask="${esc(g.id)}">Asked. Cancel</button>`:`<button class="go" data-ask="${esc(g.id)}">Ask to join</button>`}</div>`).join('')||'<p class="dim">No other groups found.</p>')}catch(e){fail(e)}}
function openFind(){$('fdIn').value='';put($('fdList'),'<p class="dim">Looking…</p>');$('findDlg').showModal();$('fdT').focus();find()}
$('fdIn').oninput=()=>{clearTimeout(findT);findT=setTimeout(find,300)};
window.keeper.show=g=>{showGroup(g);view='group';draw()};
$('visDlg').addEventListener('close',()=>{if(mine.get(me)?.chose)nextAsk()});
let sureFn=null;function sure(t,p,yes,fn){$('sureT').textContent=t;$('sureP').textContent=p;$('sureYes').textContent=yes;sureFn=fn;$('sure').showModal();$('sureT').focus()}
$('sureYes').onclick=async()=>{if(busy)return;busy=true;try{await sureFn();$('sure').close();toast('Done.')}catch(err){fail(err)}finally{busy=false}};
let gOn=null,gPhoto='',gNew=null;
function openGroup(g){gOn=g;gPhoto=g?.photo||'';gNew=null;$('gdTitle').textContent=g?'Edit group':'New group';$('gdName').value=g?.given||'';$('gdFind').checked=!g?.hide;$('gdRules').value=g?.rules||'';$('gdPrizes').value=g?.prizes||'';$('gdPic').innerHTML=gpic(g||{name:'+'});$('gdAdd').hidden=!!g;$('gdEmail').value='';$('gdGo').textContent=g?'Save':'Start the group';$('groupDlg').showModal()}
$('gdPick').onclick=()=>$('gdFile').click();
$('gdFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{gNew=await shrink(f);$('gdPic').innerHTML=`<img src="${gNew}" alt="New group photo">`}catch{toast("That photo couldn't be read. Try another one.")}};
$('groupForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{if(gNew)gPhoto=(await assets.upload(toBlob(gNew))).id;const x={name:$('gdName').value.trim(),rules:$('gdRules').value.trim(),prizes:$('gdPrizes').value.trim(),photo:gPhoto,hide:!$('gdFind').checked};
 if(gOn)await call('/group/edit',{gid:gOn.id,...x});else{const to=$('gdEmail').value.trim();showGroup((await call('/group',x)).id);view='group';draw();if(to){$('groupDlg').close();return invited(await call('/invite',{gid,email:to}))}}$('groupDlg').close();toast(gOn?'Group saved.':'Group started. Now add people.')}catch(err){fail(err)}finally{busy=false}};
function openInvite(){$('invTitle').textContent='Add to '+group().name;$('invEmail').value='';const k=matesOf().filter(p=>!group().members.includes(p));put($('invKnown'),k.length?`<b>Already on the app</b>${k.map(p=>`<div class="ginv"><span><b>${esc(name(p))}</b></span><button type="button" data-known="${esc(p)}">Invite</button></div>`).join('')}`:'');$('invKnown').hidden=!k.length;$('inviteForm').hidden=false;$('invDone').hidden=true;$('inviteDlg').showModal()}
function invited(o){const t=`Join me on Brother's Keeper: ${o.link}`;$('inviteForm').hidden=true;$('invDone').hidden=false;$('invDoneT').textContent=o.sent?'Invite sent':'Invite ready';$('invWhy').textContent=o.sent?`We emailed ${o.email} a link to create a profile and join. You can send it yourself too.`:`Email isn't switched on yet, so send this link to ${o.email} yourself. It lets them create a profile and join.`;$('invLink').textContent=o.link;$('invText').href='sms:?&body='+encodeURIComponent(t);if(!$('inviteDlg').open)$('inviteDlg').showModal();$('invDoneT').focus()}
$('inviteForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{invited(await call('/invite',{gid:group().id,email:$('invEmail').value}))}catch(err){fail(err)}finally{busy=false}};
$('invMore').onclick=openInviteAgain;function openInviteAgain(){$('inviteDlg').close();openInvite()}
$('invCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('invLink').textContent);toast('Link copied.')}catch{toast('Press and hold the link to copy it.')}};
$('jdForm').onsubmit=async e=>{e.preventDefault();const t=/join=([\w-]{20,60})/.exec($('jdLink').value)?.[1];if(!t)return toast("That doesn't look like an invite link.");$('joinDlg').close();await window.keeper.join(t)};
let talkK='';
const talkOf=k=>{const[c,i]=k.includes('/')?k.split('/'):['posts',k];return[c,i,{posts,checks,cheats,weights}[c].get(i)]};
const talkAt=()=>{const[c,i,x]=talkOf(talkK);return{on:c+'/'+i,pid:x?.pid,date:x?.date}};
function drawTalk(){const x=talkOf(talkK)[2];put($('talkList'),talkOn(talkK).map(c=>said(c,true,x?.pid)).join('')||'<p class="dim">No comments yet.</p>')}
function openTalk(k){talkK=k;$('talkIn').value='';drawTalk();$('talk').showModal();$('talkTitle').focus()}
$('talkForm').onsubmit=async e=>{e.preventDefault();const t=$('talkIn').value.trim();if(!t||busy)return;busy=true;try{await call('/comment',{...talkAt(),text:t});$('talkIn').value='';toast('Comment posted.')}catch(err){fail(err)}finally{busy=false}};
function openProf(p){if(!people.has(p))return;$('profBody').innerHTML=side(p).replace(' id="c-',' data-c="');$('prof').showModal()}
function openAim(){$('aimIn').value=aims.get(me)?.text||'';$('aimDlg').showModal()}
$('aimForm').onsubmit=async e=>{e.preventDefault();const t=$('aimIn').value.trim();try{const x={pid:me,text:t,at:new Date().toISOString()};await save('aims/'+me,r=>t?r.set(x):r.delete());t?aims.set(me,x):aims.delete(me);draw();$('aimDlg').close();toast(t?'Goal saved. Go get it.':'Goal cleared.')}catch(err){fail(err)}};
$('aimDlg').addEventListener('close',()=>maybeAsk());
function openPlan(){for(const k of['crossfit','cardio','recovery'])$('pl-'+k).value=plans.get(me)?.[k]??0;$('plan').showModal()}
$('planForm').onsubmit=async e=>{e.preventDefault();const x={pid:me,at:new Date().toISOString()};for(const k of['crossfit','cardio','recovery'])x[k]=Math.min(7,Math.max(0,Math.round(+$('pl-'+k).value||0)));try{await save('plans/'+me,r=>r.set(x));plans.set(me,x);$('plan').close();draw();toast('Plan saved.')}catch(err){fail(err)}};
/* change anything about your own post except its day */
let woNew=null;
const woUI=()=>{const w=$('woKind').value==='workout';$('woTypeWrap').hidden=!w;$('woWhat').textContent=w?'What did you do?':'What did you have?'};
$('woKind').onchange=woUI;
function openWo(k){const x=posts.get(k);if(!x||x.pid!==me)return;woOn=k;woNew=null;$('woKind').value=x.kind==='meal'?SLOTS.includes(x.slot)?x.slot:'breakfast':x.kind;$('woType').value=Object.hasOwn(TYPE,x.type||'')?x.type:'';$('woText').value=x.caption||'';const b=blob(x);$('woImg').hidden=!b;b?$('woImg').src=b:$('woImg').removeAttribute('src');$('woPick').textContent=b?'Change the photo':'Add a photo';woUI();$('wo').showModal();$('wo').scrollTop=0}
$('woPick').onclick=()=>$('woFile').click();
$('woFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{woNew=await shrink(f);$('woImg').src=woNew;$('woImg').hidden=false;$('woPick').textContent='Change the photo'}catch{toast("That photo couldn't be read. Try another one.")}};
$('woForm').onsubmit=async e=>{e.preventDefault();if(busy)return;const k=woOn,x=posts.get(k),v=$('woKind').value,w=v==='workout',n={kind:w||v==='snack'?v:'meal',slot:SLOTS.includes(v)?v:'',type:w?$('woType').value:'',caption:$('woText').value.trim(),edited:true};
 if(!n.caption&&!x?.photo&&!woNew)return toast('Type something or add a photo. To take it down, use Delete.');busy=true;
 try{if(woNew)n.photo=(await assets.upload(toBlob(woNew))).id;await save('posts/'+k,r=>r.update(n));const old=x.photo;posts.set(k,{...x,...n});$('wo').close();draw();toast('Post updated.');if(n.photo&&old)assets.delete(old).catch(()=>{});await syncDay(x.date);draw()}catch(err){fail(err)}finally{busy=false}};

/* actions */
function poke(to,text=''){pokeTo=to;$('pokeForm').hidden=false;$('pokeSent').hidden=true;$('pokeHow').textContent=people.get(to)?.alerts?'It goes straight to '+name(to)+"'s phone.":name(to)+" hasn't turned on alerts yet. You can text it after.";$('pokeTitle').textContent='Nudge '+name(to);$('pokeText').value=text;put($('lines'),["Where's the workout?",'Show me breakfast','Show me lunch','Show me dinner'].map(t=>`<button type="button" data-line="${esc(t)}">${esc(t)}</button>`).join(''));$('poke').showModal()}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if('close'in d)return b.closest('dialog').close();
 if(d.jump){if(view!=='today'){view='today';history.replaceState(null,'','#today');draw()}}
 if(d.jump)return document.getElementById('c-'+d.jump)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
 if($('prof').open&&b.closest('#prof'))$('prof').close();
 if(d.weight)return openWeigh(d.weight);
 if('checkin'in d)return openCheck();
 if(d.answer)return answer(d.answer==='yes');
 if(d.late){try{if(!await saveNotes())return}catch(err){return fail(err)}$('check').close();compose(d.late,-1);backToCheck=true;return}
 if('goals'in d){if($('settings').open)$('settings').close();const c=$('check').open;if(c){try{if(!await saveNotes())return}catch(err){return fail(err)}$('check').close()}openGoals();backToCheck=c;return}
 if('vis'in d){if($('settings').open)$('settings').close();return openVis()}
 if('aim'in d)return openAim();
 if('plan'in d)return openPlan();
 if(d.wo)return openWo(d.wo);
 if(d.go){view=d.go;history.replaceState(null,'','#'+view);scrollTo(0,0);return draw()}
 if('new'in d)return compose(d.new);
 if(b.id==='add'){const a=status(me,iso());return compose(a.meal>=3&&!a.workout?'workout':'meal')}
 if('cam'in d)return $('cam').click();
 if(d.rx)return react(d.rx,d.e);
 if(d.rxmore){rxOpen=rxOpen===d.rxmore?'':d.rxmore;return draw()}
 if(d.talk)return openTalk(d.talk);
 if(d.unsay)return void call('/comment/delete',{...talkAt(),id:d.unsay}).catch(fail);
 if(d.prof)return openProf(d.prof);
 if('group'in d){$('switchDlg').close();return showGroup(d.group)}
 if('switch'in d){put($('swList'),switchList());drawHome();$('switchDlg').showModal();return $('swT').focus()}
 if(('find'in d||'newgroup'in d||'joinlink'in d)&&$('switchDlg').open)$('switchDlg').close();
 if('find'in d)return openFind();
 if(d.ask)return void call('/group/ask',{gid:d.ask}).then(()=>{find();toast('Asked. You get in when their admin says yes.')}).catch(fail);
 if(d.unask)return void call('/group/unask',{gid:d.unask}).then(find).catch(fail);
 if(d.accept)return void call('/invite/accept',{id:d.accept}).then(o=>{showGroup(o.gid);toast('You joined '+group().name+'.')}).catch(fail);
 if(d.decline)return void call('/invite/decline',{id:d.decline}).then(()=>toast('Invite cleared.')).catch(fail);
 if(d.letin)return void call('/group/letin',{gid:group().id,pid:d.letin}).then(()=>toast(name(d.letin)+' is in.')).catch(fail);
 if(d.turnaway)return void call('/group/turnaway',{gid:group().id,pid:d.turnaway}).then(()=>toast('Request cleared.')).catch(fail);
 if(d.known){b.disabled=true;return void call('/invite/person',{gid:group().id,pid:d.known}).then(o=>{$('inviteDlg').close();toast(`${o.name} will see it in the app${o.pushed?', and got an alert':''}.`)}).catch(e=>{b.disabled=false;fail(e)})}
 if('newgroup'in d)return openGroup(null);
 if('editgroup'in d)return openGroup(group());
 if('joinlink'in d){$('jdLink').value='';return $('joinDlg').showModal()}
 if('invite'in d)return openInvite();
 if(d.resend)return void call('/invite/resend',{id:d.resend}).then(invited).catch(fail);
 if(d.revoke)return void call('/invite/revoke',{id:d.revoke}).then(()=>toast('Invite taken back. That link no longer works.')).catch(fail);
 if(d.kick){const g=group();return sure(`Remove ${name(d.kick)}?`,`${name(d.kick)} won't see ${g.name} anymore. Nothing they logged is deleted.`,'Remove',()=>call('/group/remove',{gid:g.id,pid:d.kick}))}
 if('leave'in d){const g=group(),boss=g.owner===me,next=g.members.find(p=>p!==me&&!people.get(p)?.open);return sure(`Leave ${g.name}?`,(boss?next?`${name(next)} will run it after you. `:'Nobody else has joined, so the group will close. ':'')+'You keep everything you logged.','Leave',()=>call('/group/leave',{gid:g.id}))}
 if(d.day){dayOn=d.day;dayWho=d.who;drawDay();$('dayview').showModal();$('dayview').scrollTop=0;return}
 if(d.see){$('dayview').close();view='feed';history.replaceState(null,'','#feed');draw();return document.getElementById('p-'+d.see)?.scrollIntoView()}
 if('diet'in d){if($('settings').open)$('settings').close();return openDiet()}
 if(d.guess){const x=posts.get(d.guess);b.disabled=true;b.textContent='Guessing…';return x&&guess(d.guess,x).then(()=>{$('foodRows')._h=null;drawFood()})}
 if(d.paid)return void save('paid/'+me,async r=>{const x={pid:me,months:{...paid.get(me)?.months,[d.paid]:true}};await r.set(x);paid.set(me,x);draw();toast('Marked as paid.')}).catch(fail);
 if(d.line)return void($('pokeText').value=d.line);
 if(d.poke)return poke(d.poke);
 try{
 if(d.del){const k=d.del,x=posts.get(k);await save('posts/'+k,r=>r.delete());posts.delete(k);draw();await syncDay(x.date);let undone=false;toast('Post deleted.',async()=>{undone=true;try{await save('posts/'+k,r=>r.set(x));posts.set(k,x);await syncDay(x.date)}catch(err){fail(err)}draw()});
  if(x.photo)setTimeout(()=>{if(!undone)assets?.delete(x.photo).catch(()=>{})},8000)}
 }catch(err){fail(err)}
});
$('pokeForm').onsubmit=async e=>{e.preventDefault();const t=$('pokeText').value.trim();if(!t)return;if(busy)return;busy=true;try{const r=await save('nudges/'+pokeTo+'_'+me,r=>r.set({from:me,to:pokeTo,text:t,at:new Date().toISOString(),seen:false}));if(r?.pushed){$('poke').close();toast('Nudge sent to '+name(pokeTo)+"'s phone.")}else texted(t)}catch(err){fail(err)}finally{busy=false}};
/* no alert could be sent, so offer a normal text. No phone numbers are stored */
function texted(t){const m=t+" (from Brother's Keeper)";$('sentWhy').textContent=name(pokeTo)+" will see it in the app, but his phone didn't get an alert. Text it to reach him now.";$('smsText').textContent=m;$('smsGo').textContent='Text it to '+name(pokeTo);$('smsGo').href='sms:?&body='+encodeURIComponent(m);$('pokeForm').hidden=true;$('pokeSent').hidden=false;$('sentTitle').focus()}
$('smsCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('smsText').textContent);toast('Message copied.')}catch{toast('Press and hold the message to copy it.')}};
$('nudgeOk').onclick=async()=>{const o=myNudge();if(!o)return;const{k,...v}=o,n={...v,seen:true};nudges.set(k,n);draw();try{await save('nudges/'+k,r=>r.set(n))}catch(err){fail(err)}};
$('older').onclick=async()=>{const lo=iso(-WINDOW,parse(floor));try{const s=await db.collection('posts').where('date','>=',lo).where('date','<',floor).get();s.docs.forEach(x=>posts.set(x.id,x.data()));floor=lo;draw();if(!s.size)toast('No older posts in the month before.')}catch(err){fail(err)}};
addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(VIEWS.includes(h)){view=h;draw()}});
let shown=iso();setInterval(()=>{if(shown!==iso()){shown=iso();draw()}},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){draw();maybeAsk()}});

/* start: phone.js logs you in, then hands over the board */
async function start(){
 if(VIEWS.includes(location.hash.slice(1)))view=location.hash.slice(1);
 ({db,assets,uid}=await window.keeper.ready);
 const sub=(q,map,key,min)=>q.onSnapshot(n=>{const seen=new Set(n.docs.map(x=>x.id));for(const[k,v]of map)if(!seen.has(k)&&(!min||v.date>=min))map.delete(k);n.docs.forEach(x=>map.set(x.id,x.data()));loaded[key]=1;if(loaded.people&&loaded.posts&&loaded.checks){$('msg').hidden=true;draw()}});
 sub(db.collection('posts').where('date','>=',floor),posts,'posts',floor);
 for(const[k,m]of Object.entries({groups,calls,mine,comments,names:strangers,people,days,nudges,weights,goals,cheats,plans,checks,notes,food,diet,profile,paid,aims}))sub(db.collection(k),m,k);
 $('testBar').hidden=!TEST;
 nextAsk();
}
/* first: who can see you. Then habits, a goal and the check-in */
function nextAsk(){if(!me||document.querySelector('dialog[open]'))return;
 if(!mine.get(me)?.chose)return openVis();
 if(!habitsOf(me).length&&!store.get('bk-habits')){store.set('bk-habits','asked');openGoals()}else maybeAsk();
}
window.keeper.toast=toast;
start();
}
