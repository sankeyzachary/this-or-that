const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const questions = [
  { id: 1, optionA: 'Cookies', optionB: 'Ice Cream', optionC: 'Cake', emoji_a: '🍪', emoji_b: '🍦', emoji_c: '🎂' },
  { id: 2, optionA: 'Beach', optionB: 'Mountains', optionC: 'City', emoji_a: '🏖️', emoji_b: '🏔️', emoji_c: '🏙️' },
  { id: 3, optionA: 'Netflix', optionB: 'YouTube', optionC: 'Pinterest', emoji_a: '🎬', emoji_b: '📺', emoji_c: '📌', img_a: '/images/netflix.png', img_b: '/images/youtube.webp', img_c: '/images/pinterest.webp' },
  { id: 4, optionA: 'Morning', optionB: 'Night Owl', optionC: 'Afternoon', emoji_a: '🌅', emoji_b: '🦉', emoji_c: '☀️' },
  { id: 5, optionA: 'Cats', optionB: 'Dogs', optionC: 'Fish', emoji_a: '🐱', emoji_b: '🐶', emoji_c: '🐟' },
  { id: 6, optionA: 'Pizza', optionB: 'Tacos', optionC: 'Sushi', emoji_a: '🍕', emoji_b: '🌮', emoji_c: '🍣' },
  { id: 7, optionA: 'Summer', optionB: 'Winter', optionC: 'Fall', emoji_a: '☀️', emoji_b: '❄️', emoji_c: '🍂' },
  { id: 8, optionA: 'Text', optionB: 'Call', optionC: 'Voice Note', emoji_a: '💬', emoji_b: '📞', emoji_c: '🎙️' },
  { id: 9, optionA: 'Coffee', optionB: 'Tea', optionC: 'Energy Drink', emoji_a: '☕', emoji_b: '🍵', emoji_c: '⚡' },
  { id: 10, optionA: 'Spotify', optionB: 'Apple Music', optionC: 'Radio', emoji_a: '💚', emoji_b: '🩷', emoji_c: '📻', img_a: '/images/spotify.png', img_b: '/images/apple-music.png' },
  { id: 11, optionA: 'Marvel', optionB: 'DC', optionC: 'Anime', emoji_a: '🦸', emoji_b: '🦇', emoji_c: '⚔️' },
  { id: 12, optionA: 'Road Trip', optionB: 'Flight', optionC: 'Train', emoji_a: '🚗', emoji_b: '✈️', emoji_c: '🚂' },
  { id: 13, optionA: 'Pancakes', optionB: 'Waffles', optionC: 'French Toast', emoji_a: '🥞', emoji_b: '🧇', emoji_c: '🍞' },
  { id: 14, optionA: 'Sneakers', optionB: 'Boots', optionC: 'Sandals', emoji_a: '👟', emoji_b: '🥾', emoji_c: '🩴' },
  { id: 15, optionA: 'Board Game', optionB: 'Video Game', optionC: 'Card Game', emoji_a: '🎲', emoji_b: '🎮', emoji_c: '🃏' },
  { id: 16, optionA: 'Chocolate', optionB: 'Gummy', optionC: 'Sour', emoji_a: '🍫', emoji_b: '🐻', emoji_c: '🍋' },
];

let gameState = {
  started: false,
  showingInstructions: false,
  currentQuestion: 0,
  locked: false,
  finished: false,
  timer: 15,
  votes: questions.map(() => ({ a: 0, b: 0, c: 0 })),
};

let players = {}; // socketId -> { name }
let playerVotesMap = {}; // socketId -> { questionIndex -> 'a'|'b'|'c' }
let playerClicksMap = {}; // socketId -> { questionIndex -> { a, b, c } }

let timerInterval = null;

function startTimer() {
  clearInterval(timerInterval);
  gameState.timer = 15;
  gameState.locked = false;
  timerInterval = setInterval(() => {
    gameState.timer--;
    io.emit('timerTick', gameState.timer);
    if (gameState.timer <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      gameState.locked = true;
      io.emit('gameState', { ...gameState, questions });
    }
  }, 1000);
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

function resetGame() {
  stopTimer();
  gameState = {
    started: false,
    showingInstructions: false,
    currentQuestion: 0,
    locked: false,
    finished: false,
    timer: 15,
    votes: questions.map(() => ({ a: 0, b: 0, c: 0 })),
  };
}

io.on('connection', (socket) => {
  const voteCounts = {};

  socket.emit('gameState', { ...gameState, questions });

  socket.on('adminLogin', (password) => {
    if (password === 'admin') {
      socket.emit('adminAuth', true);
      socket.join('admins');
      socket.emit('playerList', Object.values(players).map(p => p.name));
    } else {
      socket.emit('adminAuth', false);
    }
  });

  socket.on('setName', (name) => {
    if (typeof name === 'string' && name.trim().length > 0) {
      players[socket.id] = { name: name.trim().substring(0, 20) };
      io.to('admins').emit('playerList', Object.values(players).map(p => p.name));
    }
  });

  socket.on('disconnect', () => {
    delete players[socket.id];
    io.to('admins').emit('playerList', Object.values(players).map(p => p.name));
  });

  socket.on('startGame', () => {
    stopTimer();
    gameState = {
      started: true,
      showingInstructions: true,
      currentQuestion: 0,
      locked: false,
      finished: false,
      timer: 15,
      votes: questions.map(() => ({ a: 0, b: 0, c: 0 })),
    };
    playerVotesMap = {};
    playerClicksMap = {};
    io.emit('gameState', { ...gameState, questions });
  });

  socket.on('nextQuestion', () => {
    if (gameState.showingInstructions) {
      // First "next" moves from instructions to question 1
      gameState.showingInstructions = false;
      io.emit('gameState', { ...gameState, questions });
      startTimer();
    } else if (gameState.currentQuestion < questions.length - 1) {
      gameState.currentQuestion++;
      gameState.locked = false;
      io.emit('gameState', { ...gameState, questions });
      startTimer();
    }
  });

  socket.on('prevQuestion', () => {
    if (gameState.currentQuestion > 0) {
      gameState.currentQuestion--;
      gameState.locked = false;
      io.emit('gameState', { ...gameState, questions });
      startTimer();
    }
  });

  socket.on('lockQuestion', () => {
    stopTimer();
    gameState.locked = true;
    gameState.timer = 0;
    io.emit('gameState', { ...gameState, questions });
  });

  socket.on('unlockQuestion', () => {
    gameState.locked = false;
    io.emit('gameState', { ...gameState, questions });
    startTimer();
  });

  socket.on('showResults', () => {
    gameState.finished = true;
    io.emit('gameState', { ...gameState, questions });
  });

  socket.on('resetGame', () => {
    resetGame();
    io.emit('gameState', { ...gameState, questions });
  });

  socket.on('vote', ({ questionIndex, option }) => {
    if (!gameState.locked && gameState.started && !gameState.finished) {
      if (questionIndex === gameState.currentQuestion) {
        const key = `${questionIndex}`;
        voteCounts[key] = (voteCounts[key] || 0) + 1;
        if (voteCounts[key] > 100) return;
        if (option === 'a') gameState.votes[questionIndex].a++;
        if (option === 'b') gameState.votes[questionIndex].b++;
        if (option === 'c') gameState.votes[questionIndex].c++;

        // Track this player's clicks per option per question
        if (!playerClicksMap[socket.id]) playerClicksMap[socket.id] = {};
        if (!playerClicksMap[socket.id][questionIndex]) {
          playerClicksMap[socket.id][questionIndex] = { a: 0, b: 0, c: 0 };
        }
        playerClicksMap[socket.id][questionIndex][option]++;
        const counts = playerClicksMap[socket.id][questionIndex];
        const maxClicks = Math.max(counts.a, counts.b, counts.c);
        if (!playerVotesMap[socket.id]) playerVotesMap[socket.id] = {};
        if (counts.a === maxClicks) playerVotesMap[socket.id][questionIndex] = 'a';
        else if (counts.b === maxClicks) playerVotesMap[socket.id][questionIndex] = 'b';
        else playerVotesMap[socket.id][questionIndex] = 'c';

        io.emit('voteUpdate', { questionIndex, votes: gameState.votes[questionIndex] });
      }
    }
  });

  socket.on('getPlayerResults', () => {
    const results = {};
    for (const [sid, votes] of Object.entries(playerVotesMap)) {
      const name = players[sid]?.name;
      if (!name) continue;
      for (const [qi, choice] of Object.entries(votes)) {
        if (!results[qi]) results[qi] = { a: [], b: [], c: [] };
        results[qi][choice].push(name);
      }
    }
    socket.emit('playerResults', results);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
