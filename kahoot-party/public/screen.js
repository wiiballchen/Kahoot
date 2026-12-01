(() => {
  const $ = id => document.getElementById(id);

  const socket = io({
    transports: ['websocket', 'polling']
  });

  let lastPhase = null;
  let lastRowsSignature = '';
  let timerFrame = null;
  let timerEndsAt = null;

  // 連線成功後，要求伺服器傳送目前遊戲狀態
  socket.on('connect', () => {
    socket.emit('screen:watch');
  });

  // 接收伺服器推送的遊戲狀態
  socket.on('game:state', renderState);

  socket.on('connect_error', () => {
    $('screenMessage').textContent = '連線中斷，正在重新連線…';
  });

  function renderState(state) {

    // 尚未建立遊戲
    if (!state || state.phase === 'no-game') {
      stopTimer();

      $('screenStatus').textContent = '投影畫面 · 等待遊戲';
      $('screenProgress').textContent = '尚未開始';
      $('screenPhase').textContent = '尚未建立遊戲';
      $('screenQuestionNumber').textContent = '';
      $('screenQuestion').textContent = '等待主持人建立遊戲';

      $('screenOptions').replaceChildren();
      $('screenTimerWrap').hidden = true;
      $('screenCorrect').hidden = true;

      $('screenMessage').textContent =
        '遊戲建立後，題目與排行榜會自動顯示在這裡。';

      $('screenRankTitle').textContent = '目前前 10 名';

      renderRows([]);

      lastRowsSignature = '[]';
      lastPhase = 'no-game';

      return;
    }

    const total = state.totalQuestions || 8;
    const questionNumber = (state.questionIndex ?? -1) + 1;
    const question = state.question || null;

    const isQuestion = state.phase === 'question';
    const isResult = state.phase === 'leaderboard';
    const isFinal = state.phase === 'finished';

    const revealAnswer = isResult && question;

    $('screenStatus').textContent = '投影畫面 · 即時同步';

    $('screenProgress').textContent = isFinal
      ? `${total} / ${total} 題完成`
      : questionNumber > 0
        ? `${questionNumber} / ${total} 題`
        : '等待開始';

    // 等待玩家加入
    if (state.phase === 'lobby') {

      $('screenPhase').textContent = '等待開始';

      $('screenQuestionNumber').textContent =
        `遊戲 PIN：${state.pin || '------'}`;

      $('screenQuestion').textContent =
        '賓客加入中，遊戲即將開始';

      $('screenMessage').textContent =
        `目前 ${state.playerCount || 0} 位玩家已加入，等待主持人開始暖身題。`;

      $('screenFooterLeft').textContent =
        `遊戲 PIN：${state.pin || '------'}　｜　請使用手機加入遊戲`;

    }

    // 正式答題畫面
    else if (isQuestion) {

      $('screenPhase').textContent = state.isWarmup
        ? '暖身題'
        : `正式題 ${state.questionIndex} / ${Math.max(1, total - 1)}`;

      $('screenQuestionNumber').textContent =
        `第 ${questionNumber} / ${total} 題`;

      $('screenQuestion').textContent =
        question?.question || '題目載入中…';

      $('screenMessage').textContent =
        `已作答 ${state.answeredCount || 0} / ${state.playerCount || 0} 人`;

      $('screenFooterLeft').textContent =
        '請在 10 秒內選出正確答案';

    }

    // 本題結算畫面
    else if (isResult) {

      $('screenPhase').textContent = '本題結算';

      $('screenQuestionNumber').textContent =
        `第 ${questionNumber} / ${total} 題`;

      $('screenQuestion').textContent =
        question?.question || '本題結算';

      $('screenMessage').textContent =
        '正確答案已公布，累積排行榜已更新！';

      $('screenFooterLeft').textContent =
        '本題得分已加入累積分數';

    }

    // 等待主持人開始下一題
    else if (state.phase === 'ready') {

      $('screenPhase').textContent = '等待下一題';

      $('screenQuestionNumber').textContent =
        `已完成 ${questionNumber} / ${total} 題`;

      $('screenQuestion').textContent =
        '本題已結算，準備下一題';

      $('screenMessage').textContent =
        '前 10 名累積排名已更新，等待主持人開始下一題。';

      $('screenFooterLeft').textContent =
        '下一題即將開始';

    }

    // 最後一題結束
    else if (isFinal) {

      $('screenPhase').textContent = '最終結果';

      $('screenQuestionNumber').textContent =
        `${total} / ${total} 題完成`;

      $('screenQuestion').textContent =
        '遊戲結束，恭喜得獎者！';

      $('screenMessage').textContent =
        '謝謝所有參賽者！以下是本場最終前 10 名。';

      $('screenFooterLeft').textContent =
        '感謝參與派對快問快答';

    }

    // 顯示題目選項
    const showOptions = isQuestion || isResult;

    renderOptions(
      showOptions ? question : null,
      Boolean(revealAnswer)
    );

    // 顯示正確答案
    $('screenCorrect').hidden = !revealAnswer;

    if (revealAnswer) {

      const correctIndex = Number(question.correctIndex);

      const correctLetter =
        ['A', 'B', 'C', 'D'][correctIndex] || '';

      const correctText =
        question.options?.[correctIndex] || '';

      const explanation = question.explanation
        ? `｜${question.explanation}`
        : '';

      $('screenCorrect').textContent =
        `正確答案：${correctLetter}．${correctText}${explanation}`;
    }

    // 倒數計時
    $('screenTimerWrap').hidden = !isQuestion;

    if (isQuestion && state.endsAt) {

      if (timerEndsAt !== state.endsAt) {
        startTimer(state.endsAt);
      }

    } else {
      stopTimer();
    }

    // 排行榜標題
    $('screenRankTitle').textContent = isFinal
      ? '最終前 10 名'
      : isResult
        ? '本題結算後累積排名'
        : '目前累積前 10 名';

    // 排行榜資料
    const rows = Array.isArray(state.leaderboard)
      ? state.leaderboard
      : [];

    const signature = JSON.stringify(
      rows.map(row => [
        row.rank,
        row.id,
        row.name,
        row.score
      ])
    );

    // 進入結算階段，即使分數沒變也重新播放排名動畫
    const resultPhaseEntered =
      (isResult && lastPhase !== 'leaderboard') ||
      (isFinal && lastPhase !== 'finished');

    if (
      signature !== lastRowsSignature ||
      resultPhaseEntered
    ) {
      renderRows(rows);
    }

    lastRowsSignature = signature;
    lastPhase = state.phase;
  }

  // 繪製四個答案選項
  function renderOptions(question, revealAnswer) {

    const container = $('screenOptions');
    container.replaceChildren();

    if (!question || !Array.isArray(question.options)) {
      return;
    }

    question.options.forEach((option, index) => {

      const item = document.createElement('div');

      item.className = `screen-option option-${index}`;

      if (
        revealAnswer &&
        Number(question.correctIndex) === index
      ) {
        item.classList.add('is-correct');
      }

      const letter = document.createElement('span');

      letter.className = 'screen-option-letter';

      letter.textContent =
        ['A', 'B', 'C', 'D'][index];

      const label = document.createElement('span');

      label.className = 'screen-option-label';

      label.textContent = option;

      item.append(letter, label);

      container.appendChild(item);
    });
  }

  // 繪製前10名排行榜
  function renderRows(rows) {

    const container = $('screenLeaderboard');

    container.replaceChildren();

    if (!rows.length) {

      const empty = document.createElement('div');

      empty.className = 'screen-empty';

      empty.textContent = '等待玩家加入或累積得分';

      container.appendChild(empty);

      return;
    }

    rows.slice(0, 10).forEach((row, index) => {

      const item = document.createElement('div');

      item.className = 'screen-rank-row';

      item.style.setProperty('--i', index);

      const rank = document.createElement('span');

      rank.className = 'screen-rank-number';

      rank.textContent =
        index === 0 ? '👑'
        : index === 1 ? '🥈'
        : index === 2 ? '🥉'
        : String(row.rank || index + 1);

      const name = document.createElement('span');

      name.className = 'screen-rank-name';

      name.textContent = row.name || '未命名玩家';

      const score = document.createElement('span');

      score.className = 'screen-rank-score';

      score.textContent =
        `${Number(row.score || 0).toLocaleString()} 分`;

      item.append(rank, name, score);

      container.appendChild(item);
    });
  }

  // 大螢幕倒數
  function startTimer(endsAt) {

    stopTimer();

    timerEndsAt = endsAt;

    const tick = () => {

      const remaining = Math.max(
        0,
        endsAt - Date.now()
      );

      const seconds = Math.ceil(remaining / 1000);

      $('screenTimerText').textContent =
        String(seconds);

      $('screenTimerBar').style.width =
        `${Math.max(0, remaining / 10_000 * 100)}%`;

      $('screenTimerText').classList.toggle(
        'is-urgent',
        seconds <= 3
      );

      timerFrame = remaining > 0
        ? requestAnimationFrame(tick)
        : null;
    };

    tick();
  }

  function stopTimer() {

    if (timerFrame) {
      cancelAnimationFrame(timerFrame);
    }

    timerFrame = null;
    timerEndsAt = null;
  }

})();
