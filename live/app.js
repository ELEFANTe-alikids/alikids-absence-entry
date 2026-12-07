(function (root) {
  'use strict';
  const NOTICE = '欠席フォームを送信しました。';
  function createNotifier(sdk, render, liffId, receiptStore) {
    let phase = 'initializing';
    const show = (message, enabled, label) => render({phase, message, enabled, label: label || 'LINEに戻る'});
    async function init() {
      try {
        if (!sdk || !liffId) throw new Error('NOT_CONFIGURED');
        await sdk.init({liffId});
        if (!sdk.isInClient() || sdk.getContext()?.type !== 'utou') {
          phase = 'unavailable';
          show('自動通知には、alikidsのトークからこの画面を開いてください。Keepメモや通常のブラウザからは通知できません。', false);
          return;
        }
        const granted = await sdk.permission.getGrantedAll();
        if (!granted.includes('chat_message.write') || typeof sdk.sendMessages !== 'function') {
          phase = 'unavailable';
          show('LINEへの送信が許可されていません。alikidsのトークから開き直し、メッセージ送信を許可してください。', false);
          return;
        }
        const prior = receiptStore?.get();
        if (prior === 'sent') { phase='sent'; show('この連絡のLINE通知は送信済みです。',true); return; }
        if (prior === 'pending') { phase='uncertain'; show('LINE通知の結果を確認できません。重複を避けるため再送せず、alikidsのトークをご確認ください。',false); return; }
        phase = 'ready';
        show('フォームのいちばん下の「送信」を押すと、alikidsに自動でお知らせが届きます。', true);
      } catch (_) {
        phase = 'unavailable';
        show('LINEの接続を確認できませんでした。フォームの回答はGoogleフォームの送信結果でご確認ください。', false);
      }
    }
    // stay:true はフォーム送信を検知した自動通知。画面を閉じず「回答を記録しました」を見せたままにする。
    async function send(opts) {
      const stay = !!(opts && opts.stay);
      if (phase === 'sent') { if (!stay) close(); return; }
      if (phase !== 'ready' && phase !== 'failed') return;
      phase = 'sending';
      show('LINEへ通知を送っています…', false, '送信中…');
      try {
        // 通知済み・処理中を再読込後も保持する。保存不能時は送信しない。
        if (receiptStore) receiptStore.set('pending');
        // 固定文を1回だけ送る（フォーム送信の検知時、または本人の確認後）。
        await sdk.sendMessages([{type:'text', text:NOTICE}]);
      } catch (_) {
        if (receiptStore) {
          phase='uncertain';
          show('LINE通知の結果を確認できません。重複を避けるため再送せず、alikidsのトークをご確認ください。フォームの再送信は不要です。',false);
          return;
        }
        phase = 'failed';
        show('通知の送信完了を確認できませんでした。トークに通知が届いていないことを確認してから、再試行してください。フォームの再送信は不要です。', true, '通知を再試行');
        return;
      }
      phase = 'sent';
      try { if(receiptStore) receiptStore.set('sent'); } catch (_) { /* pendingを残し、再送を防ぐ */ }
      if (stay) { show('alikidsにお知らせしました。緑の「LINEに戻る」で閉じてください。', true, 'LINEに戻る'); return; }
      show('LINEへ通知を送信しました。', true, 'LINEに戻る');
      close();
    }
    function close() {
      try { sdk.closeWindow(); }
      catch (_) { show('LINEへ通知を送信しました。画面上部の閉じるボタンでトークへ戻ってください。', true); }
    }
    return {init, send, close, getPhase: () => phase};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports={createNotifier, NOTICE};
  if (root) root.AbsenceNotifier={createNotifier,NOTICE};
  if (root && root.document && !root.ABSENCE_CONFIG?.calendar) {
    const d=root.document, cfg=root.ABSENCE_CONFIG || {}, b=d.getElementById('notify');
    // 接続先はビルド時の固定値のみ。URLパラメータや外部メッセージを使わない。
    const formUrl=cfg.formUrl;
    if (typeof formUrl === 'string' && /^https:\/\/docs\.google\.com\/forms\/d\/e\/[A-Za-z0-9_-]+\/viewform$/.test(formUrl)) {
      d.getElementById('form').src=formUrl+'?embedded=true';
      d.getElementById('direct-form').href=formUrl;
    }
    d.getElementById('test-note').hidden=!cfg.testOnly;
    const notifier=createNotifier(root.liff, (state) => {
      b.disabled=!state.enabled; b.textContent=state.label;
      d.getElementById('status').textContent=state.message;
    }, cfg.liffId);
    b.addEventListener('click', () => { void notifier.send(); });
    void notifier.init();
  }
})(typeof window !== 'undefined' ? window : null);
