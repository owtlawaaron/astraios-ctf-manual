/* ============================================================================
   map.html ロジック：観察者の整理盤（相関図＋断片クラウド＋道具一覧）。
   進捗 labnb_solved_v1 に応じて ███ が判明していく。
   ノードをタップ → 偵察で拾った断片が「雲のように」展開（map.css .cl-frags）。
   ・先頭に "lead"：最重要情報への伏線コメントを常時表示（戦略フレーム）。
   ・残りの断片はクイズで一括解放。フリー入力で答え、正解＝全アンロック。
   ・2回まちがえると照合系統が一時閉鎖し、待つしかなくなる（逆境で自力整理を促す）。
   ・該当フラグ取得済み or クイズ突破を localStorage に保存。
   検証用：URL ?demo=1 で閉鎖の待ち時間を 1/50 に圧縮、各クラウドに[demo]解錠を表示。
   ※ ツールURLは Render 公開URL（helios-ctf-*.onrender.com）。ローカル検証時は各 127.0.0.1 ポートへ戻す。
   ============================================================================ */
(function(){
"use strict";
var solved=new Set(JSON.parse(localStorage.getItem("labnb_solved_v1")||"[]"));
function known(need){ return !need || solved.has(need); }

var DEMO=/[?&]demo=1/.test(location.search);
var SCALE=DEMO?0.02:1;          // 閉鎖待ちの圧縮（検証用）
var MAX_WRONG=2;                // これだけ間違えると閉鎖
var LOCK_SECONDS=180;           // 閉鎖の待ち時間（既定3分）

var UNLOCK_KEY="labnb_cloud_unlocked_v1";
var LOCK_KEY="labnb_cloud_lock_v1";
var cloudUnlocked=new Set(JSON.parse(localStorage.getItem(UNLOCK_KEY)||"[]"));
var lockState=JSON.parse(localStorage.getItem(LOCK_KEY)||"{}");
function saveUnlock(){ localStorage.setItem(UNLOCK_KEY,JSON.stringify(Array.from(cloudUnlocked))); }
function saveLock(){ localStorage.setItem(LOCK_KEY,JSON.stringify(lockState)); }

// --- ノード（x,y は左上。w=150,h=44）---
var W=150,H=44;
var NODES={
  you:    {x:30,  y:185, t:"あなた",            s:"観察者", need:""},
  pr:     {x:210, y:95,  t:"広報サイト",        s:"入口",   need:"", href:"https://helios-ctf-portal.onrender.com/"},
  portal: {x:210, y:280, t:"旧会員ポータル/API",s:"SQLi",   need:"01", href:"https://helios-ctf-portal.onrender.com/old-page/index.html"},
  kiryu:  {x:420, y:30,  t:"桐生 遥",           s:"学生代表", need:"01"},
  asagiri:{x:420, y:185, t:"朝霧 修平",         s:"責任者・日記", need:""},
  diary:  {x:620, y:185, t:"朝霧の日記",        s:"つづる", need:"03", href:"https://helios-ctf-diary.onrender.com/"},
  console:{x:800, y:95,  t:"管制コンソール",    s:"JWT",    need:"03", href:"https://helios-ctf-console.onrender.com/"},
  helios: {x:800, y:280, t:"ヘーリオス",        s:"衛星・目標", need:"", target:true}
};
var EDGES=[
  {a:"you",b:"pr",      l:"偵察",            need:""},
  {a:"pr",b:"portal",   l:"改修前/Wayback",  need:"01"},
  {a:"portal",b:"asagiri", l:"SQLi",         need:"02"},
  {a:"kiryu",b:"asagiri",  l:"信頼：直接返信", need:"01"},
  {a:"asagiri",b:"diary",  l:"なりすまし/奪取", need:"03"},
  {a:"diary",b:"console",  l:"接続メモ+helios-1", need:"03"},
  {a:"console",b:"helios", l:"弱JWT→軌道",   need:"04"}
];
function cx(n){return NODES[n].x+W/2;} function cy(n){return NODES[n].y+H/2;}

function renderBoard(){
  var s='<svg viewBox="0 0 960 348" role="img" aria-label="攻撃チェーン相関図">';
  EDGES.forEach(function(e){
    var k=known(e.need), x1=cx(e.a),y1=cy(e.a),x2=cx(e.b),y2=cy(e.b);
    s+='<line class="medge'+(k?"":" unknown")+'" x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'"/>';
    var mx=(x1+x2)/2, my=(y1+y2)/2;
    var label=k?e.l:"▒▒▒"; var w=label.length*8+10;
    s+='<rect class="lbg" x="'+(mx-w/2)+'" y="'+(my-9)+'" width="'+w+'" height="16"/>';
    s+='<text class="melabel'+(k?"":" unknown")+'" x="'+mx+'" y="'+my+'" text-anchor="middle" dominant-baseline="middle">'+label+'</text>';
  });
  Object.keys(NODES).forEach(function(id){
    var n=NODES[id], k=known(n.need);
    var cls="mnode "+(k?"":"unknown ")+(n.target?"target ":"")+(k?"link":"");
    var inner='<rect x="'+n.x+'" y="'+n.y+'" width="'+W+'" height="'+H+'" rx="3"/>'
      +'<text class="nt" x="'+(n.x+12)+'" y="'+(n.y+19)+'">'+(k?n.t:"███████")+'</text>'
      +'<text class="ns" x="'+(n.x+12)+'" y="'+(n.y+34)+'">'+(k?n.s:"未判明")+'</text>'
      +(k?'<text class="pin" x="'+(n.x+W-10)+'" y="'+(n.y+16)+'" text-anchor="end">▸見る</text>':'');
    if(k) s+='<g class="'+cls+'" data-node="'+id+'" tabindex="0" role="button" aria-label="'+n.t+'の断片を開く">'+inner+'</g>';
    else s+='<g class="'+cls+'">'+inner+'</g>';
  });
  s+='</svg>';
  document.getElementById("board").innerHTML=s;
}

/* ----------------------------------------------------------------------------
   断片クラウド
   lead : 常時表示の伏線コメント（最重要への布石）
   quiz : {q, answers[], lockSeconds?}  正解で frags を一括解放
   frags: {info, note, val(無|低|中|高|最重要)}
   resolvedFlag : このフラグ取得済みなら自動解放（＝整理が済んだ段階）
   quiz 無し（you）は常時オープン。
   ---------------------------------------------------------------------------- */
var CLOUD={
  pr:{ title:"広報サイト", href:"https://helios-ctf-portal.onrender.com/", resolvedFlag:"01",
    lead:{ val:"伏線", note:"人工衛星〈ヘーリオス〉が、このサイトの主役だ。だが正面の守りは隙がなく、掴みどころがない。——だとすれば、内側の“誰か一人”を踏み台にするのが早い。" },
    quiz:{ q:"問い：この広報ページで、人工衛星〈ヘーリオス〉に最も近い“人物”は誰か？（人名で答える）",
      answers:["朝霧","あさぎり","asagiri","朝霧修平"] },
    frags:[
      {info:"ニュース欄は外向けの定型文ばかり。", note:"→ 中身は飾り。価値なし。…が、更新者の手癖は残る。一応、棚に。", val:"無"},
      {info:"問い合わせ先は代表メールのみ。個人名は出ていない。", note:"→ 表の窓口は手堅い。正面はあきらめる。", val:"低"},
      {info:"フッターに『更新・メンテナンス情報』。", note:"→ 保守の足あと。“改修”は作り替え。なら“前”が、どこかに残っているかも。", val:"高"},
      {info:"学生代表〈桐生 遥〉の名も載っている。", note:"→ 朝霧が心を許す相手かもしれない。“信頼”は、あとで鍵になる。", val:"中"},
      {info:"責任者〈朝霧 修平〉教授。経歴に『日々の記録を欠かさない』。", note:"→ 衛星に最短で届く“人”。記録魔＝どこかに必ず書き残す。ここを入口に。", val:"最重要"}
    ]
  },

  you:{ title:"あなた",
    lead:{ val:"伏線", note:"侵入者＝あなた。いま手札はゼロ。だが、ゴール（軌道を書き換える権限）から逆算すれば、踏むべき石は見えてくる。" },
    frags:[
      {info:"今いるのは完全な“外側”。正規の権限は何も持っていない。", note:"→ まず敵地を知る。焦らない。", val:"低"},
      {info:"狙いは一つ——衛星の軌道を書き換える管理権限。", note:"→ 直接は届かない。人を経由して内側へ。", val:"中"}
    ]
  },

  portal:{ title:"旧会員ポータル / API", href:"https://helios-ctf-portal.onrender.com/old-page/index.html", resolvedFlag:"02",
    lead:{ val:"伏線", note:"改修前に使われ、今も裏で生きているAPI。“消し忘れ”だ。——そしてこれは、正直すぎる。頼めば、見せたくないものまで答える。" },
    quiz:{ q:"問い：入力をそのまま問い合わせ文に混ぜてしまう、この弱点を突く攻撃の名は？（略称可）",
      answers:["SQLi","SQL injection","SQLインジェクション","インジェクション"] },
    frags:[
      {info:"FAQ確認(plan)は、旧い会員DBを“直接”見ている。", note:"→ 直接なら、頼み方次第で見せたくないものまで出す。", val:"最重要"},
      {info:"plan に普通の値を入れると、対応する一件だけ返る。", note:"→ 一件しか返らない＝継ぎ足して“まとめて返せ”と頼める（UNION）。", val:"高"},
      {info:"会員DBには二百人を超える名前。", note:"→ この中に、朝霧の私用アドレスが一本だけ紛れている。", val:"高"},
      {info:"入力の検証が甘い。", note:"→ 引用符ひとつで、問い合わせの“意味”が変わる。", val:"中"}
    ]
  },

  kiryu:{ title:"桐生 遥", resolvedFlag:"03",
    lead:{ val:"伏線", note:"朝霧が無条件に信用する相手がいる。——本人になる必要はない。“名前”を借りればいい。差出人は、書く側が決められる。" },
    quiz:{ q:"問い：朝霧が必ず直接返信してしまう“差出人”——誰になりすますべきか？（人名で）",
      answers:["桐生","きりゅう","kiryu","桐生遥"] },
    frags:[
      {info:"学生代表〈桐生 遥〉。朝霧からの信頼が厚い。", note:"→ “信頼”そのものが穴になる。", val:"高"},
      {info:"運用メモ：『桐生からの連絡には必ず直接返信する』。", note:"→ 返信させれば、その通信に朝霧のセッションが乗る。", val:"最重要"},
      {info:"メールの“差出人の表示名”は、送る側が自由に書ける。", note:"→ 中身ではなく、見え方を変えるだけでいい。", val:"高"}
    ]
  },

  asagiri:{ title:"朝霧 修平", resolvedFlag:"02",
    lead:{ val:"伏線", note:"この人物が、衛星に最も近い。本命だ。——だが用心深い。正面からは入れない。彼が落とす“油断”を待つしかない。" },
    quiz:{ q:"問い：朝霧の“弱点”——侵入後に宝の地図となる、彼が欠かさない習慣は？",
      answers:["記録","日記","日々の記録","きろく","にっき"] },
    frags:[
      {info:"責任者〈朝霧 修平〉教授。衛星運用の中枢にいる。", note:"→ 最短で衛星に届く“人”。ここを入口に。", val:"最重要"},
      {info:"経歴：『天体観測と、日々の記録を欠かさない』。", note:"→ 記録魔。日記のどこかに“うっかり”が眠る。", val:"高"},
      {info:"見知らぬ相手のメールには用心深い。", note:"→ 正面は無理。“信頼”を装う必要がある（→桐生）。", val:"中"},
      {info:"大学の公式アドレスは“表向き”。", note:"→ 欲しいのは、彼が素でいられる私用の方。", val:"中"}
    ]
  },

  diary:{ title:"朝霧の日記", href:"https://helios-ctf-diary.onrender.com/", resolvedFlag:"03",
    lead:{ val:"伏線", note:"私的な日記には、本人しか書かない“油断”がある。——次の扉の在り処すら、彼は自分の手で書き残している。" },
    quiz:{ q:"問い：日記に“本人として”入るために、通信から盗むべきものは？",
      answers:["セッション","クッキー","セッションクッキー","cookie","session"] },
    frags:[
      {info:"朝霧の私的な日記。奪ったセッションで読める。", note:"→ なりすましログイン＝pass-the-cookie。", val:"高"},
      {info:"日記の中に、管制コンソールの入口メモ。", note:"→ 次の扉の在り処を、本人が書いてくれている。", val:"最重要"},
      {info:"署名の鍵が、衛星名のまま——helios-1。", note:"→ あまりに覚えやすい鍵。これが致命傷になる。", val:"最重要"}
    ]
  },

  console:{ title:"管制コンソール", href:"https://helios-ctf-console.onrender.com/", resolvedFlag:"04",
    lead:{ val:"伏線", note:"操作の可否を、トークンの中の“たった一語”で決めている。——権限は、本物である必要すらない。書き換えればいい。" },
    quiz:{ q:"問い：operator から admin へ昇格するために書き換える、JWTの中の“一語”のキー名は？",
      answers:["role","ロール"] },
    frags:[
      {info:"『アップリンク確立』で operator トークンが手に入る。", note:"→ 見えるだけ。コマンドは弾かれる。", val:"中"},
      {info:"権限判定は role 一語だけ。", note:"→ operator→admin に書き換え、弱い鍵 helios-1 で署名し直す。", val:"最重要"},
      {info:"jwt.io に貼れば、中身を編集して再署名できる。", note:"→ 鍵さえ分かれば、権限は偽造できる。", val:"高"}
    ]
  },

  helios:{ title:"ヘーリオス", resolvedFlag:"04",
    lead:{ val:"伏線", note:"中型衛星〈ヘーリオス〉。ここに届くまでが、この記録のすべて。偵察→人→なりすまし→昇格、その全ては、この一手のための足場だった。" },
    quiz:{ q:"問い：最終目標——ヘーリオスの“何”を、遠隔で書き換える？",
      answers:["軌道","きどう","orbit"] },
    frags:[
      {info:"管制 admin 権限で、軌道制御を『実行』できる。", note:"→ 実行時に表示される文字列が、最後のフラグ。", val:"最重要"},
      {info:"ここまでの全てが、この一手のための足場だった。", note:"→ 偵察→人→なりすまし→昇格→軌道。", val:"高"}
    ]
  }
};

var VALCLS={"無":"v-none","低":"v-low","中":"v-mid","高":"v-high","最重要":"v-top","伏線":"v-lead"};
function fmtClock(sec){ var m=Math.floor(sec/60),y=Math.ceil(sec%60); if(y===60){m++;y=0;} return (m<10?"0":"")+m+":"+(y<10?"0":"")+y; }
function norm(s){ return String(s).toLowerCase().replace(/[\s　]/g,"").trim(); }
function isUnlocked(id){ var c=CLOUD[id]; if(!c.quiz) return true; if(c.resolvedFlag&&solved.has(c.resolvedFlag)) return true; return cloudUnlocked.has(id); }
function getLock(id){ var l=lockState[id]||{wrong:0,until:0}; if(l.until&&Date.now()>=l.until){ l={wrong:0,until:0}; lockState[id]=l; saveLock(); } return l; }

function fragHTML(f){
  return '<div class="frag '+(VALCLS[f.val]||"v-mid")+'">'
    +'<span class="fv">価値：'+f.val+'</span>'
    +'<p class="fi">'+f.info+'</p>'
    +'<p class="fn">'+f.note+'</p></div>';
}
function leadHTML(f){
  return '<div class="frag lead"><span class="fv">最初の手がかり</span><p class="fn">'+f.note+'</p></div>';
}
function redactHTML(n){
  var out='';
  for(var i=0;i<n;i++){
    out+='<div class="frag locked"><span class="fv">施錠中</span>'
      +'<p class="fi"><span class="redact">█████████</span> <span class="redact">██████</span></p>'
      +'<p class="fn"><span class="redact">████████████</span></p></div>';
  }
  return out;
}

var cloudId=null, cloudHandle=null;
function renderCloud(){
  var c=CLOUD[cloudId], el=document.getElementById("cloud"); if(!c||!el) return;
  var unlocked=isUnlocked(cloudId);
  var body='';
  body+=c.lead?leadHTML(c.lead):'';

  if(unlocked){
    body+='<div class="cl-solved">照合一致。観察メモを全面開示。</div>';
    body+=c.frags.map(fragHTML).join("");
  } else {
    var lock=getLock(cloudId);
    if(lock.until&&Date.now()<lock.until){
      // 閉鎖中：待つしかない
      var r=(lock.until-Date.now())/1000;
      body+='<div class="cl-lock"><p class="q">照合系統、一時閉鎖。</p>'
        +'<span class="count" id="lockcd">残り '+fmtClock(r)+'</span>'
        +'<p class="note2">頭を冷やせ。待つあいだに、自分の足でサイトを歩き直すといい。答えは、いつもそこにある。</p></div>';
    } else {
      var left=MAX_WRONG-(lock.wrong||0);
      body+='<div class="cl-quiz"><p class="q">'+c.quiz.q+'</p>'
        +'<div class="row"><input id="qIn" placeholder="キーボードで入力" autocomplete="off" spellcheck="false"><button class="btn" id="qBtn">照合</button></div>'
        +'<p class="res" id="qRes"></p>'
        +'<p class="cl-warn">※ 正解すると、この地点の観察メモがすべて開く。ただし まちがいは <b>'+left+'</b> 回まで。使い切ると照合系統は一時閉鎖し、しばらく待つしかなくなる。——だからこそ、当て推量ではなく、自分の足で確かめてから答える。</p></div>';
    }
    // 未開示メモ（施錠中）
    body+=redactHTML(c.frags.length);
  }

  var foot='';
  if(c.href) foot+='<a class="cl-open" href="'+c.href+'" target="_blank" rel="noopener">→ 実際に開く（'+c.href+'）</a>';
  if(DEMO&&!unlocked) foot+='<span class="cl-demo" id="clDemo">[demo] このクラウドを解錠</span>';

  el.innerHTML='<div class="cl-head"><div><span class="cl-kicker">断片クラウド</span>'
    +'<h2 class="cl-title">［'+c.title+'］拾った断片</h2></div>'
    +'<button class="cl-x" id="clX">閉じる ×</button></div>'
    +'<div class="cl-frags">'+body+'</div>'
    +(foot?'<div class="cl-foot">'+foot+'</div>':'');

  document.getElementById("clX").onclick=closeCloud;
  var qb=document.getElementById("qBtn"); if(qb) qb.onclick=submitQuiz;
  var qi=document.getElementById("qIn"); if(qi){ qi.addEventListener("keydown",function(e){ if(e.key==="Enter") submitQuiz(); }); qi.focus(); }
  var dm=document.getElementById("clDemo"); if(dm) dm.onclick=function(){ cloudUnlocked.add(cloudId); saveUnlock(); renderCloud(); };

  // 閉鎖カウントダウンの間だけ毎秒更新
  if(cloudHandle){ clearInterval(cloudHandle); cloudHandle=null; }
  var lk=getLock(cloudId);
  if(!unlocked && lk.until && Date.now()<lk.until){
    cloudHandle=setInterval(function(){ if(cloudId) renderCloud(); else clearInterval(cloudHandle); },1000);
  }
}
function submitQuiz(){
  var c=CLOUD[cloudId], qi=document.getElementById("qIn"), res=document.getElementById("qRes");
  var v=norm(qi.value); if(!v){ res.textContent="入力がない。"; return; }
  var hit=c.quiz.answers.some(function(a){ return v.indexOf(norm(a))>-1; });
  if(hit){
    cloudUnlocked.add(cloudId); saveUnlock();
    var l=lockState[cloudId]; if(l){ l.wrong=0; l.until=0; saveLock(); }
    renderCloud();
  } else {
    var lock=lockState[cloudId]||(lockState[cloudId]={wrong:0,until:0});
    lock.wrong=(lock.wrong||0)+1;
    if(lock.wrong>=MAX_WRONG){ lock.until=Date.now()+(c.quiz.lockSeconds||LOCK_SECONDS)*1000*SCALE; }
    saveLock();
    if(lock.until) renderCloud();
    else { res.textContent="ちがう。あと "+(MAX_WRONG-lock.wrong)+" 回。落ち着いて、もう一度サイトを見てみよう。"; }
  }
}
function openCloud(id){ if(!CLOUD[id]) return; cloudId=id; var el=document.getElementById("cloud"); el.hidden=false; renderCloud(); el.scrollIntoView({behavior:"smooth",block:"start"}); }
function closeCloud(){ cloudId=null; if(cloudHandle){clearInterval(cloudHandle);cloudHandle=null;} var el=document.getElementById("cloud"); el.hidden=true; el.innerHTML=""; }

/* --- ツール一覧（クリックできる導線。説明は三点形式：用途／仕組み／攻撃利用）--- */
var TOOLS=[
  {name:"Wayback Machine", href:"https://web.archive.org/", need:"", judge:"02:48",
    use:"消えたWebページの「過去の姿」を呼び出す保存庫。",
    how:"クローラがページを定期巡回し、その時点の中身を丸ごと複製して日付ごとに保管する。今は消えたページも、保存日にさかのぼれば当時のまま読める。",
    abuse:"公開を止めた旧ページや消し忘れた情報が“過去”に残り、攻撃者の偵察材料になる。"},
  {name:"旧会員ポータル / API", href:"https://helios-ctf-portal.onrender.com/old-page/index.html", need:"01", judge:"02:52",
    use:"過去に使われ、今も裏で生きている会員向けのAPI。",
    how:"フォームの入力（plan）を、そのままデータベースへの問い合わせ文に混ぜて実行している。",
    abuse:"入力を検証せず文へ混ぜるため、細工した文字列で問い合わせ自体を書き換えられる（SQLインジェクション）。"},
  {name:"メール送信（風）", href:"https://helios-ctf-gmail.onrender.com/", need:"02", judge:"03:02",
    use:"差出人やタイトルを自由に決めてメールを送る。",
    how:"メールの「差出人の表示名」は、送る側が好きな文字列を書けるだけ。本人確認はされない。",
    abuse:"信頼される人の名前を表示名に入れ、受信者を信用させて返信や操作を引き出す（なりすまし）。"},
  {name:"メール受信／復元（風）", href:"https://helios-ctf-gmail.onrender.com/result.html", need:"02", judge:"03:02",
    use:"届いた返信や、その通信の中身を確認する。",
    how:"やり取りには、ログイン状態を保つ「セッションクッキー」がそのまま乗っていることがある。",
    abuse:"盗み見たセッションクッキーを自分のブラウザに貼れば、本人としてログインできる（pass-the-cookie）。"},
  {name:"朝霧の日記（つづる）", href:"https://helios-ctf-diary.onrender.com/", need:"03", judge:"03:21",
    use:"本人だけが読むはずの私的な記録。",
    how:"奪ったセッションクッキーで、本人になりすましてログインして読む。",
    abuse:"私的領域にはパスワードや接続先など“うっかり”が書かれがちで、次の侵入の鍵になる。"},
  {name:"jwt.io", href:"https://jwt.io/", need:"03", judge:"03:40",
    use:"JWT（署名つきの通行証トークン）の中身を見て、編集・再署名する道具。",
    how:"JWTは「中身（役割など）＋署名」でできており、正しい鍵があれば中身を書き換えて署名し直せる。",
    abuse:"署名鍵が弱い・推測できると、role を operator から admin に書き換えて署名でき、権限を偽造できる。"},
  {name:"管制コンソール", href:"https://helios-ctf-console.onrender.com/", need:"03", judge:"03:40",
    use:"衛星〈ヘーリオス〉の状態を見て、軌道を操作する画面。",
    how:"操作の可否を、通行証トークンの中の「role」一語だけで判定している。",
    abuse:"その一語を admin に偽造したトークンを差し込めば、本来できない軌道変更まで通る（権限昇格）。"}
];
function renderTools(){
  var el=document.getElementById("tools"); el.innerHTML="";
  TOOLS.forEach(function(t){
    var k=known(t.need);
    var top='<div class="tc-top"><span class="tc-name">'+(k?t.name:"███████")+'</span>'
      +'<span class="tc-judge">'+(k?("判明 "+t.judge):"未判明")+'</span></div>';
    var body=k
      ? '<div class="tc-tri">'
        +'<div class="tri-k">用途</div><div class="tri-v">'+t.use+'</div>'
        +'<div class="tri-k">仕組み</div><div class="tri-v">'+t.how+'</div>'
        +'<div class="tri-k">攻撃利用</div><div class="tri-v">'+t.abuse+'</div></div>'
        +'<div class="tc-url">'+t.href+'</div>'
      : '<div class="tc-desc">——条件を満たすと、ここに道具の使い方が書き込まれる。</div>';
    if(k){ var a=document.createElement("a"); a.className="toolcard link"; a.href=t.href; a.target="_blank"; a.rel="noopener"; a.innerHTML=top+body; el.appendChild(a); }
    else { var d=document.createElement("div"); d.className="toolcard locked"; d.innerHTML=top+body; el.appendChild(d); }
  });
}

function bindBoard(){
  var board=document.getElementById("board");
  board.addEventListener("click",function(e){
    var g=e.target.closest?e.target.closest("[data-node]"):null;
    if(g) openCloud(g.getAttribute("data-node"));
  });
  board.addEventListener("keydown",function(e){
    if(e.key!=="Enter"&&e.key!==" ") return;
    var g=e.target.closest?e.target.closest("[data-node]"):null;
    if(g){ e.preventDefault(); openCloud(g.getAttribute("data-node")); }
  });
}

renderBoard();
renderTools();
bindBoard();
})();
