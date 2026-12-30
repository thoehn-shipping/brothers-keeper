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
const people=new Map,posts=new Map,days=new Map,nudges=new Map,stakes=new Map,loaded={};
const weights=new Map,goals=new Map,cheats=new Map,plans=new Map,checks=new Map,TYPE={crossfit:'CrossFit',cardio:'Run or cardio',recovery:'Recovery day',other:'Other'};
let wWho=null,woOn=null,cDay=null;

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
/* a workout counts with a photo, a screenshot or just words */
const words=k=>k==='workout'||k==='snack',SNACKS=2; /* snacks a day before it turns red */
const ok=x=>!!(x.photo||words(x.kind)&&x.caption);
/* nothing counts before the start day; anyone who joins later starts on the day they join */
const START='2027-01-01',BET='2027-01-04';
const joined=p=>{const d=iso(0,new Date(people.get(p).at));return d>START?d:START};
function status(p,d){
 const of=d>=joined(p)?ALL.length:0;
 if(d<floor){const x=days.get(p+'_'+d)||{};return{got:x.got||0,of,full:!!x.full,has:new Set,workout:0,meal:0}}

 const has=new Set;let extra=0;for(const x of posts.values())if(x.pid===p&&x.date===d&&x.kind!=='snack'&&ok(x)){if(x.kind==='workout')has.add('workout');else if(SLOTS.includes(x.slot))has.add(x.slot);else extra++}
 /* photos posted before meals had names fill the first open meals */
 for(const k of SLOTS)if(extra&&!has.has(k)){has.add(k);extra--}
 const got=has.size;return{got,of,full:of>0&&got===ALL.length,has,workout:+has.has('workout'),meal:SLOTS.filter(k=>has.has(k)).length}}
/* the streak comes from the morning check-in, which answers for the day before. A cheat day or a skipped check-in ends it */
const miss=(p,d)=>cheats.has(p+'_'+d),kept=(p,d)=>checks.has(p+'_'+d)&&!miss(p,d);
const due=p=>iso(-1)>=joined(p)&&!kept(p,iso(-1))&&!miss(p,iso(-1));
function streak(p){if(miss(p,iso()))return 0;let n=0,i=kept(p,iso(-1))||miss(p,iso(-1))?-1:-2;while(n<3000&&kept(p,iso(i))){n++;i--}return n}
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
function weightTag(p,mine){const x=lbs(p).at(-1),now=x?.date===iso();
 return mine&&!now?`<button class="wt" data-weight="${esc(p)}">Weigh in</button>`:x?`<button class="wt" data-weight="${esc(p)}" aria-label="${esc(name(p))}: ${r1(+x.lb)} pounds, ${esc(nice(x.date))}. See trend">${r1(+x.lb)} lb${now?'':`<small>${esc(short(x.date))}</small>`}</button>`:''}
function weightTrend(p){const l=lbs(p);if(l.length<2)return'';return`<button class="trend" data-weight="${esc(p)}"><svg viewBox="0 0 140 34" preserveAspectRatio="none" aria-hidden="true"><polyline points="${dots(l,140,34,3).map(x=>x.join()).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>${esc(change(l))}</button>`}
const habit=s=>{const t=String(s),i=t.indexOf(':');return i>0&&i<30?`<b>${esc(t.slice(0,i))}</b><br>${esc(t.slice(i+1).trim())}`:esc(t)};
const goalsOf=p=>{const g=goals.get(p)?.items;return Array.isArray(g)?g.filter(Boolean).slice(0,3):[]};
const shownH=new Set;
document.addEventListener('toggle',e=>{const k=e.target.dataset?.hab;if(k)e.target.open?shownH.add(k):shownH.delete(k)},true);
function snackBox(p,mine){const n=[...posts.values()].filter(x=>x.pid===p&&x.kind==='snack'&&x.date===iso()&&ok(x)).length,T=mine?'button':'div',left=SNACKS-n;
 return`<${T} class="snk${left<0?' over':''}" ${mine?`data-new="snack" aria-label="Add a snack. ${n} of ${SNACKS} today"`:''}><span>Snacks<small>${!n?'None today':left>0?left+' left today':left===0?'At the limit':-left+' over the limit'}</small></span><span class="big">${n}<small>/${SNACKS}</small></span>${mine?'<span class="plus" aria-hidden="true">+</span>':''}</${T}>`}
function goalList(p,mine){const g=goalsOf(p);return g.length?`<details class="goals" data-hab="${esc(p)}" ${shownH.has(p)?'open':''}><summary>Habits <span>${g.length}</span></summary><ol>${g.map(t=>`<li>${habit(t)}</li>`).join('')}</ol>${mine?'<button data-goals>Edit habits</button>':''}</details>`:mine?'<button class="addh" data-goals>Add habits</button>':''}
function lead(){const r=live().map(([p])=>({p,n:streak(p)})).sort((a,b)=>b.n-a.n);
 const go=Math.round((parse(START)-parse(iso()))/864e5);
 return`<h2>Streak leaderboard</h2>${go>=0?`<p class="dim" style="margin-bottom:8px">${go?`Starts ${esc(nice(START))}. ${go===1?'1 day':go+' days'} to go. First check-in is the next morning.`:'Day one is today. First check-in is tomorrow morning.'}</p>`:''}${r.map(x=>{const pl=1+r.filter(y=>y.n>x.n).length;return`<button class="${col(x.p)}${x.n&&pl===1?' top':''}" data-jump="${esc(x.p)}"><span class="big pl">${x.n?pl:'–'}</span><i></i><b>${esc(name(x.p))}</b><span class="st"><span class="big">${x.n}</span>${x.n===1?'day':'days'}</span></button>`}).join('')}`}
function tiles(p,n,mine){const l=[...cheats.values()].filter(x=>x.pid===p),w=l.filter(x=>x.date>=monday()).length,T=mine?'button':'div';return`<div class="tiles"><${T} class="ok" ${mine?'data-kept':''}><span>Streak</span><span class="big">${n}</span></${T}><${T} class="bad" ${mine?'data-missed':''}><span>Cheat day${w?`<small>${w} this week</small>`:''}</span><span class="big">${l.length}</span></${T}></div>`}
function cheatBox(p,mine){const l=[...cheats].filter(([,x])=>x.pid===p),owed=l.filter(([,x])=>x.punish&&!x.done).sort((a,b)=>String(a[1].date).localeCompare(String(b[1].date)));
 return!owed.length?'':`<div class="cheat">${owed.map(([k,x])=>`<p class="owed"><b>Owes:</b> ${esc(x.punish)}</p>${mine?`<button data-done="${esc(k)}">Punishment done</button>`:''}`).join('')}</div>`}
function cheatLine(p,d){const x=cheats.get(p+'_'+d);return x?`<p class="cl"><b>Cheat day.</b>${x.punish?` Punishment: ${esc(x.punish)} (${x.done?'done':'still owed'})`:''}</p>`:''}
function moves(){const m=monday(),t=iso();return live().sort((a,b)=>(b[0]===me)-(a[0]===me)).map(([p])=>{const mine=p===me,w=[...posts].filter(([,x])=>x.pid===p&&x.kind==='workout'&&ok(x)),pl=plans.get(p),now=w.filter(([,x])=>x.date===t);
 const rows=['crossfit','cardio','recovery'].map(k=>{const n=new Set(w.filter(([,x])=>x.type===k&&x.date>=m&&x.date<=t).map(([,x])=>x.date)).size,g=Math.min(7,Math.max(0,Math.round(+pl?.[k]||0)));return g||n?`<div class="tl"><span>${TYPE[k]}</span><span class="bar">${[...Array(Math.max(g,n))].map((_,i)=>`<i class="${i<n?'y':''}"></i>`).join('')}</span><span class="big">${n}${g?'/'+g:''}</span></div>`:''}).join('');
 return`<div class="mv ${col(p)}"><h3>${esc(name(p))}</h3>${now.map(([k,x])=>`<div class="row"><p class="grow"><b>${what(x)}</b>${x.caption?'<br>'+esc(x.caption):''}</p>${mine?`<button data-wo="${esc(k)}">${x.type||x.caption?'Edit':'Add type or comment'}</button>`:''}</div>`).join('')||'<p class="dim">No workout posted yet today.</p>'}${rows?'<b>This week</b>'+rows:''}${mine?`<div><button data-plan>${pl?'Change weekly plan':'Set a weekly plan'}</button></div>`:''}</div>`}).join('')}
function side(p){const s=status(p,iso()),mine=p===me,n=streak(p);
 if(people.get(p).open&&!mine)return`<article class="side wait ${col(p)}"><h2>${esc(name(p))}</h2><p>Not joined yet. Send him the link and the family code.</p></article>`;
 return`<article class="side ${col(p)}" id="c-${esc(p)}"><header><div class="nm"><h2>${esc(name(p))}</h2>${weightTag(p,mine)}</div><p>${mine&&due(p)?'How did yesterday go? Tap one.':!weights.has(p+'_'+iso())?'Not weighed in today':due(p)?'Habits not answered yet':'Checked in today'}</p>${weightTrend(p)}</header>${tiles(p,n,mine)}<div class="two">${count('workout','Workout',s.workout,1,mine,s)}${count('meal','Meals',s.meal,3,mine,s)}</div>${mine?'<div class="duo"><button data-new="workout">Add workout</button><button data-new="meal">Add meal</button></div>':''}${snackBox(p,mine)}${goalList(p,mine)}${cheatBox(p,mine)}<div class="end">${mine?``:`<button data-poke="${esc(p)}">Nudge ${esc(name(p))}</button>`}</div></article>`}
const monday=(n=0)=>iso(n*7-(new Date().getDay()+6)%7);
const stakeFor=m=>[...stakes].filter(x=>x[0]<=m).sort((a,b)=>b[0].localeCompare(a[0]))[0]?.[1].text||'';
const names=a=>a.length<2?a[0]||'':a.slice(0,-1).join(', ')+' and '+a.at(-1);
function score(m){return live().map(([p])=>{const ds=[...Array(7)].map((_,i)=>{const d=iso(i,parse(m));return d<=iso()&&d>=joined(p)&&status(p,d).full});return{p,ds,n:ds.filter(Boolean).length,in:joined(p)<=m}})}
function outcome(m){const r=score(m).filter(x=>x.in);if(r.length<2)return null;const hi=Math.max(...r.map(x=>x.n)),lo=Math.min(...r.map(x=>x.n));return{hi,lo,top:r.filter(x=>x.n===hi).map(x=>name(x.p)),low:r.filter(x=>x.n===lo).map(x=>name(x.p))}}
function week(){const m=monday(),r=score(m),o=outcome(m),l=outcome(monday(-1)),st=stakeFor(m),ls=stakeFor(monday(-1)),D='MTWTFSS';
 const head=!o?'Practice week':o.hi===o.lo?`All tied at ${o.hi}`:`${names(o.top)} ${o.top.length>1?'lead':'leads'} by ${o.hi-o.lo}`;
 const late=o?r.filter(x=>!x.in).map(x=>name(x.p)):[];
 return`<div class="wrap stack"><h2>${esc(head)}</h2>${o?'':`<p class="dim">${iso()<BET?'The weekly bet starts '+esc(nice(BET))+'.':'Scoring starts on the first Monday with at least two people on the board.'}</p>`}${r.map(x=>`<div class="wk ${col(x.p)}"><b>${esc(name(x.p))}</b><div class="pips" aria-label="${x.n} days finished">${x.ds.map((y,i)=>`<span class="${y?'y':''}">${D[i]}</span>`).join('')}</div><span class="big">${x.n}</span></div>`).join('')}${late.length?`<p class="dim">${esc(names(late))} joined midweek, so scoring starts for them on Monday.</p>`:''}<div class="owe row"><p class="grow">${st?`Fewest finished days by Sunday: <b>${esc(st)}</b>`:'Nothing on the line yet.'}</p><button data-stake>${st?'Change':'Set the stakes'}</button></div>${l?`<p class="owe"><b>Last week:</b> ${l.hi===l.lo?`a tie at ${l.hi}, so nobody owes.`:esc(`${names(l.top)} won with ${l.hi}. ${names(l.low)} finished ${l.lo}${ls?' and owes: '+ls:''}.`)}</p>`:''}</div>`}
function board(){const ps=order().map(x=>x[0]).sort((a,b)=>(b===me)-(a===me));
 return ps.map(side).join('')}
const blob=x=>/^[\w-]{8,64}$/.test(x.photo||'')?'/api/photo/'+x.photo:'';
const pic=x=>blob(x)?`<img src="${blob(x)}" alt="">`:`<em class="typed">${esc(x.caption)}</em>`;
const sorted=()=>[...posts].filter(x=>people.has(x[1].pid)&&(blob(x[1])||words(x[1].kind)&&x[1].caption)).sort((a,b)=>b[1].date.localeCompare(a[1].date)||String(b[1].at).localeCompare(String(a[1].at)));
const what=x=>{if(x.kind==='snack')return'Snack';if(x.kind==='meal'&&SLOTS.includes(x.slot))return cap(x.slot);if(x.kind!=='meal')return Object.hasOwn(TYPE,x.type||'')?'Workout - '+TYPE[x.type]:'Workout';const n=[...posts.values()].filter(y=>y.pid===x.pid&&y.date===x.date&&y.kind==='meal'&&y.photo&&y.at<=x.at).length;return'Meal '+n};
function card([k,x]){const K=esc(k),t=new Date(x.at),who=Object.entries(x.props||{}).filter(e=>e[1]&&people.has(e[0])).map(e=>name(e[0])),on=!!x.props?.[me],n=esc(name(x.pid));
 return`<article class="post ${col(x.pid)}" id="p-${K}"><header><span class="dot" aria-hidden="true">${esc(name(x.pid).slice(0,1).toUpperCase())}</span><div class="grow" style="line-height:1.25"><b>${n}</b><br><span class="dim">${what(x)}</span></div>${x.pid===me?`<button class="text" data-del="${K}">Delete</button>`:''}</header>${blob(x)?`<div class="shot${x.kind==='workout'?' fit':''}" data-shot="${K}"><img src="${blob(x)}" loading="lazy" draggable="false" alt="${what(x)} from ${n}"></div>`:`<div class="shot txt" data-shot="${K}"><p>${esc(x.caption)}</p></div>`}<div class="acts"><button class="like" data-like="${K}" aria-pressed="${on}" aria-label="Like">💪🏼</button><span>${who.length?'Liked by <b>'+esc(names(who))+'</b>':''}</span></div>${x.caption&&blob(x)?`<p style="padding:2px 20px 0;overflow-wrap:anywhere;white-space:pre-line"><b>${n}</b> ${esc(x.caption)}</p>`:''}<p class="dim" style="padding:2px 20px 0;font-size:14px">${esc(nice(x.date))}${isNaN(t)?'':', '+esc(t.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}))}</p></article>`}
const myNudge=()=>{const last=[...posts.values()].reduce((a,x)=>x.pid===me&&x.at>a?x.at:a,'');return[...nudges].map(([k,v])=>({k,...v})).filter(n=>(n.to||n.k)===me&&!n.seen&&(n.cheat||n.at>last)).sort((a,b)=>b.at.localeCompare(a.at))[0]};
function draw(){
 $('gear').hidden=!me;$('date').textContent=new Date().toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
 if(!loaded.people)return;
 if(me&&!people.has(me))me=null;
 if(!me&&people.has(uid))me=uid;
 $('app').hidden=$('nav').hidden=!me;
 if(!me)return;
 const nu=myNudge();
 $('nudge').hidden=!nu;$('nudge').classList.toggle('bad',!!nu?.cheat);if(nu)$('nudgeText').textContent=name(nu.from)+': '+nu.text;
 for(const s of document.querySelectorAll('[data-view]'))s.hidden=s.dataset.view!==view;
 for(const b of document.querySelectorAll('[data-go]'))b.dataset.go===view?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');
 if(view==='today'){$('board').className=people.size>2?'many':'';put($('lead'),lead());put($('board'),board());put($('moves'),moves());put($('week'),week());const l=sorted().filter(x=>x[1].date===iso());put($('todayFeed'),l.length?'<div class="thumbs">'+l.map(([k,x])=>`<button class="${col(x.pid)}" data-see="${esc(k)}" aria-label="${what(x)} from ${esc(name(x.pid))}">${pic(x)}<span>${what(x)}</span></button>`).join('')+'</div>':'<p class="none">Nothing yet today. First one to post sets the pace.</p>')}
 if(view==='feed')put($('allFeed'),sorted().map(card).join('')||'<p class="none" style="padding-inline:16px">No photos yet. Tap Post to add the first one.</p>');
 if(view==='history')put($('grid'),live().map(([p])=>{let c='';for(let i=-34;i<=0;i++){const d=iso(i),s=status(p,d);c+=`<button data-day="${d}" data-who="${esc(p)}" ${s.of?'':'disabled'} class="${s.full?'full':!s.of?'no':''}${miss(p,d)?' ch':kept(p,d)?' kp':''}" style="--p:${s.of?Math.round(s.got/s.of*100):0}%" aria-label="${esc(name(p))}, ${esc(nice(d))}: ${s.got} of ${s.of} done${miss(p,d)?', cheat day':kept(p,d)?', habits kept':''}">${parse(d).getDate()}</button>`}return`<div class="${col(p)} stack"><h3 style="font-size:24px">${esc(name(p))}, ${streak(p)}-day streak</h3><div class="cells">${c}</div></div>`}).join(''));
 if($('dayview').open)drawDay();
 if($('weigh').open)drawWeigh();
}

let dayOn=null,dayWho=null;
function drawDay(){const d=dayOn,ps=live().map(x=>x[0]).filter(p=>joined(p)<=d).sort((a,b)=>(b===dayWho)-(a===dayWho)),first=live().map(x=>joined(x[0])).sort()[0];
 $('dayTitle').textContent=nice(d);$('dayPrev').disabled=d<=first||d<=iso(-34);$('dayNext').disabled=d>=iso();
 put($('dayBody'),ps.map(p=>{const s=status(p,d),l=sorted().filter(x=>x[1].pid===p&&x[1].date===d).reverse(),tile=([k,x])=>`<button data-see="${esc(k)}" aria-label="${what(x)}. Open in feed">${pic(x)}<span>${what(x)}</span></button>`;
  const slots=ALL.map(k=>l.filter(([,x])=>k==='workout'?x.kind==='workout':x.kind==='meal'&&x.slot===k).map(tile).join('')||(s.has.has(k)?'':`<div>No ${k}${d===iso()?' yet':''}</div>`)).join(''),extra=l.filter(([,x])=>x.kind==='snack'||x.kind==='meal'&&!SLOTS.includes(x.slot)).map(tile).join('');
  return`<section class="${col(p)}"><h3>${esc(name(p))}</h3><p class="dim">Workout ${s.workout}/1, meals ${s.meal}/3${+weights.get(p+'_'+d)?.lb>0?`, ${r1(+weights.get(p+'_'+d).lb)} lb`:''}</p>${cheatLine(p,d)}${l.filter(([,x])=>x.caption).map(([,x])=>`<p style="overflow-wrap:anywhere;white-space:pre-line"><b>${what(x)}:</b> ${esc(x.caption)}</p>`).join('')}<div class="slots">${slots+extra}</div></section>`}).join('')||'<p class="none">Nobody was on the board yet.</p>')}
$('dayPrev').onclick=()=>{dayOn=iso(-1,parse(dayOn));drawDay();$('dayview').scrollTop=0};$('dayNext').onclick=()=>{dayOn=iso(1,parse(dayOn));drawDay();$('dayview').scrollTop=0};

/* composer */
const kind=()=>document.querySelector('[name=kind]:checked').value;
const setKind=k=>{(document.getElementById('k-'+k)||$('k-breakfast')).checked=true;kindUI()};
function kindUI(){const k=kind();$('capWrap').hidden=!words(k);$('typeWrap').hidden=k!=='workout';$('capText').textContent=k==='snack'?'What did you have?':'What did you do?';$('caption').placeholder=k==='snack'?'Protein bar, handful of almonds':'3 mile run, or type out your CrossFit workout';$('pick').classList.toggle('short',words(k));$('postTitle').textContent='Post '+k;$('pickText').textContent=k==='snack'?'Add a photo, or just type it below':k==='workout'?'Add a screenshot or photo, or just type it below':'Add your '+k+' photo';if(!busy)$('send').textContent='Post '+k;sendUI()}
function sendUI(){$('send').disabled=busy||!(photo||words(kind())&&$('caption').value.trim())}
$('caption').oninput=sendUI;
for(const e of document.querySelectorAll('[name=kind]'))e.onchange=kindUI;
const nextMeal=h=>{const i=h<11?0:h<16?1:2,a=status(me,iso()).has;return[SLOTS[i],...SLOTS.slice(i+1),...SLOTS.slice(0,i)].find(k=>!a.has(k))||SLOTS[i]};
function photoUI(){$('pickImg').hidden=!photo;$('pickText').hidden=!!photo;photo?$('pickImg').src=photo:$('pickImg').removeAttribute('src');$('retake').textContent=photo?'Retake':'Open camera';sendUI()}
/* the camera must be opened in the same tap, so nothing here waits */
function compose(k){const a=status(me,iso()).has;for(const e of document.querySelectorAll('[name=kind]')){const l=e.nextElementSibling;l.textContent=cap(e.value);if(a.has(e.value)){const m=document.createElement('small');m.textContent='Posted today';l.append(m)}}if(k==='meal')k=nextMeal(new Date().getHours());setKind(k);$('caption').value='';$('wtype').value='';photo=null;photoUI();$('post').showModal();if(!words(k))$('cam').click()}
async function shrink(f){const u=URL.createObjectURL(f);try{const i=new Image;i.src=u;await i.decode();const r=Math.min(1,1400/Math.max(i.naturalWidth,i.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(i.naturalWidth*r);c.height=Math.round(i.naturalHeight*r);c.getContext('2d').drawImage(i,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.8)}finally{URL.revokeObjectURL(u)}}
const toBlob=s=>new Blob([Uint8Array.from(atob(s.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/jpeg'});
for(const f of ['cam','lib'])$(f).onchange=async e=>{const x=e.target.files[0];if(!x)return;$('pickText').textContent='Loading photo…';$('send').disabled=true;try{photo=await shrink(x)}catch{toast("That photo couldn't be read. Try another one.")}e.target.value='';kindUI();photoUI()};
$('library').onclick=()=>$('lib').click();
$('postForm').onsubmit=async e=>{e.preventDefault();if(busy||!photo&&!(words(kind())&&$('caption').value.trim()))return;busy=true;$('send').disabled=true;$('send').textContent='Posting…';
 try{if(photo&&!assets)throw{code:'invalid_argument'};const ph=photo?(await assets.upload(toBlob(photo))).id:'',x={pid:me,...(kind()==='workout'?{kind:'workout',type:$('wtype').value,caption:$('caption').value.trim()}:kind()==='snack'?{kind:'snack',caption:$('caption').value.trim()}:{kind:'meal',slot:kind()}),photo:ph,date:iso(),at:new Date().toISOString(),props:{}},k=id();
  await save('posts/'+k,r=>r.set(x));posts.set(k,x);$('post').close();photo=null;draw();toast(what(x)+' posted.');await syncDay(x.date);draw()
 }catch(err){fail(err)}finally{busy=false;kindUI();photoUI()}};
async function like(k,only){const x=posts.get(k);if(!x||only&&x.props?.[me])return;const v=!x.props?.[me];posts.set(k,{...x,props:{...x.props,[me]:v}});draw();try{await save('posts/'+k,r=>r.update({props:{[me]:v}}))}catch(err){posts.set(k,x);draw();fail(err)}}
let tap={};
$('allFeed').addEventListener('click',e=>{const s=e.target.closest('[data-shot]');if(!s)return;const k=s.dataset.shot,n=Date.now();if(tap.k===k&&n-tap.t<350){tap={};like(k,true);const f=document.querySelector(`[data-shot="${CSS.escape(k)}"]`);f.classList.remove('pop');void f.offsetWidth;f.classList.add('pop');setTimeout(()=>f.classList.remove('pop'),850)}else tap={k,t:n}});

/* weigh-ins, goals, cheat days, plan and workout notes */
function drawWeigh(){const p=wWho,l=lbs(p),mine=p===me;$('ask').hidden=!mine||iso(-1)<joined(me)||miss(me,iso(-1));$('weighTitle').textContent=mine?'Morning check-in':name(p)+"'s weight";$('weighForm').hidden=!mine;$('unweigh').hidden=!weights.has(me+'_'+iso());
 if(!l.length)return put($('wChart'),'<p class="dim">No weigh-ins yet. The trend starts with the second one.</p>');
 const d=dots(l,480,170,12),v=l.map(x=>+x.lb),wk=l.filter(x=>x.date>iso(-7)),avg=wk.length?r1(wk.reduce((a,x)=>a+ +x.lb,0)/wk.length):null;
 put($('wChart'),`<div class="stack ${col(p)}"><div class="stats"><div><span class="big">${r1(v.at(-1))}</span>${esc(nice(l.at(-1).date))}</div><div><span class="big">${avg??'–'}</span>7-day average</div><div><span class="big">${r1(Math.min(...v))}</span>Lowest</div></div>${l.length>1?`<div><svg viewBox="0 0 480 170" role="img" aria-label="${esc(change(l))}"><polyline points="${d.map(x=>x.join()).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>${d.slice(-60).map(x=>`<circle cx="${x[0]}" cy="${x[1]}" r="6" fill="var(--c)" stroke="var(--ink)" stroke-width="2"/>`).join('')}</svg><div class="ends dim"><span>${esc(short(l[0].date))}: ${r1(v[0])} lb</span><span>${esc(short(l.at(-1).date))}: ${r1(v.at(-1))} lb</span></div></div><p><b>${esc(change(l))}</b></p>`:'<p class="dim">The trend line starts with the next weigh-in.</p>'}</div>`)}
/* red button: the morning after a bad day. Weight first if it's missing, then the punishment */
function missed(){const y=iso(-1);if(y<joined(me))return toast('Your first check-in is '+nice(iso(1,parse(joined(me))))+'.');return weights.has(me+'_'+iso())||miss(me,y)?openCheat(y):openWeigh(me,'n')}
function openWeigh(p,pre){wWho=p;$('wIn').value=weights.get(me+'_'+iso())?.lb||'';$('keptY').checked=pre?pre==='y':kept(me,iso(-1));$('keptN').checked=pre==='n';drawWeigh();$('weigh').showModal()}
$('weighForm').onsubmit=async e=>{e.preventDefault();const n=r1(parseFloat($('wIn').value.replace(',','.')));if(!(n>=50&&n<=800))return toast('Enter a weight in pounds, like 182.4.');const y=iso(-1),asked=!$('ask').hidden,yes=$('keptY').checked,no=$('keptN').checked;if(asked&&!yes&&!no)return toast('Answer for yesterday too: streak alive, or missed?');const k=me+'_'+iso(),x={pid:me,date:iso(),lb:n,at:new Date().toISOString()};try{await save('weights/'+k,r=>r.set(x));weights.set(k,x);
 if(asked&&yes&&!kept(me,y)){const c={pid:me,date:y,kept:true,at:new Date().toISOString()};await save('checks/'+me+'_'+y,r=>r.set(c));checks.set(me+'_'+y,c)}
 $('weigh').close();draw();if(asked&&no)return openCheat(y);const s=streak(me);toast(asked&&s?`Checked in. Streak: ${s} ${s===1?'day':'days'}.`:'Checked in.')}catch(err){fail(err)}};
async function unweigh(){const k=me+'_'+iso();try{await save('weights/'+k,r=>r.delete());weights.delete(k);$('wIn').value='';draw()}catch(err){fail(err)}}
/* everyone else gets a red banner; one per cheat day, updated as it changes */
async function tell(k,text){for(const[p]of live())if(p!==me)await save('nudges/'+p+'_'+k,r=>r.set({from:me,to:p,text,at:new Date().toISOString(),seen:false,cheat:true}))}
function openCheat(day=iso()){cDay=day;const x=cheats.get(me+'_'+cDay);$('cheatTitle').textContent=cDay===iso()?'Cheat day':'Cheat day yesterday';$('punish').value=x?.punish||'';$('uncheat').hidden=!x;put($('puns'),['100 burpees','2 mile run','30 min of 3/12/30','No phone after 8pm'].map(t=>`<button type="button" data-pun="${esc(t)}">${esc(t)}</button>`).join(''));$('cheatDlg').showModal()}
$('cheatForm').onsubmit=async e=>{e.preventDefault();const t=$('punish').value.trim(),k=me+'_'+cDay,old=cheats.get(k);if(!t||busy)return;if(old?.punish===t)return $('cheatDlg').close();busy=true;const x={pid:me,date:cDay,punish:t,done:false,at:new Date().toISOString()};try{await save('cheats/'+k,r=>r.set(x));cheats.set(k,x);$('cheatDlg').close();draw();await tell(k,'Had a cheat day'+(cDay===iso()?'':' yesterday')+'. Punishment: '+t);toast('Cheat day logged and sent.')}catch(err){fail(err)}finally{busy=false}};
async function uncheat(){const k=me+'_'+cDay;if(busy)return;busy=true;try{await save('cheats/'+k,r=>r.delete());cheats.delete(k);$('cheatDlg').close();draw();await tell(k,'Took back a cheat day.');toast('Cheat day removed.')}catch(err){fail(err)}finally{busy=false}}
async function punished(k){const x=cheats.get(k);if(!x||busy)return;busy=true;const n={...x,done:true,doneAt:new Date().toISOString()};try{await save('cheats/'+k,r=>r.set(n));cheats.set(k,n);draw();await tell(k,'Punishment done: '+x.punish);toast('Punishment done and sent.')}catch(err){fail(err)}finally{busy=false}}
function openGoals(){const g=goalsOf(me);for(const i of[0,1,2])$('goal'+i).value=g[i]||'';$('goalsBox').showModal()}
$('goalsForm').onsubmit=async e=>{e.preventDefault();const x={pid:me,items:[0,1,2].map(i=>$('goal'+i).value.trim()).filter(Boolean),at:new Date().toISOString()};try{await save('goals/'+me,r=>r.set(x));goals.set(me,x);$('goalsBox').close();draw();toast('Habits saved.')}catch(err){fail(err)}};
function openPlan(){for(const k of['crossfit','cardio','recovery'])$('pl-'+k).value=plans.get(me)?.[k]??0;$('plan').showModal()}
$('planForm').onsubmit=async e=>{e.preventDefault();const x={pid:me,at:new Date().toISOString()};for(const k of['crossfit','cardio','recovery'])x[k]=Math.min(7,Math.max(0,Math.round(+$('pl-'+k).value||0)));try{await save('plans/'+me,r=>r.set(x));plans.set(me,x);$('plan').close();draw();toast('Plan saved.')}catch(err){fail(err)}};
function openWo(k){const x=posts.get(k);if(!x)return;woOn=k;$('woType').value=Object.hasOwn(TYPE,x.type||'')?x.type:'';$('woText').value=x.caption||'';$('wo').showModal()}
$('woForm').onsubmit=async e=>{e.preventDefault();const k=woOn,n={type:$('woType').value,caption:$('woText').value.trim()};if(!n.caption&&!posts.get(k)?.photo)return toast('Type what you did, or delete the post in the feed.');try{await save('posts/'+k,r=>r.update(n));if(posts.has(k))posts.set(k,{...posts.get(k),...n});$('wo').close();draw();toast('Workout updated.')}catch(err){fail(err)}};

/* actions */
function poke(to,text=''){pokeTo=to;$('pokeForm').hidden=false;$('pokeSent').hidden=true;$('pokeHow').textContent=people.get(to)?.alerts?'It goes straight to '+name(to)+"'s phone.":name(to)+" hasn't turned on alerts yet. You can text it after.";$('pokeTitle').textContent='Nudge '+name(to);$('pokeText').value=text;put($('lines'),["Where's the workout?",'Show me breakfast','Show me lunch','Show me dinner'].map(t=>`<button type="button" data-line="${esc(t)}">${esc(t)}</button>`).join(''));$('poke').showModal()}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if('close'in d)return b.closest('dialog').close();
 if(d.jump)return document.getElementById('c-'+d.jump)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
 if(d.weight)return openWeigh(d.weight);
 if('unweigh'in d)return unweigh();
 if('goals'in d)return openGoals();
 if('plan'in d)return openPlan();
 if('kept'in d)return openWeigh(me,'y');
 if('missed'in d)return missed();
 if('uncheat'in d)return uncheat();
 if(d.done)return punished(d.done);
 if(d.pun)return void($('punish').value=d.pun);
 if(d.wo)return openWo(d.wo);
 if(d.go){view=d.go;history.replaceState(null,'','#'+view);scrollTo(0,0);return draw()}
 if('new'in d)return compose(d.new);
 if(b.id==='add'){const a=status(me,iso());return compose(a.meal>=3&&!a.workout?'workout':'meal')}
 if('cam'in d)return $('cam').click();
 if(d.like)return like(d.like);
 if(d.day){dayOn=d.day;dayWho=d.who;drawDay();$('dayview').showModal();$('dayview').scrollTop=0;return}
 if(d.see){$('dayview').close();view='feed';history.replaceState(null,'','#feed');draw();return document.getElementById('p-'+d.see)?.scrollIntoView()}
 if('stake'in d){$('stakeText').value=stakeFor(monday());put($('ideas'),['buys dinner','does 100 burpees','picks up the next grocery run'].map(t=>`<button type="button" data-idea="${esc(t)}">${esc(t)}</button>`).join(''));return $('stake').showModal()}
 if(d.idea)return void($('stakeText').value=d.idea);
 if(d.line)return void($('pokeText').value=d.line);
 if(d.poke)return poke(d.poke);
 try{
 if(d.del){const k=d.del,x=posts.get(k);await save('posts/'+k,r=>r.delete());posts.delete(k);draw();await syncDay(x.date);let undone=false;toast('Post deleted.',async()=>{undone=true;try{await save('posts/'+k,r=>r.set(x));posts.set(k,x);await syncDay(x.date)}catch(err){fail(err)}draw()});
  if(x.photo)setTimeout(()=>{if(!undone)assets?.delete(x.photo).catch(()=>{})},8000)}
 }catch(err){fail(err)}
});
$('stakeForm').onsubmit=async e=>{e.preventDefault();const t=$('stakeText').value.trim();if(!t)return;const m=monday(),x={text:t,by:me,at:new Date().toISOString()};try{await save('stakes/'+m,r=>r.set(x));stakes.set(m,x);$('stake').close();draw();toast('Stakes set.')}catch(err){fail(err)}};
$('pokeForm').onsubmit=async e=>{e.preventDefault();const t=$('pokeText').value.trim();if(!t)return;if(busy)return;busy=true;try{const r=await save('nudges/'+pokeTo+'_'+me,r=>r.set({from:me,to:pokeTo,text:t,at:new Date().toISOString(),seen:false}));if(r?.pushed){$('poke').close();toast('Nudge sent to '+name(pokeTo)+"'s phone.")}else texted(t)}catch(err){fail(err)}finally{busy=false}};
/* no alert could be sent, so offer a normal text. No phone numbers are stored */
function texted(t){const m=t+" (from Brother's Keeper)";$('sentWhy').textContent=name(pokeTo)+" will see it in the app, but his phone didn't get an alert. Text it to reach him now.";$('smsText').textContent=m;$('smsGo').textContent='Text it to '+name(pokeTo);$('smsGo').href='sms:?&body='+encodeURIComponent(m);$('pokeForm').hidden=true;$('pokeSent').hidden=false;$('sentTitle').focus()}
$('smsCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('smsText').textContent);toast('Message copied.')}catch{toast('Press and hold the message to copy it.')}};
$('nudgeOk').onclick=async()=>{const o=myNudge();if(!o)return;const{k,...v}=o,n={...v,seen:true};nudges.set(k,n);draw();try{await save('nudges/'+k,r=>r.set(n))}catch(err){fail(err)}};
$('older').onclick=async()=>{const lo=iso(-WINDOW,parse(floor));try{const s=await db.collection('posts').where('date','>=',lo).where('date','<',floor).get();s.docs.forEach(x=>posts.set(x.id,x.data()));floor=lo;draw();if(!s.size)toast('No older posts in the month before.')}catch(err){fail(err)}};
addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(VIEWS.includes(h)){view=h;draw()}});
let shown=iso();setInterval(()=>{if(shown!==iso()){shown=iso();draw()}},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)draw()});

/* start: phone.js logs you in, then hands over the board */
async function start(){
 if(VIEWS.includes(location.hash.slice(1)))view=location.hash.slice(1);
 ({db,assets,uid}=await window.keeper.ready);
 const sub=(q,map,key,min)=>q.onSnapshot(n=>{const seen=new Set(n.docs.map(x=>x.id));for(const[k,v]of map)if(!seen.has(k)&&(!min||v.date>=min))map.delete(k);n.docs.forEach(x=>map.set(x.id,x.data()));loaded[key]=1;if(loaded.people&&loaded.posts&&loaded.checks){$('msg').hidden=true;draw()}});
 sub(db.collection('posts').where('date','>=',floor),posts,'posts',floor);
 for(const[k,m]of Object.entries({people,days,nudges,stakes,weights,goals,cheats,plans,checks}))sub(db.collection(k),m,k);
}
window.keeper.toast=toast;
start();
}
