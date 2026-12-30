// The board: everything you see and tap. Logins, saving and alerts are in phone.js.
{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const iso=(n=0,b=new Date())=>{const d=new Date(b.getFullYear(),b.getMonth(),b.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const parse=s=>{const[y,m,d]=String(s).split('-').map(Number);return new Date(y,m-1,d)};
const nice=s=>s===iso()?'Today':s===iso(-1)?'Yesterday':parse(s).toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});
const id=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const WINDOW=35,VIEWS=['today','feed','history'];
const KIND={meal:'Meal',workout:'Workout'},SLOTS=['breakfast','lunch','dinner'],ALL=['workout',...SLOTS],cap=x=>x[0].toUpperCase()+x.slice(1);
let db,assets,uid=null,me=null,view='today',photo=null,pokeTo=null,floor=iso(-WINDOW),busy=false;
const people=new Map,posts=new Map,days=new Map,nudges=new Map,loaded={};
const weights=new Map,goals=new Map,cheats=new Map,plans=new Map,checks=new Map,TYPE={crossfit:'CrossFit',cardio:'Run or cardio',recovery:'Recovery day',other:'Other'};
const notes=new Map,food=new Map,diet=new Map,profile=new Map,aims=new Map,paid=new Map;let wWho=null,woOn=null;

/* saving */
const chain={};
const save=(path,fn)=>chain[path]=(chain[path]||Promise.resolve()).catch(()=>{}).then(()=>fn(db.doc(path)));
let toastT;
function toast(t,undo){const e=$('toast');e.textContent=t;if(undo){const b=document.createElement('button');b.textContent='Undo';b.onclick=()=>{e.hidden=true;undo()};e.append(b)}e.hidden=false;try{e.hidePopover();e.showPopover()}catch{}clearTimeout(toastT);toastT=setTimeout(()=>e.hidden=true,undo?7000:4000)}
function fail(e){console.warn(e);toast(e?.say||"That didn't save. Check your connection and try again.")}

/* everyone owes the same four photos a day */
const order=()=>[...people].sort((a,b)=>String(a[1].at).localeCompare(String(b[1].at)));
/* open: a spot kept for someone who hasn't joined yet */
const live=()=>order().filter(x=>!x[1].open);
const col=p=>'c'+Math.max(0,order().findIndex(x=>x[0]===p))%8;
const name=p=>people.get(p)?.name||'Someone';
/* anything counts with a photo, a screenshot or just words */
const SNACKS=2; /* snacks a day before it turns red */
const ok=x=>!!(x.photo||x.caption);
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
function weightBox(p,mine){if(!mine&&priv(p,'weight'))return'';const l=lbs(p),x=l.at(-1);if(!x)return mine?'<button class="wbox" data-checkin><span>Add your weight</span></button>':'<div class="wbox"><span>No weight yet</span></div>';const now=x.date===iso();
 return`<button class="wbox" data-weight="${esc(p)}" aria-label="${esc(name(p))}: ${r1(+x.lb)} pounds, ${esc(nice(x.date))}. See the trend"><span><span class="big">${r1(+x.lb)}<small> lb</small></span><small>${esc(nice(x.date))}</small></span><span>${l.length>1?`<svg viewBox="0 0 140 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${dots(l,140,40,3).map(x=>x.join()).join(' ')}" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><small>${esc(change(l))}</small>`:'<small>The trend starts with the next weigh-in</small>'}</span></button>`}
const habit=s=>{const t=String(s),i=t.indexOf(':');return i>0&&i<30?`<b>${esc(t.slice(0,i))}</b><br>${esc(t.slice(i+1).trim())}`:esc(t)};
const goalsOf=p=>{const g=goals.get(p)?.items;return Array.isArray(g)?g.filter(Boolean).slice(0,5):[]};
const shownH=new Set;
document.addEventListener('toggle',e=>{const k=e.target.dataset?.hab;if(k)e.target.open?shownH.add(k):shownH.delete(k)},true);
function snackBox(p,mine){const n=[...posts.values()].filter(x=>x.pid===p&&x.kind==='snack'&&x.date===iso()&&ok(x)).length,T=mine?'button':'div',left=SNACKS-n;
 return`<${T} class="snk${left<0?' over':''}" ${mine?`data-new="snack" aria-label="Add a snack. ${n} of ${SNACKS} today"`:''}><span>Snacks<small>${!n?'None today':left>0?left+' left today':left===0?'At the limit':-left+' over the limit'}</small></span><span class="big">${n}<small>/${SNACKS}</small></span>${mine?'<span class="plus" aria-hidden="true">+</span>':''}</${T}>`}
function goalList(p,mine){const g=goalsOf(p);return g.length?`<details class="goals" data-hab="${esc(p)}" ${shownH.has(p)?'open':''}><summary>Habits <span>${g.length}</span></summary><ol>${g.map(t=>`<li>${habit(t)}</li>`).join('')}</ol>${mine?'<button data-goals>Edit habits</button>':''}</details>`:mine?'<button class="addh" data-goals>Add habits</button>':''}
/* stays at the top of every screen */
function aimBox(p,mine){const t=aims.get(p)?.text;return t?`<${mine?'button data-aim aria-label="Edit my goal"':'div'} class="aim"><span>Goal</span><b>${esc(t)}</b></${mine?'button':'div'}>`:mine?'<button class="aim ask" data-aim><span>Goal</span><b>Are you working towards anything?</b></button>':''}
function lead(){const r=live().map(([p])=>({p,n:monthStreak(p)})).sort((a,b)=>b.n-a.n);
 return r.map(x=>{const pl=1+r.filter(y=>y.n>x.n).length;return`<button class="${col(x.p)}${x.n&&pl===1?' top':''}" data-jump="${esc(x.p)}" aria-label="${esc(name(x.p))}: ${x.n} day streak this month${x.n?', place '+pl:''}"><b>${esc(name(x.p))}</b><span class="big">${x.n}</span></button>`}).join('')}
function startNote(){return practice()?`Practice until ${esc(nice(START))}. Then everyone starts at 0.`:iso()===START?'Day one is today. Everyone starts at 0.':''}
function tiles(p,n){const m=monthStreak(p);return`<div class="tiles"><div class="ok"><span>Streak<small>This month</small></span><span class="big">${m}<small> ${m===1?'day':'days'}</small></span>${n>m?`<span class="all">All time: <b>${n} ${n===1?'day':'days'}</b></span>`:''}</div><div class="bad"><span>Bad Days<small>This month</small></span><span class="big">${offDays(p)}</span></div></div>`}
function offLine(p,d){return miss(p,d)?'<p class="cl"><b>Bad day.</b></p>':kept(p,d)?'<p class="cl kl"><b>Habits kept.</b></p>':''}
function moves(){const m=monday(),t=iso();return live().sort((a,b)=>(b[0]===me)-(a[0]===me)).map(([p])=>{const mine=p===me,w=[...posts].filter(([,x])=>x.pid===p&&x.kind==='workout'&&ok(x)),pl=plans.get(p),now=w.filter(([,x])=>x.date===t);
 const rows=['crossfit','cardio','recovery'].map(k=>{const n=new Set(w.filter(([,x])=>x.type===k&&x.date>=m&&x.date<=t).map(([,x])=>x.date)).size,g=Math.min(7,Math.max(0,Math.round(+pl?.[k]||0)));return g||n?`<div class="tl"><span>${TYPE[k]}</span><span class="bar">${[...Array(Math.max(g,n))].map((_,i)=>`<i class="${i<n?'y':''}"></i>`).join('')}</span><span class="big">${n}${g?'/'+g:''}</span></div>`:''}).join('');
 return`<div class="mv ${col(p)}"><h3>${esc(name(p))}</h3>${now.map(([k,x])=>`<div class="row"><p class="grow"><b>${what(x)}</b>${x.caption?'<br>'+esc(x.caption):''}</p>${mine?`<button data-wo="${esc(k)}">${x.type||x.caption?'Edit':'Add type or comment'}</button>`:''}</div>`).join('')||'<p class="dim">No workout posted yet today.</p>'}${rows?'<b>This week</b>'+rows:''}${mine?`<div><button data-plan>${pl?'Change weekly plan':'Set a weekly plan'}</button></div>`:''}</div>`}).join('')}
function side(p){const s=status(p,iso()),mine=p===me,n=streak(p);
 if(people.get(p).open&&!mine)return`<article class="side wait ${col(p)}"><h2>${esc(name(p))}</h2><p>Not joined yet. Send him the link and the family code.</p></article>`;
 const todo=mine&&(pending(p).length||!weights.has(p+'_'+iso()));
 return`<article class="side ${col(p)}" id="c-${esc(p)}"><header class="nm"><h2>${esc(name(p))}</h2>${mine&&!todo?'<button class="edit" data-checkin>Edit check-in</button>':''}</header>${todo?`<button class="ci" data-checkin>${pending(p).length?'Check in: how was yesterday?':'Check in'}</button>`:''}${tiles(p,n)}${weightBox(p,mine)}<div class="two">${count('workout','Workout',s.workout,1,mine,s)}${count('meal','Meals',s.meal,3,mine,s)}</div>${mine?'<div class="duo"><button data-new="workout">Add workout</button><button data-new="meal">Add meal</button></div>':''}${snackBox(p,mine)}${foodLine(p)}${goalList(p,mine)}${aimBox(p,mine)}<div class="end">${mine?'':`<button data-poke="${esc(p)}">Nudge ${esc(name(p))}</button>`}</div></article>`}
const monday=(n=0)=>iso(n*7-(new Date().getDay()+6)%7);
const names=a=>a.length<2?a[0]||'':a.slice(0,-1).join(', ')+' and '+a.at(-1);
/* the monthly bet: shortest best streak of the month pays everyone else. Ties go to whoever had fewer bad days */
const PAY=10,monthName=m=>parse(m+'-01').toLocaleDateString(undefined,{month:'long'});
function table(m){const last=iso(-1,parse(iso(32,parse(m+'-01')).slice(0,8)+'01'));
 return live().filter(([p])=>TEST||joined(p)<=m+'-01').map(([p])=>{let run=0,top=0;for(let d=m+'-01';d<=last;d=iso(1,parse(d))){run=kept(p,d)?run+1:0;top=Math.max(top,run)}
  return{p,top,bad:[...cheats.values()].filter(x=>x.pid===p&&String(x.date).startsWith(m)).length,done:answered(p,last)||iso(-1)>last}}).sort((a,b)=>b.top-a.top||a.bad-b.bad)}
function losers(t){const z=t.at(-1),low=t.filter(x=>x.top===z?.top&&x.bad===z.bad);return t.length>1&&low.length<t.length?low.map(x=>x.p):[]}
function week(){const m=iso().slice(0,7),pm=iso(-1,parse(m+'-01')).slice(0,7),t=table(m),low=losers(t),old=table(pm),lost=losers(old),soon=iso()<START;
 const rows=t.map(x=>`<div class="mrow ${col(x.p)}"><i></i><b>${esc(name(x.p))}</b><span>${x.bad}</span><span class="big">${x.top}</span></div>`).join('');
 const final=old.length>1&&old.every(x=>x.done)&&old.some(x=>x.top||x.bad);let bill='';
 if(final&&!lost.length)bill=`<p class="owe"><b>${esc(monthName(pm))}:</b> everyone tied, so nobody pays.</p>`;
 if(final&&lost.length){const win=old.map(x=>x.p).filter(p=>!lost.includes(p));bill=lost.map(l=>{const did=paid.get(l)?.months?.[pm],mine=l===me;
  return`<div class="owe stack"><p><b>${esc(monthName(pm))}:</b> ${mine?'you came':esc(name(l))+' came'} in last and ${mine?'owe':'owes'} ${esc(names(win.map(name)))} $${PAY}${win.length>1?' each':''}.${did?' <b>Paid.</b>':''}</p>${mine&&!did?`<div><button data-paid="${pm}">I paid everyone</button></div>`:''}</div>`}).join('')}
 return`<div class="wrap stack"><h2>${esc(monthName(soon?START.slice(0,7):m))} bet</h2><p>Last place in streaks Venmos everyone else $${PAY}. You all get a reminder when the month ends.</p>${soon?`<p class="dim">It starts ${esc(nice(START))}.</p>`:t.length<2?'<p class="dim">It takes at least two people who were here on the 1st.</p>':`<div class="mrow head"><i></i><b></b><span>Bad Days</span><span>Best streak</span></div>${rows}<p>${low.length?`If it ended today, <b>${esc(names(low.map(name)))}</b> would pay.`:'All tied right now.'}</p>`}${bill}</div>`}
function board(){const ps=order().map(x=>x[0]).sort((a,b)=>(b===me)-(a===me));
 return ps.map(side).join('')}
const blob=x=>/^[\w-]{8,64}$/.test(x.photo||'')?'/api/photo/'+x.photo:'';
const pic=x=>blob(x)?`<img src="${blob(x)}" alt="">`:`<em class="typed">${esc(x.caption)}</em>`;
const sorted=()=>[...posts].filter(x=>people.has(x[1].pid)&&(blob(x[1])||x[1].caption)).sort((a,b)=>b[1].date.localeCompare(a[1].date)||String(b[1].at).localeCompare(String(a[1].at)));
/* check-ins show up in the feed too */
const events=()=>[['checks',checks],['cheats',cheats]].flatMap(([c,m])=>[...m].filter(([k,x])=>x.date>=floor&&people.has(x.pid)&&(c==='cheats'||kept(x.pid,x.date))).map(([k,x])=>[c+'/'+k,{...x,good:c==='checks',ev:true}]));
const feed=()=>[...sorted(),...events()].sort((a,b)=>String(b[1].at).localeCompare(String(a[1].at)));
const what=x=>{if(x.ev)return'Check-in';if(x.kind==='snack')return'Snack';if(x.kind==='meal'&&SLOTS.includes(x.slot))return cap(x.slot);if(x.kind!=='meal')return Object.hasOwn(TYPE,x.type||'')?'Workout - '+TYPE[x.type]:'Workout';const n=[...posts.values()].filter(y=>y.pid===x.pid&&y.date===x.date&&y.kind==='meal'&&y.photo&&y.at<=x.at).length;return'Meal '+n};
function card([k,x]){const run=x.good?runTo(x.pid,x.date,x.date<START):0,K=esc(k),t=new Date(x.at),who=Object.entries(x.props||{}).filter(e=>e[1]&&people.has(e[0])).map(e=>name(e[0])),on=!!x.props?.[me],n=esc(name(x.pid));
 return`<article class="post ${col(x.pid)}" id="p-${K}"><header><span class="dot" aria-hidden="true">${esc(name(x.pid).slice(0,1).toUpperCase())}</span><div class="grow" style="line-height:1.25"><b>${n}</b><br><span class="dim">${what(x)}</span></div>${x.pid===me&&!x.ev?`<button class="text" data-del="${K}">Delete</button>`:''}</header>${x.ev?`<div class="shot txt ${x.good?'good':'badday'}" data-shot="${K}"><div>${x.good?`<span class="big">${run}</span><p>${run===1?'day. A new streak starts.':'days. Streak continued!'}</p>`:`<span class="big">Bad day</span><p>${x.auto?"No check-in, so it counts.":'Fell off. Starting fresh.'}</p>`}</div></div>`:blob(x)?`<div class="shot${x.kind==='workout'?' fit':''}" data-shot="${K}"><img src="${blob(x)}" loading="lazy" draggable="false" alt="${what(x)} from ${n}"></div>`:`<div class="shot txt" data-shot="${K}"><p>${esc(x.caption)}</p></div>`}<div class="acts"><button class="like" data-like="${K}" aria-pressed="${on}" aria-label="Like">💪🏼</button><span>${who.length?'Liked by <b>'+esc(names(who))+'</b>':''}</span></div>${x.caption&&blob(x)?`<p style="padding:2px 20px 0;overflow-wrap:anywhere;white-space:pre-line"><b>${n}</b> ${esc(x.caption)}</p>`:''}<p class="dim" style="padding:2px 20px 0;font-size:14px">${x.ev?'For '+esc(nice(x.date).replace(/^(Y|T)/,c=>c.toLowerCase())).replace(/^tuesday|^thursday/,c=>c[0].toUpperCase()+c.slice(1)):esc(nice(x.date))}${isNaN(t)?'':', '+esc(t.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}))}</p></article>`}
const myNudge=()=>{const last=[...posts.values()].reduce((a,x)=>x.pid===me&&x.at>a?x.at:a,'');return[...nudges].map(([k,v])=>({k,...v})).filter(n=>(n.to||n.k)===me&&!n.seen&&(n.cheat||n.at>last)).sort((a,b)=>b.at.localeCompare(a.at))[0]};
function draw(){
 $('gear').hidden=!me;$('date').textContent=new Date().toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
 if(!loaded.people)return;
 if(me&&!people.has(me))me=null;
 if(!me&&people.has(uid))me=uid;
 $('app').hidden=$('nav').hidden=!me;
 if(!me)return;
 put($('lead'),lead());
 const nu=myNudge();
 $('nudge').hidden=!nu;$('nudge').classList.toggle('bad',!!nu?.cheat);if(nu)$('nudgeText').textContent=name(nu.from)+': '+nu.text;
 for(const s of document.querySelectorAll('[data-view]'))s.hidden=s.dataset.view!==view;
 for(const b of document.querySelectorAll('[data-go]'))b.dataset.go===view?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');
 if(view==='today'){$('board').className=people.size>2?'many':'';put($('diet'),dietBar());put($('startNote'),startNote());$('startNote').hidden=!startNote();put($('board'),board());put($('moves'),moves());put($('week'),week());const l=sorted().filter(x=>x[1].date===iso());put($('todayFeed'),l.length?'<div class="thumbs">'+l.map(([k,x])=>`<button class="${col(x.pid)}" data-see="${esc(k)}" aria-label="${what(x)} from ${esc(name(x.pid))}">${pic(x)}<span>${what(x)}</span></button>`).join('')+'</div>':'<p class="none">Nothing yet today. First one to post sets the pace.</p>')}
 if(view==='feed')put($('allFeed'),feed().map(card).join('')||'<p class="none" style="padding-inline:16px">Nothing here yet. Tap Post to add the first one.</p>');
 if(view==='history')put($('grid'),live().map(([p])=>{let c='';for(let i=-34;i<=0;i++){const d=iso(i),s=status(p,d);c+=`<button data-day="${d}" data-who="${esc(p)}" ${s.of?'':'disabled'} class="${s.full?'full':!s.of?'no':''}${miss(p,d)?' ch':kept(p,d)?' kp':''}" style="--p:${s.of?Math.round(s.got/s.of*100):0}%" aria-label="${esc(name(p))}, ${esc(nice(d))}: ${s.got} of ${s.of} done${miss(p,d)?', bad day':kept(p,d)?', habits kept':''}">${parse(d).getDate()}</button>`}return`<div class="${col(p)} stack"><h3 style="font-size:24px">${esc(name(p))}, ${streak(p)}-day streak</h3><div class="cells">${c}</div></div>`}).join(''));
 if($('dayview').open)drawDay();
 if($('weigh').open)drawWeigh();
}

let dayOn=null,dayWho=null;
function drawDay(){const d=dayOn,ps=live().map(x=>x[0]).filter(p=>joined(p)<=d).sort((a,b)=>(b===dayWho)-(a===dayWho)),first=live().map(x=>joined(x[0])).sort()[0];
 $('dayTitle').textContent=nice(d);$('dayPrev').disabled=d<=first||d<=iso(-34);$('dayNext').disabled=d>=iso();
 put($('dayBody'),ps.map(p=>{const s=status(p,d),l=sorted().filter(x=>x[1].pid===p&&x[1].date===d).reverse(),tile=([k,x])=>`<button data-see="${esc(k)}" aria-label="${what(x)}. Open in feed">${pic(x)}<span>${what(x)}</span></button>`;
  const slots=ALL.map(k=>l.filter(([,x])=>k==='workout'?x.kind==='workout':x.kind==='meal'&&x.slot===k).map(tile).join('')||(s.has.has(k)?'':`<div>No ${k}${d===iso()?' yet':''}</div>`)).join(''),extra=l.filter(([,x])=>x.kind==='snack'||x.kind==='meal'&&!SLOTS.includes(x.slot)).map(tile).join('');
  return`<section class="${col(p)}"><h3>${esc(name(p))}</h3><p class="dim">Workout ${s.workout}/1, meals ${s.meal}/3${+weights.get(p+'_'+d)?.lb>0?`, ${r1(+weights.get(p+'_'+d).lb)} lb`:''}</p>${offLine(p,d)}${p===me&&notes.get(p+'_'+d)?.text?`<p class="mynote"><b>Your private note:</b> ${esc(notes.get(p+'_'+d).text)}</p>`:''}${l.filter(([,x])=>x.caption).map(([,x])=>`<p style="overflow-wrap:anywhere;white-space:pre-line"><b>${what(x)}:</b> ${esc(x.caption)}</p>`).join('')}<div class="slots">${slots+extra}</div></section>`}).join('')||'<p class="none">Nobody was on the board yet.</p>')}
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
async function like(k,only){const[c,i]=k.includes('/')?k.split('/'):['posts',k],m={posts,checks,cheats}[c],x=m.get(i);if(!x||only&&x.props?.[me])return;const v=!x.props?.[me];m.set(i,{...x,props:{...x.props,[me]:v}});draw();try{await save(c+'/'+i,r=>r.update({props:{[me]:v}}))}catch(err){m.set(i,x);draw();fail(err)}}
let tap={};
$('allFeed').addEventListener('click',e=>{const s=e.target.closest('[data-shot]');if(!s)return;const k=s.dataset.shot,n=Date.now();if(tap.k===k&&n-tap.t<350){tap={};like(k,true);const f=document.querySelector(`[data-shot="${CSS.escape(k)}"]`);f.classList.remove('pop');void f.offsetWidth;f.classList.add('pop');setTimeout(()=>f.classList.remove('pop'),850)}else tap={k,t:n}});

/* what each person hides. Calories start out private, the rest start out open. The server does the hiding */
const priv=(p,k)=>{const v=profile.get(p)?.priv?.[k];return k==='food'?v!==false:v===true};
document.addEventListener('change',async e=>{const k=e.target.dataset?.priv;if(!k)return;const old=profile.get(me),x={pid:me,priv:Object.fromEntries(['weight','habits','goal','plan','food'].map(n=>[n,n===k?e.target.checked:priv(me,n)]))};profile.set(me,x);try{await save('profile/'+me,r=>r.set(x));draw();toast(e.target.checked?'Hidden. Only you see it now.':'Everyone on the board can see it now.')}catch(err){old?profile.set(me,old):profile.delete(me);e.target.checked=!e.target.checked;fail(err)}});

/* calories and protein: optional, and only a best guess */
const tracking=()=>!!diet.get(me)?.on;
const eats=(d,p=me)=>[...posts].filter(([,x])=>x.pid===p&&x.date===d&&x.kind!=='workout').sort((a,b)=>String(a[1].at).localeCompare(String(b[1].at)));
function totals(d,p=me){const f=food.get(p+'_'+d)?.items||{},t={cal:0,pro:0};for(const[k]of eats(d,p))if(f[k]){t.cal+=+f[k].cal||0;t.pro+=+f[k].pro||0}return t}
function dietBar(){if(!tracking())return'';const g=diet.get(me),t=totals(iso()),n=x=>Math.round(x).toLocaleString(),f=food.get(me+'_'+iso())?.items||{},l=eats(iso());
 const row=(label,v,goal,u)=>`<div><span class="dl">${label}</span><b><span class="big">${n(v)}</span>${u}</b>${goal?`<span class="dm"><i style="width:${Math.min(100,v/goal*100)}%"></i></span><small>${v<=goal?n(goal-v)+u+' left':n(v-goal)+u+' over'} of ${n(goal)}${u}</small>`:''}</div>`;
 return`<section class="fcard" aria-label="Your food today"><header><h3>Food today</h3><small>${priv(me,'food')?'Only you see this':'Everyone can see this'}</small><button data-diet>Edit</button></header><div class="two">${row('Calories',t.cal,g.cal,'')}${row('Protein',t.pro,g.pro,'g')}</div>${l.length?`<ul>${l.map(([k,x])=>`<li><span><b>${esc(what(x))}</b>${x.caption?' '+esc(x.caption.length>60?x.caption.slice(0,60)+'…':x.caption):''}</span><span>${f[k]?`${n(+f[k].cal||0)} cal, ${n(+f[k].pro||0)}g`:'No numbers yet'}</span></li>`).join('')}</ul>`:'<p class="dim">Nothing logged yet today.</p>'}</section>`}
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
function drawCheck(){const d=yday(),on=counts(me,d),h=new Date().getHours();$('ckHi').textContent=(h<12?'Good morning, ':h<17?'Good afternoon, ':'Good evening, ')+name(me);$('ckB').hidden=!on;
 $('ckSave').textContent=on&&!answered(me,d)?'Save weight and notes only':'Save';if(!on)return;
 const g=goalsOf(me),s=status(me,d),gone=[!s.workout&&['workout','a workout'],s.meal<3&&['meal','a meal']].filter(Boolean);
 put($('ckHabits'),g.length?`<ol class="ckl">${g.map(t=>`<li>${habit(t)}</li>`).join('')}</ol>`:'<p>You haven\'t picked your habits yet.</p><button type="button" data-goals style="margin-top:10px">Pick my habits</button>');
 put($('ckAdd'),gone.length?`<div class="row"><span class="dim grow">Forgot to log?</span>${gone.map(([k,t])=>`<button type="button" data-late="${k}">Add ${t}</button>`).join('')}</div>`:'');
 for(const b of document.querySelectorAll('[data-answer]'))b.setAttribute('aria-pressed',b.dataset.answer==='yes'?kept(me,d):miss(me,d))}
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
   for(const[p]of live())if(p!==me)await save('nudges/'+p+'_'+k,r=>r.set({from:me,to:p,text:'Had a bad day yesterday. Starting fresh today.',at:x.at,seen:false,cheat:true})).catch(console.warn)}
  $('check').close();draw();const n=streak(me);toast(yes?`Streak continued: ${n} ${n===1?'day':'days'}.`:'Logged. Today is a fresh start.')
 }catch(err){fail(err)}finally{busy=false}}
$('post').addEventListener('close',()=>{if(backToCheck){backToCheck=false;openCheck()}});
$('goalsBox').addEventListener('close',()=>{if(backToCheck){backToCheck=false;openCheck()}else maybeAsk()});
/* pops up by itself when there's something to answer, and in the morning when there's no weight yet */
function maybeAsk(){if(!me||document.hidden||document.querySelector('dialog[open]'))return;if(!aims.has(me)&&!store.get('bk-aim')){store.set('bk-aim','asked');return openAim()}if(Date.now()-askedAt<18e5)return;if(pending(me).length||new Date().getHours()<12&&!weights.has(me+'_'+iso()))openCheck()}
$('gear').addEventListener('click',()=>{$('dietBtn').textContent=tracking()?'Edit my goals or turn it off':'Turn on food tracking';for(const b of document.querySelectorAll('[data-priv]'))b.checked=priv(me,b.dataset.priv);const l=[...notes.values()].filter(x=>x.text).sort((a,b)=>b.date.localeCompare(a.date));put($('noteList'),l.map(x=>`<p class="mynote"><b>${esc(nice(x.date))}</b><br>${esc(x.text)}</p>`).join('')||'<p>No notes yet. You can add one at your morning check-in.</p>')});
function openGoals(){const g=goalsOf(me);for(const i of[0,1,2,3,4])$('goal'+i).value=g[i]||'';$('goalsBox').showModal()}
$('goalsForm').onsubmit=async e=>{e.preventDefault();const x={pid:me,items:[0,1,2,3,4].map(i=>$('goal'+i).value.trim()).filter(Boolean),at:new Date().toISOString()};try{await save('goals/'+me,r=>r.set(x));goals.set(me,x);$('goalsBox').close();draw();toast('Habits saved.')}catch(err){fail(err)}};
function openAim(){$('aimIn').value=aims.get(me)?.text||'';$('aimDlg').showModal()}
$('aimForm').onsubmit=async e=>{e.preventDefault();const t=$('aimIn').value.trim();try{const x={pid:me,text:t,at:new Date().toISOString()};await save('aims/'+me,r=>t?r.set(x):r.delete());t?aims.set(me,x):aims.delete(me);draw();$('aimDlg').close();toast(t?'Goal saved. Go get it.':'Goal cleared.')}catch(err){fail(err)}};
$('aimDlg').addEventListener('close',()=>maybeAsk());
function openPlan(){for(const k of['crossfit','cardio','recovery'])$('pl-'+k).value=plans.get(me)?.[k]??0;$('plan').showModal()}
$('planForm').onsubmit=async e=>{e.preventDefault();const x={pid:me,at:new Date().toISOString()};for(const k of['crossfit','cardio','recovery'])x[k]=Math.min(7,Math.max(0,Math.round(+$('pl-'+k).value||0)));try{await save('plans/'+me,r=>r.set(x));plans.set(me,x);$('plan').close();draw();toast('Plan saved.')}catch(err){fail(err)}};
function openWo(k){const x=posts.get(k);if(!x)return;woOn=k;$('woType').value=Object.hasOwn(TYPE,x.type||'')?x.type:'';$('woText').value=x.caption||'';$('wo').showModal()}
$('woForm').onsubmit=async e=>{e.preventDefault();const k=woOn,n={type:$('woType').value,caption:$('woText').value.trim()};if(!n.caption&&!posts.get(k)?.photo)return toast('Type what you did, or delete the post in the feed.');try{await save('posts/'+k,r=>r.update(n));if(posts.has(k))posts.set(k,{...posts.get(k),...n});$('wo').close();draw();toast('Workout updated.')}catch(err){fail(err)}};

/* actions */
function poke(to,text=''){pokeTo=to;$('pokeForm').hidden=false;$('pokeSent').hidden=true;$('pokeHow').textContent=people.get(to)?.alerts?'It goes straight to '+name(to)+"'s phone.":name(to)+" hasn't turned on alerts yet. You can text it after.";$('pokeTitle').textContent='Nudge '+name(to);$('pokeText').value=text;put($('lines'),["Where's the workout?",'Show me breakfast','Show me lunch','Show me dinner'].map(t=>`<button type="button" data-line="${esc(t)}">${esc(t)}</button>`).join(''));$('poke').showModal()}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if('close'in d)return b.closest('dialog').close();
 if(d.jump){if(view!=='today'){view='today';history.replaceState(null,'','#today');draw()}}
 if(d.jump)return document.getElementById('c-'+d.jump)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
 if(d.weight)return openWeigh(d.weight);
 if('checkin'in d)return openCheck();
 if(d.answer)return answer(d.answer==='yes');
 if(d.late){try{if(!await saveNotes())return}catch(err){return fail(err)}$('check').close();compose(d.late,-1);backToCheck=true;return}
 if('goals'in d){const c=$('check').open;if(c){try{if(!await saveNotes())return}catch(err){return fail(err)}$('check').close()}openGoals();backToCheck=c;return}
 if('aim'in d)return openAim();
 if('plan'in d)return openPlan();
 if(d.wo)return openWo(d.wo);
 if(d.go){view=d.go;history.replaceState(null,'','#'+view);scrollTo(0,0);return draw()}
 if('new'in d)return compose(d.new);
 if(b.id==='add'){const a=status(me,iso());return compose(a.meal>=3&&!a.workout?'workout':'meal')}
 if('cam'in d)return $('cam').click();
 if(d.like)return like(d.like);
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
 for(const[k,m]of Object.entries({people,days,nudges,weights,goals,cheats,plans,checks,notes,food,diet,profile,paid,aims}))sub(db.collection(k),m,k);
 $('testBar').hidden=!TEST;
 if(!goalsOf(me).length&&!store.get('bk-habits')){store.set('bk-habits','asked');openGoals()}else maybeAsk();
}
window.keeper.toast=toast;
start();
}
