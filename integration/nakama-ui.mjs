const number=n=>Number.isSafeInteger(n)&&n>=0?n:null;
export function linkPanel(link){
  const panel=document.createElement('section');
  const add=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;panel.append(el);return el;};
  panel.setAttribute('aria-live','polite');
  add('h2','なかまひろば連携結果');
  const r=link.receipt;
  if(link.status==='recorded'){
    add('p','なかまひろばにプレイ結果を記録しました。');
    if(r.test===true)add('p','管理者テストプレイです。通常の学習実績と報酬は付与されません。');
    else {
      if(r.criteria_met===true)add('p','学習チャレンジの達成条件を満たしました。');
      if(r.criteria_met===false)add('p','今回は学習チャレンジの達成条件を満たしていません。');
      if(r.reward_eligible===false)add('p','今回は報酬対象外です。');
      const ids=Array.isArray(r.mission?.game_ids)?r.mission.game_ids.filter(id=>Number.isSafeInteger(id)&&id>0):null;
      const done=number(r.mission?.completed)??(ids?new Set(ids).size:null), need=number(r.mission?.required);
      if(done!==null&&need!==null)add('p','本日の学習チャレンジ達成状況 '+done+' / '+need+'種類');
      if(r.reward?.newly_unlocked===true)add('p','本日の限定スタンプが解放されました！');
      else if(r.reward?.unlocked===true)add('p','本日の限定スタンプは解放済みです。');
      const count=number(r.reward?.count)??number(r.mission?.limited_count);
      if(count!==null)add('p','使用可能な限定スタンプ '+count+'種類');
    }
    if(r.replayed===true)add('p','受付済みの記録を確認しました。');
    if(r.verification==='client_reported')add('small','ゲームから報告した戦績です。');
  }else{
    add('p',({reporting:'結果を送信中です。',retry:'通信に失敗しました。保存済みの戦績を再送できます。',expired:'連携の有効期限が切れました。なかまひろばから開き直してください。',rejected:'結果を送信できませんでした。なかまひろばから開き直してください。'})[link.status]||'結果を準備しています。');
    if(link.retryable){const b=add('button','結果を再送する');b.type='button';b.dataset.action='bbs-resend';}
  }
  return panel;
}
