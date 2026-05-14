const socket = io();

let state = {};
let isAdmin = false;
let isPlayer = false;
let playerResults = {};
let myClicks = { a: 0, b: 0, c: 0 };
let clickSpeed = { a: 0, b: 0, c: 0 };
let lastClickTime = { a: 0, b: 0, c: 0 };

// Bouncing emoji on waiting screen
const waitingEmojis = ['🍪', '🍦', '🎂', '🏖️', '🏔️', '🏙️', '🎬', '📺', '📱', '🌅', '🦉', '🐱', '🐶', '🐟', '🍕', '🌮', '🍣', '☀️', '❄️', '🍂', '💬', '📞', '🎙️', '☕', '🍵', '⚡', '💚', '🩷', '📻', '🦸', '🦇', '⚔️', '🚗', '✈️', '🚂', '🥞', '🧇', '🍞', '👟', '🥾', '🩴', '🎲', '🎮', '🃏', '🍫', '🐻', '🍋'];
let emojiIndex = 0;
const bounceEl = document.getElementById('bounceEmoji');
let bounceIter = 0;
if (bounceEl) {
  bounceEl.addEventListener('animationiteration', () => {
    bounceIter++;
    // With alternate: iter 1 = reached bottom (100%), iter 2 = reached top (0%)
    // Swap on bottom landing (odd iterations)
    if (bounceIter % 2 === 1) {
      emojiIndex = (emojiIndex + 1) % waitingEmojis.length;
      bounceEl.textContent = waitingEmojis[emojiIndex];
    }
  });
}

// DOM elements
const screens = {
  landing: document.getElementById('landing'),
  waiting: document.getElementById('waiting'),
  instructions: document.getElementById('instructions'),
  game: document.getElementById('game'),
  admin: document.getElementById('admin'),
  results: document.getElementById('results'),
  gameover: document.getElementById('gameover'),
};

const adminModal = document.getElementById('adminModal');

function showScreen(name) {
  Object.values(screens).forEach(s => { s.classList.remove('active'); s.classList.add('hidden'); });
  screens[name].classList.remove('hidden');
  screens[name].classList.add('active');
}

// Landing actions
document.getElementById('joinBtn').addEventListener('click', () => {
  isPlayer = true;
  if (state.started && state.showingInstructions) {
    showScreen('instructions');
  } else if (state.started) {
    showScreen('game');
    renderGame();
  } else {
    showScreen('waiting');
  }
});

document.getElementById('adminBtn').addEventListener('click', () => {
  adminModal.classList.remove('hidden');
  document.getElementById('adminPw').focus();
});

document.getElementById('loginCancel').addEventListener('click', () => {
  adminModal.classList.add('hidden');
});

document.getElementById('loginSubmit').addEventListener('click', attemptLogin);
document.getElementById('adminPw').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') attemptLogin();
});

function attemptLogin() {
  const pw = document.getElementById('adminPw').value;
  socket.emit('adminLogin', pw);
}

// Player name submission
document.getElementById('nameSubmit').addEventListener('click', submitName);
document.getElementById('playerName').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitName();
});

function submitName() {
  const name = document.getElementById('playerName').value.trim();
  if (name) {
    socket.emit('setName', name);
    document.getElementById('playerName').disabled = true;
    document.getElementById('nameSubmit').classList.add('hidden');
    document.getElementById('nameConfirm').textContent = `You're in, ${name}!`;
    document.getElementById('nameConfirm').classList.remove('hidden');
  }
}

// Player list (admin)
socket.on('playerList', (names) => {
  const countEl = document.getElementById('playerCount');
  const namesEl = document.getElementById('playerNames');
  if (countEl) countEl.textContent = names.length;
  if (namesEl) {
    namesEl.innerHTML = names.map(n => `<span class="player-tag">${n}</span>`).join('');
  }
});

// Player results for showing names on winning choices
socket.on('playerResults', (results) => {
  playerResults = results;
  if (screens.results.classList.contains('active')) {
    renderResults();
  }
});

socket.on('adminAuth', (success) => {
  if (success) {
    isAdmin = true;
    adminModal.classList.add('hidden');
    showScreen('admin');
    renderAdmin();
  } else {
    document.getElementById('loginError').classList.remove('hidden');
  }
});

// Results controls
let resultsIndex = 0;
let resultsFloodInterval = null;

document.getElementById('resultsBack').addEventListener('click', () => {
  stopResultsFlood();
  showScreen('admin');
  renderAdmin();
});
document.getElementById('resultsReset').addEventListener('click', () => {
  stopResultsFlood();
  socket.emit('resetGame');
});
document.getElementById('resultsNext').addEventListener('click', () => {
  if (resultsIndex < state.questions.length - 1) {
    resultsIndex++;
    renderResults();
  }
});
document.getElementById('resultsPrev').addEventListener('click', () => {
  if (resultsIndex > 0) {
    resultsIndex--;
    renderResults();
  }
});

// Show Results is now local to admin — just switches screen
let resultsOrder = [];
document.getElementById('adminResults').addEventListener('click', () => {
  // Sort questions by spread (biggest difference first, closest last)
  resultsOrder = state.questions.map((q, i) => {
    const v = state.votes[i];
    const max = Math.max(v.a, v.b, v.c);
    const min = Math.min(v.a, v.b, v.c);
    return { index: i, spread: max - min };
  }).sort((a, b) => b.spread - a.spread).map(item => item.index);

  resultsIndex = 0;
  socket.emit('getPlayerResults');
  showScreen('results');
  renderResults();
});

// Admin controls
document.getElementById('adminStart').addEventListener('click', () => {
  if (state.started && state.showingInstructions) {
    socket.emit('nextQuestion');
  } else {
    socket.emit('startGame');
  }
});
document.getElementById('adminNext').addEventListener('click', () => socket.emit('nextQuestion'));
document.getElementById('adminPrev').addEventListener('click', () => socket.emit('prevQuestion'));
// adminResults handled above (local screen switch, no server emit)
document.getElementById('adminReset').addEventListener('click', () => socket.emit('resetGame'));

// Bounce Tweaker
document.getElementById('adminBounceBtn').addEventListener('click', () => {
  document.getElementById('bounceTweaker').classList.toggle('hidden');
  updateTweaker();
});
document.getElementById('closeTweaker').addEventListener('click', () => {
  document.getElementById('bounceTweaker').classList.add('hidden');
});

const tweakerSliders = ['tweakDuration', 'tweakHeight', 'tweakX1', 'tweakY1', 'tweakX2', 'tweakY2'];
tweakerSliders.forEach(id => {
  document.getElementById(id).addEventListener('input', updateTweaker);
});

let tweakerStyleEl = null;

function updateTweaker() {
  const duration = document.getElementById('tweakDuration').value;
  const height = document.getElementById('tweakHeight').value;
  const x1 = document.getElementById('tweakX1').value;
  const y1 = document.getElementById('tweakY1').value;
  const x2 = document.getElementById('tweakX2').value;
  const y2 = document.getElementById('tweakY2').value;

  document.getElementById('durationVal').textContent = duration;
  document.getElementById('heightVal').textContent = height;
  document.getElementById('x1Val').textContent = x1;
  document.getElementById('y1Val').textContent = y1;
  document.getElementById('x2Val').textContent = x2;
  document.getElementById('y2Val').textContent = y2;

  const css = `.bounce-emoji {
  font-size: 5rem;
  animation: bounce ${duration}s cubic-bezier(${x1}, ${y1}, ${x2}, ${y2}) infinite alternate;
}

@keyframes bounce {
  0% { transform: translateY(-${height}px); }
  100% { transform: translateY(0); }
}`;

  document.getElementById('tweakerCode').textContent = css;

  // Apply to preview
  if (!tweakerStyleEl) {
    tweakerStyleEl = document.createElement('style');
    document.head.appendChild(tweakerStyleEl);
  }
  tweakerStyleEl.textContent = `
    .tweaker-emoji {
      animation: tweakerBounce ${duration}s cubic-bezier(${x1}, ${y1}, ${x2}, ${y2}) infinite alternate;
    }
    @keyframes tweakerBounce {
      0% { transform: translateY(-${height}px); }
      100% { transform: translateY(0); }
    }
  `;
}

document.getElementById('copyTweakerCode').addEventListener('click', () => {
  const code = document.getElementById('tweakerCode').textContent;
  navigator.clipboard.writeText(code).then(() => {
    document.getElementById('copyTweakerCode').textContent = 'Copied!';
    setTimeout(() => {
      document.getElementById('copyTweakerCode').textContent = 'Copy Code';
    }, 2000);
  });
});

document.getElementById('resetTweaker').addEventListener('click', () => {
  document.getElementById('tweakDuration').value = 0.6;
  document.getElementById('tweakHeight').value = 120;
  document.getElementById('tweakX1').value = 0.5;
  document.getElementById('tweakY1').value = 0;
  document.getElementById('tweakX2').value = 1;
  document.getElementById('tweakY2').value = 0.5;
  updateTweaker();
});

// Balloon Floater Editor
let floaterConfig = {
  minDur: 4, maxDur: 6, drift: 0, wobble: 0, wobbleSpeed: 1, minSize: 1.5, maxSize: 3
};

document.getElementById('adminFloaterBtn').addEventListener('click', () => {
  document.getElementById('floaterTweaker').classList.toggle('hidden');
  updateFloaterCode();
});
document.getElementById('closeFloater').addEventListener('click', () => {
  document.getElementById('floaterTweaker').classList.add('hidden');
});

const floaterSliders = ['floatMinDur', 'floatMaxDur', 'floatDrift', 'floatWobble', 'floatWobbleSpeed', 'floatMinSize', 'floatMaxSize'];
floaterSliders.forEach(id => {
  document.getElementById(id).addEventListener('input', () => {
    floaterConfig.minDur = parseFloat(document.getElementById('floatMinDur').value);
    floaterConfig.maxDur = parseFloat(document.getElementById('floatMaxDur').value);
    floaterConfig.drift = parseFloat(document.getElementById('floatDrift').value);
    floaterConfig.wobble = parseFloat(document.getElementById('floatWobble').value);
    floaterConfig.wobbleSpeed = parseFloat(document.getElementById('floatWobbleSpeed').value);
    floaterConfig.minSize = parseFloat(document.getElementById('floatMinSize').value);
    floaterConfig.maxSize = parseFloat(document.getElementById('floatMaxSize').value);
    document.getElementById('floatMinDurVal').textContent = floaterConfig.minDur;
    document.getElementById('floatMaxDurVal').textContent = floaterConfig.maxDur;
    document.getElementById('floatDriftVal').textContent = floaterConfig.drift;
    document.getElementById('floatWobbleVal').textContent = floaterConfig.wobble;
    document.getElementById('floatWobbleSpeedVal').textContent = floaterConfig.wobbleSpeed;
    document.getElementById('floatMinSizeVal').textContent = floaterConfig.minSize;
    document.getElementById('floatMaxSizeVal').textContent = floaterConfig.maxSize;
    updateFloaterCode();
    updateFloaterStyle();
  });
});

// Click preview to spawn test floaters
document.getElementById('floaterPreview').addEventListener('click', (e) => {
  const container = document.getElementById('floaterPreview');
  const rect = container.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const floater = document.createElement('div');
  floater.classList.add('float-emoji', 'float-test');
  floater.textContent = '🍪';
  const drift = (Math.random() - 0.5) * floaterConfig.drift * 2;
  floater.style.left = (x + drift) + 'px';
  floater.style.bottom = '0px';
  const duration = floaterConfig.minDur + Math.random() * (floaterConfig.maxDur - floaterConfig.minDur);
  floater.style.animationDuration = duration + 's';
  const size = floaterConfig.minSize + Math.random() * (floaterConfig.maxSize - floaterConfig.minSize);
  floater.style.fontSize = size + 'rem';
  if (floaterConfig.wobble > 0) {
    floater.style.animation = `floatUp ${duration}s ease-out forwards, floatWobble ${floaterConfig.wobbleSpeed}s ease-in-out infinite`;
  }
  container.appendChild(floater);
  setTimeout(() => floater.remove(), duration * 1000);
});

let floaterStyleEl = null;
function updateFloaterStyle() {
  if (!floaterStyleEl) {
    floaterStyleEl = document.createElement('style');
    document.head.appendChild(floaterStyleEl);
  }
  floaterStyleEl.textContent = `
    @keyframes floatWobble {
      0%, 100% { margin-left: -${floaterConfig.wobble}px; }
      50% { margin-left: ${floaterConfig.wobble}px; }
    }
  `;
}

function updateFloaterCode() {
  const code = `// Floater config — paste into app.js to replace floaterConfig
floaterConfig = {
  minDur: ${floaterConfig.minDur},
  maxDur: ${floaterConfig.maxDur},
  drift: ${floaterConfig.drift},
  wobble: ${floaterConfig.wobble},
  wobbleSpeed: ${floaterConfig.wobbleSpeed},
  minSize: ${floaterConfig.minSize},
  maxSize: ${floaterConfig.maxSize}
};

// CSS keyframe for wobble (add to style.css):
@keyframes floatWobble {
  0%, 100% { margin-left: -${floaterConfig.wobble}px; }
  50% { margin-left: ${floaterConfig.wobble}px; }
}

// In createFloatingEmoji, use:
// duration = ${floaterConfig.minDur} + Math.random() * ${(floaterConfig.maxDur - floaterConfig.minDur).toFixed(1)};
// size = ${floaterConfig.minSize} + Math.random() * ${(floaterConfig.maxSize - floaterConfig.minSize).toFixed(2)};
// wobble: animation = floatUp + floatWobble ${floaterConfig.wobbleSpeed}s ease-in-out infinite`;
  document.getElementById('floaterCode').textContent = code;
}

document.getElementById('copyFloaterCode').addEventListener('click', () => {
  navigator.clipboard.writeText(document.getElementById('floaterCode').textContent).then(() => {
    document.getElementById('copyFloaterCode').textContent = 'Copied!';
    setTimeout(() => { document.getElementById('copyFloaterCode').textContent = 'Copy Code'; }, 2000);
  });
});

document.getElementById('resetFloater').addEventListener('click', () => {
  floaterConfig = { minDur: 4, maxDur: 6, drift: 0, wobble: 0, wobbleSpeed: 1, minSize: 1.5, maxSize: 3 };
  document.getElementById('floatMinDur').value = 4;
  document.getElementById('floatMaxDur').value = 6;
  document.getElementById('floatDrift').value = 0;
  document.getElementById('floatWobble').value = 0;
  document.getElementById('floatWobbleSpeed').value = 1;
  document.getElementById('floatMinSize').value = 1.5;
  document.getElementById('floatMaxSize').value = 3;
  floaterSliders.forEach(id => {
    document.getElementById(id).dispatchEvent(new Event('input'));
  });
});

// Voting
document.getElementById('optionA').addEventListener('click', (e) => {
  if (state.locked || !state.started || state.finished || goActive) return;
  socket.emit('vote', { questionIndex: state.currentQuestion, option: 'a' });
  myClicks.a++;
  updateMyCount();
  trackClickSpeed('a');
  const qa = state.questions[state.currentQuestion];
  createFloatingEmoji(e, document.getElementById('optionA'), qa.emoji_a, 'a', qa.img_a);
  createRipple(e, document.getElementById('optionA'));
});

document.getElementById('optionB').addEventListener('click', (e) => {
  if (state.locked || !state.started || state.finished || goActive) return;
  socket.emit('vote', { questionIndex: state.currentQuestion, option: 'b' });
  myClicks.b++;
  updateMyCount();
  trackClickSpeed('b');
  const qb = state.questions[state.currentQuestion];
  createFloatingEmoji(e, document.getElementById('optionB'), qb.emoji_b, 'b', qb.img_b);
  createRipple(e, document.getElementById('optionB'));
});

document.getElementById('optionC').addEventListener('click', (e) => {
  if (state.locked || !state.started || state.finished || goActive) return;
  socket.emit('vote', { questionIndex: state.currentQuestion, option: 'c' });
  myClicks.c++;
  updateMyCount();
  trackClickSpeed('c');
  const qc = state.questions[state.currentQuestion];
  createFloatingEmoji(e, document.getElementById('optionC'), qc.emoji_c, 'c', qc.img_c);
  createRipple(e, document.getElementById('optionC'));
});

function updateMyCount() {
  document.getElementById('countA').textContent = myClicks.a;
  document.getElementById('countB').textContent = myClicks.b;
  document.getElementById('countC').textContent = myClicks.c;
}

function trackClickSpeed(option) {
  const now = Date.now();
  const elapsed = now - lastClickTime[option];
  lastClickTime[option] = now;
  if (elapsed < 500) {
    clickSpeed[option] = Math.min(clickSpeed[option] + 1, 10);
  } else {
    clickSpeed[option] = Math.max(clickSpeed[option] - 1, 0);
  }
}

function createFloatingEmoji(e, container, emoji, option, imgSrc) {
  const floater = document.createElement('div');
  floater.classList.add('float-emoji');
  if (imgSrc) {
    const img = document.createElement('img');
    img.src = imgSrc;
    img.classList.add('float-img');
    floater.appendChild(img);
  } else {
    floater.textContent = emoji;
  }
  const rect = container.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const randomX = (Math.random() - 0.5) * 70;
  floater.style.left = (x + randomX) + 'px';
  floater.style.top = y + 'px';
  floater.style.bottom = 'auto';
  const duration = 5 + Math.random() * 2.0;
  const size = 1.25 + Math.random() * 2.75;
  floater.style.fontSize = size + 'rem';
  floater.style.animation = `floatUp ${duration}s ease-out forwards, floatWobble 1s ease-in-out infinite`;
  container.appendChild(floater);
  setTimeout(() => floater.remove(), duration * 1000);
}

function createRipple(e, container) {
  const ripple = document.createElement('div');
  ripple.classList.add('ripple');
  const rect = container.getBoundingClientRect();
  ripple.style.left = (e.clientX - rect.left - 20) + 'px';
  ripple.style.top = (e.clientY - rect.top - 20) + 'px';
  container.appendChild(ripple);
  setTimeout(() => ripple.remove(), 600);
}

// State updates
let adminWasInGame = false;
socket.on('gameState', (newState) => {
  const wasStarted = state.started;
  state = newState;
  if (!state.started && wasStarted && (isAdmin || isPlayer)) {
    // Game was reset — go back to landing
    isAdmin = false;
    isPlayer = false;
    adminWasInGame = false;
    showScreen('landing');
    return;
  }
  if (state.started) adminWasInGame = true;
  if (isAdmin) {
    showScreen('admin');
    renderAdmin();
  } else if (isPlayer) {
    if (state.started && state.showingInstructions) {
      showScreen('instructions');
    } else if (state.started) {
      showScreen('game');
      renderGame();
      showGoOverlay();
    } else {
      showScreen('waiting');
    }
  }
});

socket.on('timerTick', (seconds) => {
  state.timer = seconds;
  if (isAdmin) {
    const timerEl = document.getElementById('adminTimer');
    if (timerEl) timerEl.textContent = seconds;
  }
  if (isPlayer) {
    document.getElementById('gameTimer').textContent = seconds;
  }
});

socket.on('voteUpdate', ({ questionIndex, votes }) => {
  state.votes[questionIndex] = votes;
  // Players only see their own count (updated locally), admin sees totals
  if (isAdmin) {
    document.getElementById('adminVoteA').textContent = votes.a;
    document.getElementById('adminVoteB').textContent = votes.b;
    document.getElementById('adminVoteC').textContent = votes.c;
  }
});

function setOptionDisplay(elementId, emoji, imgSrc) {
  const el = document.getElementById(elementId);
  if (imgSrc) {
    el.innerHTML = `<img src="${imgSrc}" alt="" class="option-img">`;
  } else {
    el.textContent = emoji;
    // Clear any leftover img
    if (el.querySelector('img')) el.textContent = emoji;
  }
}

let lastRenderedQuestion = -1;
let goShownForQuestion = -1;
let goActive = false;

function showGoOverlay() {
  if (goShownForQuestion === state.currentQuestion) return;
  if (state.locked) return;
  goShownForQuestion = state.currentQuestion;
  goActive = true;
  const overlay = document.getElementById('goOverlay');
  overlay.classList.remove('hidden');
  // Re-trigger animation by removing and re-adding
  overlay.style.animation = 'none';
  overlay.offsetHeight; // force reflow
  overlay.style.animation = '';
  setTimeout(() => {
    overlay.classList.add('hidden');
    goActive = false;
  }, 1500);
}

function renderGame() {
  const q = state.questions[state.currentQuestion];

  // Reset personal clicks when question changes
  if (lastRenderedQuestion !== state.currentQuestion) {
    myClicks = { a: 0, b: 0, c: 0 };
    clickSpeed = { a: 0, b: 0, c: 0 };
    lastRenderedQuestion = state.currentQuestion;
  }

  document.getElementById('questionCounter').textContent = `${state.currentQuestion + 1} / ${state.questions.length}`;
  document.getElementById('gameTimer').textContent = state.timer;
  setOptionDisplay('emojiA', q.emoji_a, q.img_a);
  setOptionDisplay('emojiB', q.emoji_b, q.img_b);
  setOptionDisplay('emojiC', q.emoji_c, q.img_c);
  document.getElementById('labelA').textContent = q.optionA;
  document.getElementById('labelB').textContent = q.optionB;
  document.getElementById('labelC').textContent = q.optionC;
  document.getElementById('countA').textContent = myClicks.a;
  document.getElementById('countB').textContent = myClicks.b;
  document.getElementById('countC').textContent = myClicks.c;

  const overlay = document.getElementById('lockedOverlay');
  if (state.locked) {
    overlay.classList.remove('hidden');
  } else {
    overlay.classList.add('hidden');
  }
}

function renderAdmin() {
  const q = state.questions[state.currentQuestion];
  const adminWaiting = document.getElementById('adminWaiting');
  const adminInstructions = document.getElementById('adminInstructions');
  const adminGame = document.getElementById('adminGame');

  // Hide all mirror states
  adminWaiting.classList.add('hidden');
  adminInstructions.classList.add('hidden');
  adminGame.classList.add('hidden');

  const startBtn = document.getElementById('adminStart');
  const resultsBtn = document.getElementById('adminResults');
  const resetBtn = document.getElementById('adminReset');
  const topControls = document.querySelector('.admin-top-controls');
  if (!state.started) {
    // Players are in lobby / waiting
    adminWaiting.classList.remove('hidden');
    startBtn.textContent = 'Start Game';
    startBtn.classList.remove('hidden');
    resultsBtn.classList.add('hidden');
    resetBtn.classList.add('hidden');
    topControls.classList.remove('has-sides');
  } else if (state.showingInstructions) {
    // Players are seeing "How to Play"
    adminInstructions.classList.remove('hidden');
    startBtn.textContent = 'Start First Question';
    startBtn.classList.remove('hidden');
    resultsBtn.classList.add('hidden');
    resetBtn.classList.add('hidden');
    topControls.classList.remove('has-sides');
  } else {
    // Active game — hide start, show results left + reset right
    startBtn.classList.add('hidden');
    resultsBtn.classList.remove('hidden');
    resetBtn.classList.remove('hidden');
    topControls.classList.add('has-sides');
    // Active game — show question with blurred tallies
    adminGame.classList.remove('hidden');
    document.getElementById('adminCounter').textContent = `${state.currentQuestion + 1} / ${state.questions.length}`;
    document.getElementById('adminTimer').textContent = state.timer;
    setOptionDisplay('adminEmojiA', q.emoji_a, q.img_a);
    setOptionDisplay('adminEmojiB', q.emoji_b, q.img_b);
    setOptionDisplay('adminEmojiC', q.emoji_c, q.img_c);
    document.getElementById('adminLabelA').textContent = q.optionA;
    document.getElementById('adminLabelB').textContent = q.optionB;
    document.getElementById('adminLabelC').textContent = q.optionC;
    document.getElementById('adminVoteA').textContent = state.votes[state.currentQuestion].a;
    document.getElementById('adminVoteB').textContent = state.votes[state.currentQuestion].b;
    document.getElementById('adminVoteC').textContent = state.votes[state.currentQuestion].c;

    document.getElementById('adminPrev').disabled = state.currentQuestion === 0;
    document.getElementById('adminNext').disabled = state.currentQuestion === state.questions.length - 1;
  }
}

function stopResultsFlood() {
  if (resultsFloodInterval) {
    clearInterval(resultsFloodInterval);
    resultsFloodInterval = null;
  }
}

function renderResults() {
  stopResultsFlood();

  const qi = resultsOrder.length ? resultsOrder[resultsIndex] : resultsIndex;
  const q = state.questions[qi];
  const votes = state.votes[qi];

  // Determine winner
  const max = Math.max(votes.a, votes.b, votes.c);
  const winners = [];
  if (votes.a === max) winners.push('a');
  if (votes.b === max) winners.push('b');
  if (votes.c === max) winners.push('c');

  document.getElementById('resultsCounter').textContent = `${resultsIndex + 1} / ${state.questions.length}`;
  setOptionDisplay('resultEmojiA', q.emoji_a, q.img_a);
  setOptionDisplay('resultEmojiB', q.emoji_b, q.img_b);
  setOptionDisplay('resultEmojiC', q.emoji_c, q.img_c);
  document.getElementById('resultLabelA').textContent = q.optionA;
  document.getElementById('resultLabelB').textContent = q.optionB;
  document.getElementById('resultLabelC').textContent = q.optionC;
  document.getElementById('resultCountA').textContent = votes.a;
  document.getElementById('resultCountB').textContent = votes.b;
  document.getElementById('resultCountC').textContent = votes.c;

  document.getElementById('resultsPrev').disabled = resultsIndex === 0;
  document.getElementById('resultsNext').disabled = resultsIndex === state.questions.length - 1;

  const optA = document.getElementById('resultOptionA');
  const optB = document.getElementById('resultOptionB');
  const optC = document.getElementById('resultOptionC');

  // Reset classes
  [optA, optB, optC].forEach(el => el.classList.remove('winner-side', 'loser-side'));

  // Highlight winner(s)
  const optMap = { a: optA, b: optB, c: optC };
  const emojiMap = { a: q.emoji_a, b: q.emoji_b, c: q.emoji_c };
  const imgMap = { a: q.img_a, b: q.img_b, c: q.img_c };
  ['a', 'b', 'c'].forEach(key => {
    if (winners.includes(key)) {
      optMap[key].classList.add('winner-side');
    } else {
      optMap[key].classList.add('loser-side');
    }
  });

  // If all tied, remove loser class
  if (winners.length === 3) {
    [optA, optB, optC].forEach(el => el.classList.remove('loser-side'));
  }

  // Show player names on winning option(s)
  [optA, optB, optC].forEach(el => {
    const existing = el.querySelector('.winner-names');
    if (existing) existing.remove();
  });
  const qResults = playerResults[qi];
  if (qResults) {
    winners.forEach(key => {
      const names = qResults[key];
      if (names && names.length > 0) {
        const namesDiv = document.createElement('div');
        namesDiv.className = 'winner-names';
        namesDiv.textContent = names.join(', ');
        optMap[key].appendChild(namesDiv);
      }
    });
  }

  // Clear existing floating emojis
  [optA, optB, optC].forEach(el => el.querySelectorAll('.float-emoji').forEach(f => f.remove()));

  // Flood emojis on winner side(s)
  resultsFloodInterval = setInterval(() => {
    winners.forEach(key => {
      for (let i = 0; i < 3; i++) {
        spawnResultEmoji(optMap[key], emojiMap[key], imgMap[key]);
      }
    });
  }, 100);
}

function spawnResultEmoji(container, emoji, imgSrc) {
  const floater = document.createElement('div');
  floater.classList.add('float-emoji');
  if (imgSrc) {
    const img = document.createElement('img');
    img.src = imgSrc;
    img.classList.add('float-img');
    floater.appendChild(img);
  } else {
    floater.textContent = emoji;
  }
  const rect = container.getBoundingClientRect();
  const x = Math.random() * rect.width;
  floater.style.left = x + 'px';
  floater.style.bottom = '-50px';
  const duration = 5 + Math.random() * 2;
  const size = 1.25 + Math.random() * 2.75;
  floater.style.animation = `floatUp ${duration}s ease-out forwards, floatWobble 1s ease-in-out infinite`;
  floater.style.fontSize = size + 'rem';
  container.appendChild(floater);
  setTimeout(() => floater.remove(), duration * 1000);
}
