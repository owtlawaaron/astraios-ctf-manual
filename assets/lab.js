/* ============================================================================
   LAB-NOTEBOOK 本編ロジック（play.html 用）。window.STAGES を描画する。
   ============================================================================ */
(function(){
"use strict";
var STAGES = window.STAGES || [];
function djb2(s){var h=5381;for(var i=0;i<s.length;i++){h=((h*33)+s.charCodeAt(i))>>>0;}return h;}
function esc(x){return String(x).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");}
var $=function(s){return document.querySelector(s);};

var SOLVED_KEY="labnb_solved_v1";
var solved=new Set(JSON.parse(localStorage.getItem(SOLVED_KEY)||"[]"));
var active=0, revealed={}, timers={};
var RELEASE_SECONDS=300; // 本番5分。[demo]で短縮可

// 起動時、URL ?s=NN で開始セクション指定（ツール一覧やgmail入手後の誘導用）
(function(){var m=/[?&]s=(\d+)/.exec(location.search); if(m){var i=parseInt(m[1],10)-1; if(i>=0&&i<STAGES.length) active=i;}})();

function persist(){localStorage.setItem(SOLVED_KEY,JSON.stringify(Array.from(solved)));}
function isUnlocked(i){return i===0 || solved.has(STAGES[i-1].id);}
function nodeState(i){ if(solved.has(STAGES[i].id))return"solved"; if(isUnlocked(i))return"open"; return"locked"; }
function lockSVG(st){
  if(st==="solved") return '<svg class="lk" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>';
  if(st==="open")   return '<svg class="lk" viewBox="0 0 16 16"><rect x="3" y="8" width="10" height="6"/><path d="M5 8V5a3 3 0 0 1 6 0"/></svg>';
  return '<svg class="lk" viewBox="0 0 16 16"><rect x="3" y="8" width="10" height="6"/><path d="M5 8V6a3 3 0 0 1 6 0v2"/></svg>';
}
function stepBox(text){ return '<div class="step"><div class="lab">手を動かす</div><div class="do">'+text+'</div></div>'; }

function renderTree(){
  var t=$("#tree"); t.innerHTML="";
  STAGES.forEach(function(s,i){
    var st=nodeState(i);
    var el=document.createElement("div");
    el.className="node "+(i===active?"active ":"")+(st==="locked"?"locked ":"")+(st==="solved"?"solved":"");
    el.innerHTML=lockSVG(st)+'<span class="code">'+s.code+'</span><span class="ttl">'+(st==="locked"?"████████":s.title)+'</span>';
    if(st!=="locked"){ el.onclick=function(){ active=i; render(); }; }
    t.appendChild(el);
  });
  var done=STAGES.filter(function(s){return solved.has(s.id);}).length;
  $("#treeMeta").innerHTML="記録: "+done+" / "+STAGES.length+"<br>未送信の観察あり";
  $("#pbar").style.width=(done/STAGES.length*100)+"%";
  $("#pmeta").textContent=done+" / "+STAGES.length+" 記録済";
}

var BIG_GOAL="人工衛星〈ヘーリオス〉の軌道を、遠隔で書き換える";
function renderMain(){
  var s=STAGES[active], m=$("#main"), html="";
  // ミッションボード：最終目標は据え置き、目の前の目標はセクターごとに更新
  html+='<div class="mission">'
    +'<div class="mrow"><span class="ml">最終目標</span><span class="mg">'+BIG_GOAL+'</span></div>'
    +'<div class="mrow now"><span class="ml">目の前の目標</span><span class="mg">'+(s.goal||'')+'</span></div>'
    +'<div class="msector"><span>'+(s.sector||s.code)+'</span><span class="mcount">SECTOR '+(active+1)+' / '+STAGES.length+(solved.has(s.id)?'　✓ 達成':'')+'</span></div>'
    +'</div>';
  html+='<p class="stage-tag">'+s.code+(s.phase?'　/　'+s.phase:'')+'</p>';
  html+='<h1 class="stage-h">'+s.title+'</h1>';
  html+='<div class="tags">'+s.tags.map(function(t){return '<span class="tag">'+t+'</span>';}).join("")+'</div>';

  // 地の文（GMナラティブ）
  html+='<blockquote class="narrative">'+s.intro.map(function(p){
    if(p.notice) return '<p class="notice">'+p.notice+'</p>';
    if(p.indent) return '<p class="indent">'+p.indent+'</p>';
    return '<p>'+p.p+'</p>';
  }).join("")+'</blockquote>';

  // 手順（地の文の下に、手を動かす余白）
  if(s.steps && s.steps.length){ s.steps.forEach(function(st){ html+=stepBox(st); }); }

  // 観察ログ（段階開示）
  var rc=revealed[s.id]||0;
  html+='<hr class="section-rule"><p class="sub-h">観察ログ（少しずつ開く）</p><div id="logs">';
  for(var k=0;k<rc;k++){
    var h=s.hints[k];
    html+='<div class="log-entry '+(h.indent?"indent":"")+'"><span class="time">['+h.t+']</span><span class="body'+(h.indent?" meta":"")+'">'+h.body+'</span></div>';
    if(h.step) html+=stepBox(h.step);
  }
  html+='</div>';
  if(rc<s.hints.length){
    html+='<div style="margin-top:var(--space-4)"><button class="btn" id="moreBtn">次の観察を記録する  ＋</button></div>';
  } else {
    if(s.evidence) s.evidence.forEach(function(ev,idx){
      html+='<figure class="evidence"><figcaption class="label">'+ev.label+'</figcaption><button class="copy" data-i="'+idx+'">コピー</button><pre id="ev'+idx+'">'+esc(ev.code)+'</pre></figure>';
    });
    if(s.inknote) html+='<p class="ink-note">'+s.inknote+'</p>';
    if(s.redact) html+='<p style="margin-top:var(--space-4)">'+s.redact.replace(/█+/g,function(b){return '<span class="redact" aria-label="redacted">'+b+'</span>';})+'</p>';
  }

  // フラグ照合 or 賞賛
  if(solved.has(s.id)){
    html+=praiseHTML(s);
  } else {
    html+='<div class="gate"><p class="sub-h" style="margin:0">このセクションのフラグを記録する</p>'
      +'<div class="row"><input id="flagIn" placeholder="HELIOS{...} / ..." autocomplete="off" spellcheck="false">'
      +'<button class="btn" id="flagBtn">照合</button></div><div class="res" id="flagRes"></div></div>';
    // それでも進めない時：5分後に解法録画
    html+='<hr class="section-rule"><p class="sub-h">それでも、手が止まったままなら</p>'
      +'<div class="release"><p class="lead">あなたが動けないなら、観察者の手元の記録が開く。あと——</p>'
      +'<div><span class="count" id="cd">--:--</span><span class="demo" id="demoSkip">[demo] 残りを8秒に</span></div>'
      +'<div id="solWrap"></div></div>';
  }

  m.innerHTML=html; bindMain();
}

function praiseHTML(s){
  var pr=s.praise||{};
  var nextStage=(active<STAGES.length-1);
  return '<div class="praise"><div class="tag-got">'+(pr.tag||("FLAG "+s.id+" / 取得"))+'</div>'
    + '<p class="cheer">'+(pr.cheer||"やりましたね、フラグ取得です！")+'</p>'
    + (pr.next?'<p class="next">'+pr.next+'</p>':'')
    + (nextStage?'<div style="margin-top:var(--space-4)"><button class="btn" id="goNext">→ 次の観察へ</button></div>':'')
    + '</div>';
}

function bindMain(){
  var s=STAGES[active];
  var more=$("#moreBtn"); if(more) more.onclick=function(){ revealed[s.id]=(revealed[s.id]||0)+1; renderMain(); };
  document.querySelectorAll(".evidence .copy").forEach(function(b){
    b.onclick=function(){ var c=s.evidence[+b.dataset.i].code; if(navigator.clipboard) navigator.clipboard.writeText(c);
      var o=b.textContent; b.textContent="記録した"; setTimeout(function(){b.textContent=o;},1200); };
  });
  var fb=$("#flagBtn"); if(fb) fb.onclick=submitFlag;
  var fi=$("#flagIn"); if(fi) fi.addEventListener("keydown",function(e){ if(e.key==="Enter") submitFlag(); });
  var gn=$("#goNext"); if(gn) gn.onclick=function(){ if(active<STAGES.length-1){active++;render();} };
  if(!solved.has(s.id) && $("#cd")) startTimer(s);
}

function submitFlag(){
  var s=STAGES[active], fi=$("#flagIn"), res=$("#flagRes");
  var v=(fi.value||"").trim(); if(!v){ res.textContent="入力がない。"; return; }
  var probe = s.ci ? v.toLowerCase() : v;
  if(djb2(probe)===s.flagHash){ solved.add(s.id); persist(); renderTree(); renderMain(); }
  else { res.textContent="まだ合っていない。観察を続けよう。"; }
}

function fmt(x){var m=Math.floor(x/60),y=x%60;return (m<10?"0":"")+m+":"+(y<10?"0":"")+y;}
function startTimer(s){
  var T=timers[s.id]||(timers[s.id]={sec:RELEASE_SECONDS,released:false,handle:null});
  function tick(){ var cd=$("#cd"); if(!cd) return; cd.textContent=T.released?"解放済":fmt(T.sec);
    if(!T.released && T.sec<=0){ T.released=true; showSolution(); return; } if(!T.released) T.sec--; }
  if(T.released){ var cd=$("#cd"); if(cd) cd.textContent="解放済"; showSolution(); return; }
  if(T.handle) clearInterval(T.handle); tick();
  T.handle=setInterval(function(){ if(STAGES[active].id!==s.id){clearInterval(T.handle);return;} tick(); },1000);
  var sk=$("#demoSkip"); if(sk) sk.onclick=function(){ T.sec=8; };
}
function showSolution(){
  var w=$("#solWrap"); if(!w) return;
  w.innerHTML='<div class="video-ph"><span class="pl"></span><span>録画 §'+STAGES[active].id+' / 観察者による再現</span>'
    +'<span style="color:hsl(210,8%,55%)">（本番ではここに、実際に解く画面録画が入る）</span></div>'
    +'<p class="ink-note" style="margin-top:var(--space-3)">あなたはすでに気づいてしまった。気づいた以上、観察は始まっている。</p>';
}

function render(){
  Object.keys(timers).forEach(function(id){ if(timers[id].handle && STAGES[active].id!==id) clearInterval(timers[id].handle); });
  renderTree(); renderMain();
  var bp=$("#blPrev"), bn=$("#blNext");
  bp.className="backlink"+(active>0?"":" disabled");
  bp.textContent=active>0?("← "+STAGES[active-1].code+" "+(isUnlocked(active-1)?STAGES[active-1].title:"████")):"← 最初の観察";
  bp.onclick=active>0?function(){active--;render();}:null;
  var canNext=active<STAGES.length-1 && isUnlocked(active+1);
  bn.className="backlink"+(canNext?"":" disabled");
  bn.textContent=canNext?("→ "+STAGES[active+1].code+" "+STAGES[active+1].title):"→ 未解放";
  bn.onclick=canNext?function(){active++;render();}:null;
}
render();
})();
