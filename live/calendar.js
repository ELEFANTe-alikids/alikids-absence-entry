(function(root){
  'use strict';
  const MAX=120; // URLへの日付受渡しを安全な長さに保つ。日付範囲の月・年制限は設けない。
  const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
  function formLink(config, days, alt){
    if(!/^https:\/\/docs\.google\.com\/forms\/d\/e\/[A-Za-z0-9_-]+\/viewform$/.test(config.formUrl)||!/^entry\.\d+$/.test(config.daysEntry||''))throw Error('カレンダーとフォームの接続準備中です。');
    const unique=[...new Set(days)].sort();
    if(!unique.length||unique.length>MAX||unique.some(d=>!valid(d)))throw Error('欠席日を1日以上、120日以内で選択してください。');
    let url=config.formUrl+'?embedded=true&'+config.daysEntry+'='+encodeURIComponent(unique.join('\n'));
    // 振替希望日（任意・1日）。欄番号が未設定の間は渡さない（従来どおりフォームで入力）。
    if(alt){if(!valid(alt))throw Error('振替希望日を選び直してください。');if(/^entry\.\d+$/.test(config.alternateEntry||''))url+='&'+config.alternateEntry+'='+alt;}
    return url;
  }
  function monthDays(year,month){
    const first=new Date(Date.UTC(year,month,1));
    return {offset:first.getUTCDay(),days:Array.from({length:new Date(Date.UTC(year,month+1,0)).getUTCDate()},(_,i)=>new Date(Date.UTC(year,month,i+1)).toISOString().slice(0,10))};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={formLink,monthDays,valid,MAX};
  if(!root?.document)return;
  const d=root.document,$=id=>d.getElementById(id),cfg=root.ABSENCE_CONFIG||{};
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  let year=Number(today.slice(0,4)),month=Number(today.slice(5,7))-1,selected=new Set(),notifier,altMode=false,alt='';
  const altReady=/^entry\.\d+$/.test(cfg.alternateEntry||'');
  const storageKey='absence-calendar-v1:'+cfg.formUrl;
  let receipt;
  try{
    const storage=root.sessionStorage;
    const old=JSON.parse(storage.getItem(storageKey)||'null');
    receipt=old||{id:root.crypto.randomUUID(),state:'',days:[]};
    selected=new Set((receipt.days||[]).filter(valid));alt=valid(receipt.alt||'')?receipt.alt:'';
    storage.setItem(storageKey,JSON.stringify(receipt));
  }catch(_){$('calendar-error').textContent='このブラウザでは通知の重複防止を保存できません。alikidsのトークから開き直してください。';$('next').disabled=true;return;}
  function save(){root.sessionStorage.setItem(storageKey,JSON.stringify(receipt));}
  // LINEから /live/ を開くと、まず登録先の入口が liff.state 付きで開き、LIFF初期化の時に本来のページへ移る。
  // 初期化を「日付を選んだ後」に行うと、選んだ日付が移動で消え、もう一度選ぶことになるため、最初に移動させる。
  if(new URLSearchParams(root.location.search).has('liff.state')&&root.liff&&cfg.liffId){
    $('calendar-panel').hidden=true;$('calendar-error').textContent='';
    const wait=d.createElement('p');wait.id='liff-wait';wait.className='small';wait.textContent='読み込み中です…';$('calendar-panel').before(wait);
    root.liff.init({liffId:cfg.liffId}).catch(()=>{wait.remove();$('calendar-panel').hidden=false;});
    return;
  }
  function render(){
    $('month').textContent=year+'年'+(month+1)+'月';
    const data=monthDays(year,month),grid=$('days');grid.replaceChildren();
    for(let i=0;i<data.offset;i++){const s=d.createElement('span');s.setAttribute('aria-hidden','true');grid.append(s);}
    for(const day of data.days){
      const b=d.createElement('button');b.type='button';b.textContent=Number(day.slice(8));b.dataset.day=day;
      b.setAttribute('aria-label',day+(day===alt?'（振替希望日）':''));b.setAttribute('aria-pressed',String(altMode?day===alt:selected.has(day)));
      if(day===alt)b.classList.add('alt');if(selected.has(day))b.classList.add('off');
      if(day===today)b.setAttribute('aria-current','date');
      b.addEventListener('click',()=>{
        if(altMode){alt=alt===day?'':day;}
        else if(selected.has(day))selected.delete(day);else if(selected.size<MAX)selected.add(day);else{$('calendar-error').textContent='1回に選べる日数は120日までです。';return;}
        $('calendar-error').textContent='';render();grid.querySelector('[data-day="'+day+'"]').focus();
      });grid.append(b);
    }
    $('selection').textContent=selected.size?[...selected].sort().join('、'):'まだ選択されていません。';
    $('count').textContent=selected.size+'日を選択';$('next').disabled=!selected.size;
    if($('alt-selection'))$('alt-selection').textContent=alt?'振替希望日：'+alt:'振替希望日：なし（任意）';
    if($('mode-absence')){$('mode-absence').setAttribute('aria-pressed',String(!altMode));$('mode-alt').setAttribute('aria-pressed',String(altMode));}
  }
  if(altReady&&$('mode-absence')){
    $('alt-tools').hidden=false;
    $('mode-absence').addEventListener('click',()=>{altMode=false;render();});
    $('mode-alt').addEventListener('click',()=>{altMode=true;render();});
  }
  for(const [id,delta]of [['prev',-1],['next-month',1]])$(id).addEventListener('click',()=>{
    const next=new Date(Date.UTC(year,month+delta,1));if(next.getUTCFullYear()<100||next.getUTCFullYear()>9999)return;
    year=next.getUTCFullYear();month=next.getUTCMonth();render();
  });
  $('clear').addEventListener('click',()=>{selected.clear();alt='';render();});
  $('next').addEventListener('click',()=>{
    try{
      if(receipt.state){$('calendar-error').textContent='この連絡は通知済み、または送信結果の確認が必要です。新しい連絡は「別の欠席連絡を始める」を選んでください。';return;}
      const url=formLink(cfg,[...selected],altReady?alt:'');receipt.days=[...selected].sort();receipt.alt=alt;save();
      $('form').src=url;$('direct-form').href=url.replace('embedded=true&','');
      $('calendar-panel').hidden=true;$('form-panel').hidden=false;$('notification-panel').hidden=false;
      $('chosen').textContent=receipt.days.join('、')+(alt&&altReady?'（振替希望日：'+alt+'）':'');
      // 日付を選んだ画面は下までスクロールしているため、フォームの先頭（名前の欄）から見えるように一番上へ戻す
      root.scrollTo(0,0);$('form-title').focus({preventScroll:true});
      // スマホではフォームの読込み後に画面が下へずれることがあるため、利用者が触るまで数回先頭へ戻す
      let touched=false;const stop=()=>{touched=true;};
      root.addEventListener('touchstart',stop,{once:true,passive:true});root.addEventListener('wheel',stop,{once:true,passive:true});
      const top=()=>{if(!touched)root.scrollTo(0,0);};
      $('form').addEventListener('load',()=>{top();[300,800,1500,2500].forEach(ms=>root.setTimeout(top,ms));},{once:true});
      notifier=root.AbsenceNotifier.createNotifier(root.liff,state=>{
        $('notify').disabled=!state.enabled;$('notify').textContent=state.label;$('status').textContent=state.message;
      },cfg.liffId,{get:()=>receipt.state,set:state=>{receipt.state=state;save();}});
      void notifier.init();
    }catch(error){$('calendar-error').textContent=error.message;}
  });
  $('notify').addEventListener('click',()=>{void notifier?.send();});
  $('edit-days').addEventListener('click',()=>{
    if(receipt.state){$('status').textContent='通知の送信後は日付を変更できません。訂正はalikidsへご連絡ください。';return;}
    if(!root.confirm('入力中の理由などは消えます。フォーム未送信の場合だけ日付選択に戻ってください。戻りますか？'))return;
    $('form').removeAttribute('src');$('form-panel').hidden=true;$('notification-panel').hidden=true;$('calendar-panel').hidden=false;render();$('month').focus();
  });
  $('another').addEventListener('click',()=>{
    if(!root.confirm('別の欠席連絡を始めますか？同じ連絡の再送信には使わないでください。'))return;
    receipt={id:root.crypto.randomUUID(),state:'',days:[]};
    try{save();root.location.reload();}catch(_){$('calendar-error').textContent='保存できませんでした。開き直してください。';}
  });
  $('test-note').hidden=!cfg.testOnly;
  if(receipt.state)$('calendar-error').textContent=receipt.state==='sent'?'この連絡のLINE通知は送信済みです。':'前回のLINE通知の結果をトークで確認してください。自動では再送しません。';
  render();
})(typeof window!=='undefined'?window:null);
