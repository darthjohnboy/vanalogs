/* VanaLogs — shared fight-view/render code for
   index.html and charts.html. Loaded after config.js, before
   each page's inline script. Page-specific globals the code
   here reads at call time: COLORS, API_URL (delete modal
   helpers only via page deleteFight), PLAYER_LINK_PREFIX
   ('' on index, 'index.html' on charts), TL_BTN_CLASS
   (timeline filter button class), routePlayer. Obscured
   players arrive already aliased from the receiver; names
   are esc()'d / encodeURIComponent'd everywhere below. */
var KNOWN_CATS=['Ambuscade','Dynamis Divergence','Geas Fete','High Tier BF','Limbus','Master Trials','Odyssey','Omen','Sortie','Exemplar','Other'];
var DIFF_LABEL={VE:'Very Easy',E:'Easy',N:'Normal',D:'Difficult',VD:'Very Difficult'};
var routePlayer='', _routeSetHash=null;
var _delKey=null,_delKeyPlayer=null;
var DELKEY_STORE='battlecoach_delete_keys',DELKEY_OPTIN='battlecoach_remember_delete_key';
var DELETE_ADMINS=['Darthjohnboy','Stoutheart'];

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

function num(v,d){var n=Number(v);return isFinite(n)?n:(d||0);}

function int(v){return Math.round(num(v));}

function arr(v){return Array.isArray(v)?v:[];}

function obj(v){return (v&&typeof v=='object'&&!Array.isArray(v))?v:{};}

// Group DPS = total party damage / duration, skillchains
// excluded. Receiver meta personal_dps is exactly that party
// sum (dealt excl. SC / duration) despite the name; newer
// metas may carry it as group_dps. Older metas without either
// fall back to total_dps, which may include skillchains.
function groupDpsOf(m){return Math.max(0,num(m&&(m.group_dps!=null?m.group_dps:
 m.personal_dps!=null?m.personal_dps:m.total_dps)));}
// True personal (uploader-only) DPS, skillchains excluded.
// Only present once the receiver writes uploader_dps into
// meta; older logs return null (shown as —, ranked last).
function personalDpsOf(m){return m&&m.uploader_dps!=null?
 Math.max(0,num(m.uploader_dps)):null;}
// Legacy alias: character pages / fight compare still read
// dpsOf (the party-sum value) as before.
function dpsOf(m){return groupDpsOf(m);}

// Party skillchain total: sum of per-player SC closed, else the
// top-level sc_damage party total (new fight JSON).
function scTotalOf(F){F=obj(F);var has=false,tot=0;
 arr(F.party).forEach(function(p){p=obj(p);
  if(p.sc_damage!=null){has=true;tot+=Math.max(0,num(p.sc_damage));}});
 return has?tot:Math.max(0,num(F.sc_damage));}

function scCountOf(F){var tot=0;arr(obj(F).party).forEach(function(p){
 tot+=Math.max(0,int(obj(p).sc_count));});return tot;}

function durOf(m){return Math.max(0,num(m&&m.duration));}

// Display title for a fight detail. Uploads before addon
// v1.13.9 could be titled after an add/pet engaged last
// (Triboulex as Malicious Spire, Ark Angel MR as Ark Angel's
// Tiger); the boss HP samples mostly name the real boss, so
// a strict-majority sampled name wins. Possessive pet titles
// with no majority resolve to the owner. List rows come from
// receiver meta and keep the stored target until re-upload.
function displayTarget(F){F=obj(F);
 var target=String(F.target||'Fight');
 var counts={},total=0,best='',bestN=0;
 arr(F.boss_hp).forEach(function(p){var n=String(obj(p).name||'');
  if(!n)return;counts[n]=(counts[n]||0)+1;total++;
  if(counts[n]>bestN){bestN=counts[n];best=n;}});
 if(best&&best!=target&&bestN*2>total)return best;
 var owner=target.match(/^(.+)'s .+$/);
 return owner?owner[1]:target;}

function isTrashCat(m){var c=metaCat(m);return c=='Other'||c=='Exemplar';}

function dedupeRows(rows){
 // Multibox: same fight uploaded by several characters shares
 // started+target. Keep one display row: highest personal
 // dealt (personal DPS x duration; DPS alone if no duration),
 // latest upload on a tie.
 var byKey={},kept=[],hidden=0;
 rows.forEach(function(r){
  var started=num(r.m&&r.m.started),target=normTarget(r.m&&r.m.target);
  if(!(started>0)||!target){kept.push(r);return;}
  var k=started+'|'+target,prev=byKey[k];
  if(!prev){byKey[k]=r;kept.push(r);return;}
  hidden++;
  function score(x){var d=durOf(x.m);return d>0?groupDpsOf(x.m)*d:groupDpsOf(x.m);}
  var better=score(r)>score(prev)||
   (score(r)==score(prev)&&String(obj(r.m).uploaded_at||'')>String(obj(prev.m).uploaded_at||''));
  if(better){kept[kept.indexOf(prev)]=r;byKey[k]=r;}
 });
 return{rows:kept,hidden:hidden};}

function dedupeById(rows){
 // Recent shows uploads as they came (multibox duplicates kept);
 // only a literally identical upload id is collapsed.
 var seen={},kept=[],hidden=0;
 rows.forEach(function(r){
  var id=obj(r.m).id;
  if(id!=null&&id!==''){if(seen[id]){hidden++;return;}seen[id]=1;}
  kept.push(r);});
 return{rows:kept,hidden:hidden};}

function groupKeyOf(m){return normTarget(m&&m.target)+'|'+metaCat(m)+'|'+diffOf(m);}

function bestMapOf(rows){
 // Best group DPS / personal DPS / fastest kill per
 // target+category+difficulty,
 // from deduped non-Other/Exemplar rows only.
 var map={};
 rows.forEach(function(r){if(isTrashCat(r.m))return;
  var k=groupKeyOf(r.m);
  var b=map[k]=map[k]||{gdps:0,pdps:0,kill:0};
  b.gdps=Math.max(b.gdps,groupDpsOf(r.m));
  b.pdps=Math.max(b.pdps,personalDpsOf(r.m)||0);
  var d=durOf(r.m);if(d>0&&(!b.kill||d<b.kill))b.kill=d;});
 return map;}

function pctOfBest(m,metric,best){
 if(isTrashCat(m))return null;
 var b=best[groupKeyOf(m)];if(!b)return null;
 if(metric=='kill'){var d=durOf(m);return (b.kill&&d)?Math.min(100,Math.round(b.kill*100/d)):null;}
 if(metric=='dps'){var p=personalDpsOf(m);
  return (b.pdps&&p!=null)?Math.min(100,Math.round(p*100/b.pdps)):null;}
 return b.gdps?Math.min(100,Math.round(groupDpsOf(m)*100/b.gdps)):null;}

function fmtT(s){s=Math.max(0,int(s));var m=Math.floor(s/60);return m+':'+('0'+(s%60)).slice(-2);}

function fmtN(v){return Math.round(num(v)).toLocaleString('en-US');}

function metaCat(m){var c=obj(m).category;
 var legacy={'Aeonics':'Geas Fete','HTMB':'High Tier BF','Domain':'Other','Other/EP':'Other'};
 if(legacy[c])return legacy[c];
 return KNOWN_CATS.indexOf(c)>=0?c:'Other';}

function jobLabel(j){j=obj(j);if(!j.job)return '';
 return String(j.job)+(num(j.job_level)?int(j.job_level):'')+(j.sub_job?'/'+String(j.sub_job)+(num(j.sub_job_level)?int(j.sub_job_level):''):'');}

function metaJobs(m){m=obj(m);var out=[];if(m.job)out.push(String(m.job));
 arr(m.party_jobs).forEach(function(p){p=obj(p);
  if(p.job&&out.indexOf(String(p.job))<0)out.push(String(p.job));});
 return out;}

/* Jobs this character actually fought on in this fight: their own
   party_jobs entry only, falling back to the uploader job meta. */
function charJobs(m,name){m=obj(m);var out=[];
 arr(m.party_jobs).forEach(function(p){p=obj(p);
  if(p.name===name&&p.job&&out.indexOf(String(p.job))<0)
   out.push(String(p.job));});
 if(!out.length&&m.player===name&&m.job)out.push(String(m.job));
 return out;}

function diffOf(x){var d=x&&x.difficulty;return DIFF_LABEL[d]?d:'';}

function diffBadge(x){var d=diffOf(x);return d?' <span class="dps" title="Difficulty: '+DIFF_LABEL[d]+'">['+d+']</span>':'';}

function parseRoute(hash){
 var out={};
 String(hash==null?'':hash).replace(/^#/,'').split('&').forEach(function(part){
  if(!part)return;
  var eq=part.indexOf('=');
  var k=eq<0?part:part.slice(0,eq), v=eq<0?'':part.slice(eq+1);
  try{k=decodeURIComponent(k);v=decodeURIComponent(v);}catch(e){return;}
  if(k=='fight'||k=='player'||k=='category')out[k]=v;});
 return out;}

function buildRoute(r){
 var parts=[];
 if(r.fight)parts.push('fight='+encodeURIComponent(r.fight));
 if(r.category)parts.push('category='+encodeURIComponent(r.category));
 if(r.player)parts.push('player='+encodeURIComponent(r.player));
 return parts.length?'#'+parts.join('&'):'';}

function deepLinkUrl(r){
 return String(location.href||'').split('#')[0]+buildRoute(r);}

function setRoute(r){
 var h=buildRoute(r);
 if(location.hash===h)return;
 _routeSetHash=h;
 location.hash=h;}

function copyDeepLink(r,btn){
 var url=deepLinkUrl(r);
 function done(ok){
  if(btn){var old=btn.textContent;
   btn.textContent=ok?'Copied!':'Copy failed';
   setTimeout(function(){btn.textContent=old;},1600);}
  return ok;}
 if(navigator.clipboard&&navigator.clipboard.writeText)
  return navigator.clipboard.writeText(url).then(
   function(){return done(true);},function(){return done(false);});
 try{
  var ta=document.createElement('textarea');ta.value=url;
  document.body.appendChild(ta);ta.select();
  var ok=document.execCommand&&document.execCommand('copy');
  ta.remove();return Promise.resolve(done(!!ok));
 }catch(e){return Promise.resolve(done(false));}}

function copyBtn(r,label){
 return ' <button class="copylink" data-copyroute="'+esc(buildRoute(r))+
  '" title="Copy a link to this '+(label||'view')+'">Copy link</button>';}

/* Player name -> that character's page (#player=<name as served>,
   so obscured players link by their Player-XXXX alias). Name is
   encodeURIComponent'd in the href and esc()'d as text/attribute;
   empty name renders as plain 'Unknown'. Optional color keeps a
   chart series colour (internal COLORS values only). */
function playerLink(name,label,color){
 var n=name==null?'':String(name);
 if(!n)return esc(label==null?'Unknown':label);
 return '<a class="charlink" href="'+PLAYER_LINK_PREFIX+esc(buildRoute({player:n}))+
  '" data-char="'+esc(n)+'" title="View '+esc(n)+'\'s character page"'+
  (color?' style="color:'+color+'"':'')+'>'+
  esc(label==null||label==='' ? n : label)+'</a>';}

function partyNameSet(F){var set={};
 arr(obj(F).party).forEach(function(p){p=obj(p);
  if(p.name!=null&&String(p.name))set[String(p.name)]=1;});
 return set;}

/* Timeline 'who' may be the enemy; link only party members. */
function actorLink(who,partySet){
 var n=who==null?'':String(who);
 return (n&&partySet&&partySet[n])?playerLink(n):esc(n);}

function parseColor(p){p=num(p);return p>=95?'#e87fb1':p>=75?'#ff8000':p>=50?'#a335ee':p>=25?'#0070dd':'#1eff00';}

function parseHtml(F){
 F=obj(F);
 var party=arr(F.party).filter(function(p){return obj(p).parse;});
 if(obj(F.features).parse===false)
  return '<p class="note">Parse stats off for this fight (//vana feature parse on).</p>';
 if(!party.length)
  return '<p class="note">No parse data (older fight, before v1.10).</p>';
 party=party.slice().sort(function(a,b){return num(obj(b).dealt)-num(obj(a).dealt);});
 function pc(n,d){n=num(n);d=num(d);return d>0?(n*100/d).toFixed(1)+'%':'-';}
 function av(t,n){t=num(t);n=num(n);return n>0?fmtN(t/n):'-';}
 var h='<p class="note">Per-player parse stats. Classification adapted from Parse v1.64 by Flippant (BSD 3-Clause). Ability tally is per target hit. Multi = swings per round by hand; killing blow truncates a round.</p>';
 party.forEach(function(p){p=obj(p);
  var pr=obj(p.parse),m=obj(pr.melee),r=obj(pr.ranged),d=obj(pr.defense);
  h+='<h3>'+playerLink(p.name)+(p.job?' <span class="note">'+esc(jobLabel(p))+'</span>':'')+'</h3>';
  h+='<table><thead><tr><th>Stat</th><th>Melee</th><th>Ranged</th></tr></thead><tbody>'+
   '<tr><td>Accuracy</td><td>'+pc(m.hit,num(m.hit)+num(m.miss))+' ('+int(m.hit)+'/'+int(num(m.hit)+num(m.miss))+')</td><td>'+pc(r.hit,num(r.hit)+num(r.miss))+' ('+int(r.hit)+'/'+int(num(r.hit)+num(r.miss))+')</td></tr>'+
   '<tr><td>Crit rate</td><td>'+pc(m.crit,m.hit)+' ('+int(m.crit)+')</td><td>'+pc(r.crit,r.hit)+' ('+int(r.crit)+')</td></tr>'+
   '<tr><td>Avg hit / crit</td><td>'+av(m.damage,m.hit)+' / '+av(m.crit_damage,m.crit)+'</td><td>'+av(r.damage,r.hit)+' / '+av(r.crit_damage,r.crit)+'</td></tr>'+
   '<tr><td>Damage</td><td>'+fmtN(m.damage)+'</td><td>'+fmtN(r.damage)+'</td></tr></tbody></table>';
  function multi(label,mm){mm=obj(mm);var counts=[],c=obj(mm.counts);
   for(var n=1;n<=8;n++){var v=int(c[n]!=null?c[n]:c[String(n)]);
    if(v)counts.push(n+'x:'+v);}
   var rounds=num(mm.rounds),swings=num(mm.swings);
   return label+' '+(rounds?(swings/rounds).toFixed(2):'0.00')+'/round ('+int(rounds)+' rounds, '+int(swings)+' swings) '+counts.join(' ');}
  h+='<p>'+multi('Multi main',pr.multi_main)+'<br>'+multi('Multi off',pr.multi_off)+'</p>';
  h+='<p>Add. effect '+fmtN(obj(pr.add_effect).damage)+' x'+int(obj(pr.add_effect).tally)+
   ' &middot; Spike/counter '+fmtN(obj(pr.spike).damage)+' x'+int(obj(pr.spike).tally)+
   ' &middot; Skillchain closed '+fmtN(obj(pr.skillchain).damage)+' x'+int(obj(pr.skillchain).tally)+' (not in personal DPS)</p>';
  if(num(d.incoming))h+='<p>Defense: incoming '+int(d.incoming)+' &middot; evade '+pc(d.evade,d.incoming)+' ('+int(d.evade)+
   ') &middot; parry '+pc(d.parry,num(d.incoming)-num(d.evade))+' ('+int(d.parry)+
   ') &middot; block '+pc(d.block,num(d.incoming)-num(d.evade)-num(d.parry))+' ('+int(d.block)+
   ') &middot; intimidate '+int(d.intimidate)+' &middot; absorb '+int(d.absorb)+
   ' &middot; retaliation '+int(d.retaliation)+'/'+int(d.retaliation_denom)+' ('+fmtN(d.retaliation_damage)+' dmg)</p>';
  [['Weapon Skills',pr.ws],['Job Abilities',pr.ja],['Spells',pr.spell],['Magic Bursts',pr.mb]].forEach(function(cat){
   var b=obj(cat[1]);if(!num(b.tally))return;
   h+='<h4>'+cat[0]+'</h4><table><thead><tr><th>Ability</th><th>Uses</th><th>Damage</th><th>Avg</th><th>Max</th><th>Miss</th></tr></thead><tbody>';
   Object.keys(obj(b.abilities)).map(function(k){return{name:k,a:obj(b.abilities[k])};})
    .sort(function(x,y){return num(y.a.damage)-num(x.a.damage);})
    .forEach(function(row){var a=row.a;
     h+='<tr><td>'+esc(row.name)+'</td><td>'+int(a.tally)+'</td><td>'+fmtN(a.damage)+'</td><td>'+
      av(a.damage,num(a.tally)-num(a.miss))+'</td><td>'+fmtN(a.max)+'</td><td>'+int(a.miss)+'</td></tr>';});
   h+='</tbody></table>';});
  var enf=obj(pr.enfeeble);
  if(num(enf.land)+num(enf.resist)>0){
   h+='<h4>Enfeebles</h4><table><thead><tr><th>Spell</th><th>Landed</th><th>Resisted</th><th>Land %</th></tr></thead><tbody>';
   Object.keys(obj(enf.abilities)).sort().forEach(function(k){var e=obj(enf.abilities[k]);
    h+='<tr><td>'+esc(k)+'</td><td>'+int(e.land)+'</td><td>'+int(e.resist)+'</td><td>'+pc(e.land,num(e.land)+num(e.resist))+'</td></tr>';});
   h+='</tbody></table>';}
 });
 return h;
}

function fmtAmt(v){v=num(v);if(v>=1e6)return (v/1e6).toFixed(2)+'m';
 if(v>=1e3)return (v/1e3).toFixed(1)+'k';return ''+Math.round(v);}

function metricRows(F,metric){
 F=obj(F);
 var dur=Math.min(86400,Math.max(1,num(F.duration)||1)),total=0;
 var rs=arr(F.party).map(function(p){p=obj(p);
  var amt=num(p[metric])+(metric=='dealt'?num(p.dot_est):0);total+=amt;
  var j=obj(obj(F.jobs)[p.name]);
  return{name:p.name==null?'':String(p.name),job:p.job||j.job||'',sub_job:p.sub_job||j.sub_job||'',
   job_level:num(p.job_level)||num(j.job_level),sub_job_level:num(p.sub_job_level)||num(j.sub_job_level),
   amount:amt,dotEst:num(p.dot_est),sc:num(p.sc_damage),scCount:int(p.sc_count),deaths:int(p.deaths),active_secs:num(p.active_secs),
   active:Math.max(0,Math.min(100,num(p.active_secs)*100/dur)),
   buckets:arr(p[metric+'_b']).slice(0,86400).map(function(v){return num(v);})};})
  .filter(function(r){return r.amount>0||metric=='dealt';});
 rs.sort(function(a,b){return b.amount-a.amount||a.name.localeCompare(b.name);});
 // Damage Done: rows are personal damage; share denominator and
 // Total are personal + skillchain, DPS per player is personal.
 var personal=total,sc=metric=='dealt'?scTotalOf(F):0;
 total=personal+sc;
 rs.forEach(function(r,i){r.color=COLORS[i%COLORS.length];
  r.pct=total?r.amount*100/total:0;r.dps=r.amount/dur;});
 return{rows:rs,total:total,personal:personal,sc:sc,
  scCount:metric=='dealt'?scCountOf(F):0,dur:dur};}

function tableHtml(F,metric,unit){
 var d=metricRows(F,metric),max=Math.max(d.rows.length?d.rows[0].amount:1,d.sc||0),showSc=metric=='dealt';
 var h='<table><thead><tr><th>Share %</th><th>Name</th><th class="amt">Amount</th>'+(showSc?'<th>SC closed</th>':'')+'<th>Active</th><th>'+esc(unit)+'</th><th>Deaths</th></tr></thead><tbody>';
 d.rows.forEach(function(r){
  var bar=max>0?Math.max(0,Math.min(100,r.amount*100/max)):0;
  h+='<tr'+(typeof routePlayer!='undefined'&&routePlayer&&r.name==routePlayer?' class="hl"':'')+'><td class="parse" style="color:'+parseColor(r.pct)+'">'+Math.round(num(r.pct))+'</td><td style="color:'+r.color+'">'+playerLink(r.name,null,r.color)+(r.job?' <span class="note">'+esc(jobLabel(r))+'</span>':'')+(r.dotEst>0?' <span class="note">incl. '+fmtAmt(r.dotEst)+' est. DoT</span>':'')+
  '</td><td class="amt"><span class="pct">'+num(r.pct).toFixed(2)+'%</span><span class="barwrap"><span class="bar" style="width:'+
  bar+'%;background:'+r.color+'"></span></span>'+fmtAmt(r.amount)+
  '</td>'+(showSc?'<td class="num">'+(r.sc?fmtN(r.sc)+(r.scCount?' x'+int(r.scCount):''):'—')+'</td>':'')+
  '<td class="num">'+num(r.active).toFixed(2)+'%</td><td class="dps">'+fmtN(r.dps)+'</td><td class="num">'+int(r.deaths)+'</td></tr>';});
 if(showSc&&d.sc>0){var scPct=d.total?d.sc*100/d.total:0;
  var scBar=max>0?Math.max(0,Math.min(100,d.sc*100/max)):0;
  h+='<tr class="skillchain"><td class="parse" style="color:'+parseColor(scPct)+'">'+Math.round(scPct)+
   '</td><td>Skillchain</td><td class="amt"><span class="pct">'+scPct.toFixed(2)+
   '%</span><span class="barwrap"><span class="bar" style="width:'+scBar+
   '%;background:#e8d44d"></span></span>'+fmtAmt(d.sc)+
   '</td><td class="num">'+fmtN(d.sc)+(d.scCount?' x'+int(d.scCount):'')+
   '</td><td class="num">—</td><td class="dps">'+fmtN(d.sc/d.dur)+
   '</td><td class="num">—</td></tr>';}
 h+='<tr class="total"><td class="parse" style="color:#e8d44d">100</td><td>Total</td><td class="amt"><span class="pct">100%</span>'+fmtAmt(d.total)+
  '</td>'+(showSc?'<td class="num">'+fmtN(d.sc)+(d.scCount?' x'+int(d.scCount):'')+'</td>':'')+'<td class="num">'+int(d.dur)+'s</td><td class="dps">'+fmtN(d.total/d.dur)+'</td><td></td></tr></tbody></table>';
 return h+(showSc?'<p class="note">Personal DPS excludes skillchains; includes estimated DoT ticks (Helix/Dia/Bio/Poison/elemental) where shown. Skillchain damage is its own row above; SC closed shows how much each player closed (amount x count), but that damage is not credited to them. Personal + Skillchain = Total, so the table reconciles - unlike parsers that credit skillchain damage to the closer.</p>':'');}

function deathsHtml(F){F=obj(F);
 var h='<table><thead><tr><th>Time</th><th>Name</th><th>Cause</th><th>Death recap (last 15s)</th></tr></thead><tbody>';
 if(!arr(F.deaths).length)h+='<tr><td colspan="4">No deaths. Clean.</td></tr>';
 arr(F.deaths).forEach(function(d){d=obj(d);
  h+='<tr><td>'+esc(d.at)+'</td><td>'+playerLink(d.name)+'</td><td>'+esc(d.cause)+'</td><td>'+
  (arr(d.recap).length?arr(d.recap).map(function(x){return esc(x);}).join('<br>')
   :'<span class="note">no recap recorded</span>')+'</td></tr>';});
 return h+'</tbody></table>';}

function normalizeSc(F){
 // Skillchain separation for display. First the existing
 // dedupe: pre-v1.10.8 uploads credited the same skillchain to
 // every participant (Darksyn 35,337 x4 + Rygor 30,626 x3 = one
 // set of chains counted twice, total 217k) - remove duplicate
 // SC events (same amount within 2s) from the duplicate
 // holder's dealt/SC/parse/buckets. Then, old uploads (no
 // sc_separate) counted SC inside dealt, so subtract each
 // player's remaining sc_damage from dealt (floor 0): dealt is
 // personal damage, SC shows as its own row. New uploads set
 // sc_separate:true with dealt already personal and sc_damage
 // = SC closed per player (+ top-level party total), so no
 // subtraction there. All amounts coerced: a crafted
 // fight.json cannot smuggle strings into the math.
 if(!F||typeof F!='object'||F._scNorm)return F;F._scNorm=1;
 var seen=[],dups=[];
 arr(F.events).forEach(function(ev){ev=obj(ev);
  var amt=num(ev.amt),at=num(ev.at);
  if(ev.kind!='skillchain'||!(amt>0))return;
  var dup=seen.some(function(s){return s.amt===amt&&Math.abs(s.at-at)<=2;});
  if(dup)dups.push({who:ev.who,amt:amt,at:at});else seen.push({amt:amt,at:at});});
 dups.forEach(function(ev){
  var p=arr(F.party).filter(function(x){return obj(x).name===ev.who;})[0];
  if(!p)return;
  p.dealt=Math.max(0,num(p.dealt)-ev.amt);
  p.sc_damage=Math.max(0,num(p.sc_damage)-ev.amt);
  p.sc_count=Math.max(0,num(p.sc_count)-1);
  if(obj(p.parse).skillchain){
   p.parse.skillchain.damage=Math.max(0,num(p.parse.skillchain.damage)-ev.amt);
   p.parse.skillchain.tally=Math.max(0,num(p.parse.skillchain.tally)-1);}
  var b=arr(p.dealt_b),at=int(ev.at);
  for(var s=Math.max(0,at-1);s<=at+1;s++){
   if(num(b[s])>=ev.amt){b[s]=num(b[s])-ev.amt;break;}}});
 if(F.sc_separate!==true)arr(F.party).forEach(function(p){
  if(p&&typeof p=='object')
   p.dealt=Math.max(0,num(p.dealt)-Math.max(0,num(p.sc_damage)));});
 return F;}

function wsRows(F){
 // v1.10.8 ws_all: every friendly's WS. Older uploads only
 // have the uploader's ws_efficiency + ws timeline events -
 // rebuild rows from events so the tab is not empty on the
 // other client's copy of the same fight. Every numeric field
 // is coerced here so renderers never interpolate raw JSON.
 F=obj(F);
 function clean(w){w=obj(w);return{at:num(w.at),who:w.who,name:w.name,
  dmg:num(w.dmg),sc:num(w.sc),tp:num(w.tp),miss:!!w.miss,
  interval:(w.interval==null?null:num(w.interval))};}
 if(arr(F.ws_all).length)return arr(F.ws_all).map(clean);
 var scByKey={};
 arr(F.events).forEach(function(ev){ev=obj(ev);
  if(ev.kind=='skillchain'){
   var k=String(ev.who)+'@'+num(ev.at);
   if(!(k in scByKey))scByKey[k]=num(ev.amt);}});
 var lastByWho={},rows=[];
 arr(F.events).forEach(function(ev){ev=obj(ev);
  if(ev.kind!='ws')return;
  var at=num(ev.at),who=String(ev.who==null?'':ev.who);
  var interval=(who in lastByWho)?at-lastByWho[who]:null;
  lastByWho[who]=at;
  rows.push({at:at,who:ev.who,name:ev.detail,dmg:num(ev.amt),
   sc:scByKey[who+'@'+at]||0,tp:0,miss:false,interval:interval});});
 var e=obj(F.ws_efficiency),me=(obj(F.self_job).name)||F.uploader;
 if(arr(e.list).length&&rows.length){
  var used={};
  arr(e.list).forEach(function(w){w=obj(w);
   for(var i=0;i<rows.length;i++){
    if(used[i]||rows[i].who!==me)continue;
    if(rows[i].at===num(w.at)&&rows[i].name===w.name){
     used[i]=1;rows[i].tp=num(w.tp);rows[i].sc=num(w.sc)||rows[i].sc;
     rows[i].miss=!!w.miss;break;}}});}
 if(!rows.length&&arr(e.list).length){
  rows=arr(e.list).map(function(w){w=obj(w);return clean({at:w.at,who:me,
   name:w.name,dmg:w.dmg,sc:w.sc,tp:w.tp,miss:w.miss,interval:w.interval});});}
 return rows;}

function wsHtml(F){F=obj(F||window.F);
 var e=obj(F.ws_efficiency),rows=wsRows(F);
 if(!rows.length){
  var any=arr(F.party).filter(function(p){
   return obj(obj(p).parse).ws&&num(obj(obj(p).parse).ws.tally);});
  if(any.length){
   var fh='<p class="note">No per-WS rows in this upload; weapon skill totals from parse data (TP not captured):</p>';
   any.forEach(function(p){p=obj(p);var ws=obj(obj(p.parse).ws);
    fh+='<h3>'+playerLink(p.name)+'</h3><p>WS x'+int(ws.tally)+
     ' &middot; total '+fmtN(ws.damage)+' dmg &middot; misses '+int(ws.miss)+'</p>';
    fh+='<table><thead><tr><th>WS</th><th>Uses</th><th>Damage</th><th>Avg</th><th>Max</th><th>Miss</th></tr></thead><tbody>';
    Object.keys(obj(ws.abilities)).map(function(k){return{name:k,a:obj(ws.abilities[k])};})
     .sort(function(x,y){return num(y.a.damage)-num(x.a.damage);})
     .forEach(function(row){var a=row.a;
      fh+='<tr><td>'+esc(row.name)+'</td><td>'+int(a.tally)+'</td><td class="num">'+fmtN(a.damage)+
       '</td><td class="num">'+fmtN(num(a.damage)/Math.max(1,num(a.tally)-num(a.miss)))+
       '</td><td class="num">'+fmtN(a.max)+'</td><td>'+int(a.miss)+'</td></tr>';});
    fh+='</tbody></table>';});
   return fh;}
  return '<p class="note">No weapon skills recorded in this fight.</p>';}
 var h='',partySet=partyNameSet(F);
 if(num(e.count))h+='<p>'+playerLink((obj(F.self_job).name)||F.uploader)+' (uploader)'+
  ': WS x'+int(e.count)+' &middot; avg '+fmtN(e.avg_dmg)+' dmg'+
  ' &middot; misses '+int(e.misses)+'</p>';
 h+='<p class="note">All party weapon skills.</p>';
 h+='<table><thead><tr><th>At</th><th>Who</th><th>WS</th><th style="text-align:center">Damage</th><th style="text-align:center">SC</th><th style="text-align:center">Interval</th></tr></thead><tbody>';
 rows.forEach(function(w){
  h+='<tr><td>'+fmtT(w.at)+'</td><td>'+actorLink(w.who,partySet)+'</td><td>'+esc(w.name)+(w.miss?' MISS':'')+
  '</td><td style="text-align:center">'+fmtN(w.dmg)+'</td><td style="text-align:center">'+fmtN(w.sc)+
  '</td><td style="text-align:center">'+
  (w.interval==null?'-':int(w.interval)+'s')+'</td></tr>';});
 return h+'</tbody></table>';}

function buffsHtml(F){F=obj(F);
 var dur=Math.min(86400,Math.max(1,num(F.sample_secs)||num(F.duration)||1));
 var groups=obj(F.party_buffs);
 if(!Object.keys(groups).length&&Object.keys(obj(F.buffs)).length)groups={'You':obj(F.buffs)};
 var h='<p class="note">Buff uptime by player (trust buffs may not be reported).</p>';
 var names=Object.keys(groups).sort();
 if(!names.length)return h+'<p>No buff data.</p>';
 function buffTable(who,map,color){
  var bs=Object.keys(obj(map)).map(function(k){return{name:k,secs:num(map[k])};})
   .sort(function(a,b){return b.secs-a.secs;});
  if(!bs.length)return '';
  var t='<h3>'+(who=='You'?playerLink(F.uploader,'You'):playerLink(who))+'</h3><table><thead><tr><th>Buff</th><th class="amt">Uptime</th></tr></thead><tbody>';
  bs.forEach(function(b){var p=Math.max(0,Math.min(100,b.secs*100/dur));
   t+='<tr><td>'+esc(b.name)+'</td><td class="amt"><span class="pct">'+p.toFixed(1)+
   '%</span><span class="barwrap"><span class="bar" style="width:'+p+'%;background:'+color+'"></span></span>'+
   int(b.secs)+'s</td></tr>';});
  return t+'</tbody></table>';}
 names.forEach(function(who){h+=buffTable(who,groups[who],'#7cb342');});
 var dg=obj(F.party_debuffs),dn=Object.keys(dg).filter(function(k){return Object.keys(obj(dg[k])).length;}).sort();
 if(dn.length){h+='<h3>Debuff uptime by player</h3>';
  dn.forEach(function(who){h+=buffTable(who,dg[who],'#e87fb1');});}
 return h;
}

function idleGaps(F,p){F=obj(F);p=obj(p);
 var dur=Math.min(86400,Math.max(0,int(F.duration))),gaps=[],start=null;
 for(var s=0;s<dur;s++){var v=num(arr(p.dealt_b)[s]);
  if(v<=0&&start===null)start=s;
  if((v>0||s==dur-1)&&start!==null){var end=v>0?s:s+1;
   if(end-start>=5)gaps.push(fmtT(start)+'-'+fmtT(end)+' ('+(end-start)+'s)');start=null;}}
 return gaps;}

function timelineHtml(F){F=obj(F);
 var dur=Math.min(86400,Math.max(1,num(F.duration)||1));
 var h='<h3>Phases</h3>';
 if(!arr(F.phases).length)h+='<p class="note">No phase markers. In game: //vana phase Aminon 75% at each phase change.</p>';
 else{h+='<table><thead><tr><th>At</th><th>Phase</th><th>Phase DPS (to next)</th></tr></thead><tbody>';
  arr(F.phases).forEach(function(ph,i){ph=obj(ph);
   var at=Math.max(0,int(ph.at));
   var end=i+1<arr(F.phases).length?Math.max(at,int(obj(arr(F.phases)[i+1]).at)):dur,tot=0;
   arr(F.party).forEach(function(p){var b=arr(obj(p).dealt_b);
    for(var s=at;s<Math.min(end,86400);s++)tot+=num(b[s]);});
   h+='<tr><td>'+fmtT(at)+'</td><td>'+esc(ph.name)+'</td><td>'+fmtN(tot/Math.max(1,end-at))+'</td></tr>';});
  h+='</tbody></table>';}
 h+='<h3>Idle gaps per player (5s+ no damage)</h3><table><thead><tr><th>Name</th><th>Gaps</th></tr></thead><tbody>';
 arr(F.party).forEach(function(p){p=obj(p);var g=idleGaps(F,p);
  h+='<tr><td>'+playerLink(p.name)+'</td><td>'+(g.length?g.join(', '):'none')+'</td></tr>';});
 h+='</tbody></table><h3>Mechanic timeline</h3><p>'+
  ['all','mechanic','ws','ja','skillchain','death','spike'].map(function(k){
   return '<button'+(TL_BTN_CLASS?' class="'+TL_BTN_CLASS+'"':'')+' data-tl="'+k+'"'+((window._tlFilter||'all')==k?' style="color:#fff;border-color:#7ec8f7"':'')+'>'+k+'</button>';}).join(' ')+'</p>'+
  '<table><thead><tr><th>At</th><th>Kind</th><th>Who</th><th>Detail</th><th>Amount</th></tr></thead><tbody>';
 var seenSc={},shown=0,partySet=partyNameSet(F);
 // Condense AoE enemy moves: one action packet logs a mechanic
 // event per friendly hit (Havoc Spiral x6 etc). Merge same
 // who+move within 2s into one row, amount summed, hits shown.
 var condensed=[];
 arr(F.events).forEach(function(raw){var ev=obj(raw);
  if(ev.kind=='mechanic'){
   var base=String(ev.detail==null?'':ev.detail).replace(/ on .+$/,'');
   var last=condensed[condensed.length-1];
   if(last&&last.kind=='mechanic'&&last.who==ev.who&&
      last._base==base&&Math.abs(num(ev.at)-num(last.at))<=2){
    last.amt=num(last.amt)+num(ev.amt);
    last.hits=(last.hits||1)+(num(ev.hits)>0?num(ev.hits):1);
    last.detail=base;return;}
   var copy={};for(var k in ev)copy[k]=ev[k];
   copy._base=base;condensed.push(copy);return;}
  condensed.push(ev);});
 condensed.filter(function(ev){var tf=window._tlFilter||'all';return tf=='all'||obj(ev).kind==tf;}).forEach(function(ev){ev=obj(ev);
  var amt=num(ev.amt),at=num(ev.at);
  if(ev.kind=='skillchain'){
   // pre-v1.10.8 uploads credited the same SC to every
   // participant; show it once
   var k=amt+'@'+Math.round(at/2);
   if(seenSc[k])return;seenSc[k]=1;}
  var detail=ev.detail==null?'':String(ev.detail);
  if(ev.kind=='skillchain'&&detail&&detail.indexOf('(')<0&&
     ['Light','Darkness','Gravitation','Fragmentation','Distortion','Fusion','Compression','Liquefaction','Induration','Reverberation','Transfixion','Scission','Detonation','Impaction','Radiance','Umbra'].indexOf(detail)<0)
   detail='closed by '+detail;
  shown++;
  var detailHtml=detail.indexOf('closed by ')==0?
   'closed by '+playerLink(detail.slice(10)):esc(detail);
  if(ev.kind=='ws'&&num(ev.tp)>0)detailHtml+=' <span class="note">(TP '+fmtN(num(ev.tp))+')</span>';
  if(num(ev.hits)>1)detailHtml+=' <span class="note">×'+fmtN(num(ev.hits))+' hits</span>';
  var rowCls=ev.kind=='ws'?' class="tl-ws"':ev.kind=='skillchain'?' class="tl-sc"':'';
  h+='<tr'+rowCls+'><td>'+fmtT(at)+'</td><td>'+esc(ev.kind)+'</td><td>'+actorLink(ev.who,partySet)+'</td><td>'+detailHtml+'</td><td class="num">'+(amt?fmtN(amt):'')+'</td></tr>';});
 if(!shown)h+='<tr><td colspan="5">No timeline events recorded.</td></tr>';
 return h+'</tbody></table>';}

function normTarget(t){return String(t==null?'':t).toLowerCase().replace(/\s+/g,' ').trim();}

function delKeysStored(){
 try{var o=JSON.parse(localStorage.getItem(DELKEY_STORE)||'{}');
  return (o&&typeof o=='object')?o:{};}catch(e){return{};}
}

function delKeyRememberOn(){
 var box=document.getElementById('rememberdelkey');
 return !!(box&&box.checked);
}

function delKeyUi(){
 var stored=delKeysStored(),has=Object.keys(stored).length>0,optin=false;
 try{optin=localStorage.getItem(DELKEY_OPTIN)=='1';}catch(e){}
 var box=document.getElementById('rememberdelkey');
 if(box)box.checked=optin||has;
 var btn=document.getElementById('cleardelkey');
 if(btn)btn.style.display=has?'':'none';
}

function delKeyClearAll(){
 try{localStorage.removeItem(DELKEY_STORE);
  localStorage.removeItem(DELKEY_OPTIN);}catch(e){}
 _delKey=null;_delKeyPlayer=null;
 var box=document.getElementById('rememberdelkey');
 if(box)box.checked=false;
 delKeyUi();
}

function delKeyForget(player){
 var stored=delKeysStored();
 if(stored[player]){delete stored[player];
  try{if(Object.keys(stored).length)
    localStorage.setItem(DELKEY_STORE,JSON.stringify(stored));
   else localStorage.removeItem(DELKEY_STORE);}catch(e){}}
 if(_delKeyPlayer==player){_delKey=null;_delKeyPlayer=null;}
 delKeyUi();
}

function delKeyRemember(player,key){
 if(!delKeyRememberOn())return;
 var stored=delKeysStored();stored[player]=key;
 try{localStorage.setItem(DELKEY_STORE,JSON.stringify(stored));
  localStorage.setItem(DELKEY_OPTIN,'1');}catch(e){}
 delKeyUi();
}

/* Delete modal: built with createElement/textContent only (no
   innerHTML), password-type key input, remember opt-in. The key is
   never rendered, logged, or put in a URL. */
function showDeleteModal(summary,storedAdmin,storedKey,onConfirm,onClear){
 var old=document.getElementById('delmodal');if(old)old.remove();
 var ov=document.createElement('div');ov.id='delmodal';
 ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:9999;display:flex;align-items:center;justify-content:center';
 var box=document.createElement('div');
 box.style.cssText='background:#161616;color:#ddd;border:1px solid #444;border-radius:6px;padding:20px;max-width:420px;width:90%;font-family:Segoe UI,Arial,sans-serif';
 function el(tag,text,css){var e=document.createElement(tag);
  if(text)e.textContent=text;if(css)e.style.cssText=css;box.appendChild(e);return e;}
 el('h3','Delete this fight?','margin:0 0 8px;color:#fff');
 el('p',summary,'margin:0 0 12px;color:#bbb');
 var adminSel=null,keyIn=null;
 if(storedKey){
  el('p','Using remembered admin DELETE_KEY for '+storedAdmin+'.',
   'margin:0 0 12px;color:#7ee787');
 }else{
  el('label','Admin player','display:block;margin:0 0 4px;color:#999');
  adminSel=document.createElement('select');
  adminSel.style.cssText='width:100%;background:#0f0f0f;color:#ddd;border:1px solid #444;padding:8px;margin:0 0 10px';
  DELETE_ADMINS.forEach(function(a){var o=document.createElement('option');
   o.value=a;o.textContent=a;adminSel.appendChild(o);});
  adminSel.value=DELETE_ADMINS[0];box.appendChild(adminSel);
  el('label','Admin DELETE_KEY (not your upload key)',
   'display:block;margin:0 0 4px;color:#999');
  keyIn=document.createElement('input');keyIn.type='password';
  keyIn.autocomplete='off';keyIn.id='delmodalkey';
  keyIn.style.cssText='width:100%;box-sizing:border-box;background:#0f0f0f;color:#ddd;border:1px solid #444;padding:8px;margin:0 0 10px';
  box.appendChild(keyIn);
 }
 var remLabel=el('label',null,'display:block;margin:0 0 12px;color:#bbb;cursor:pointer');
 var rem=document.createElement('input');rem.type='checkbox';
 rem.id='delmodalremember';
 rem.checked=storedKey?true:delKeyRememberOn();
 remLabel.appendChild(rem);
 remLabel.appendChild(document.createTextNode(
  ' Remember delete key on this browser'));
 var err=el('p','','margin:0 0 8px;color:#ff8a8a;min-height:1em');
 var row=el('div',null,'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap');
 function btn(text,css){var b=document.createElement('button');b.type='button';
  b.textContent=text;b.style.cssText=css;row.appendChild(b);return b;}
 var base='border:1px solid #555;border-radius:4px;padding:8px 14px;cursor:pointer;font-size:14px;';
 if(Object.keys(delKeysStored()).length){
  var clr=btn('Clear remembered key',base+'background:#1c1c1c;color:#ddd;margin-right:auto');
  clr.onclick=function(){delKeyClearAll();ov.remove();if(onClear)onClear();};
 }
 var cancel=btn('Cancel',base+'background:#1c1c1c;color:#ddd');
 var del=btn('Delete',base+'background:#7a1f1f;color:#fff;border-color:#a33');
 function close(){ov.remove();}
 cancel.onclick=close;
 ov.onclick=function(e){if(e.target===ov)close();};
 ov.onkeydown=function(e){if(e.key==='Escape')close();
  if(e.key==='Enter'&&keyIn)del.click();};
 del.onclick=function(){
  var admin=storedKey?storedAdmin:adminSel.value;
  var key=storedKey?storedKey:(keyIn?(keyIn.value||'').trim():'');
  if(!key){err.textContent='Enter the admin DELETE_KEY.';return;}
  var pageBox=document.getElementById('rememberdelkey');
  if(pageBox)pageBox.checked=rem.checked;
  try{if(rem.checked)localStorage.setItem(DELKEY_OPTIN,'1');
   else localStorage.removeItem(DELKEY_OPTIN);}catch(e){}
  if(!rem.checked&&storedKey)delKeyForget(admin);
  if(pageBox)pageBox.checked=rem.checked;
  close();onConfirm(admin,key);
 };
 ov.appendChild(box);document.body.appendChild(ov);
 if(keyIn)keyIn.focus();else del.focus();
}
function rolling(buckets,dur){
 var out=[],sum=0,b=arr(buckets);
 if(dur==null)dur=b.length;
 for(var s=0;s<dur;s++){sum+=num(b[s]);
  if(s>=10)sum-=num(b[s-10]);
  out.push(sum/Math.min(10,s+1));}
 return out;}
