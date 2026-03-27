import type { WebSocket } from 'ws';
import type { Player, Game, User, RegData, CreateGameData, JoinGameData, StartGameData, AnswerData } from './types.js';
import { users, games, wsToUser } from './state.js';
import { generateId, generateCode, send, broadcastToGame, getPlayersPublic } from './helpers.js';
import { sendNextQuestion, endQuestion } from './gameFlow.js';

export function handleReg(ws: WebSocket, data: RegData): void {
  if (!data.name || !data.password) {
    send(ws, 'reg', { name: '', index: '', error: true, errorText: 'Name and password are required' });
    return;
  }

  let existingUser: User | undefined;
  for (const user of users.values()) {
    if (user.name === data.name) {
      existingUser = user;
      break;
    }
  }

  if (existingUser) {
    if (existingUser.password !== data.password) {
      send(ws, 'reg', { name: data.name, index: '', error: true, errorText: 'Wrong password' });
      return;
    }
    if (existingUser.ws && existingUser.ws !== ws) {
      wsToUser.delete(existingUser.ws);
    }
    existingUser.ws = ws;
    wsToUser.set(ws, existingUser.index);
    send(ws, 'reg', { name: existingUser.name, index: existingUser.index, error: false, errorText: '' });
  } else {
    const index = generateId();
    const newUser: User = { name: data.name, password: data.password, index, ws };
    users.set(index, newUser);
    wsToUser.set(ws, index);
    send(ws, 'reg', { name: data.name, index, error: false, errorText: '' });
  }
}

export function handleCreateGame(ws: WebSocket, data: CreateGameData): void {
  const userIndex = wsToUser.get(ws);
  if (!userIndex) {
    send(ws, 'error', { message: 'You must register first' });
    return;
  }

  if (!data.questions || !Array.isArray(data.questions) || data.questions.length === 0) {
    send(ws, 'error', { message: 'Questions are required' });
    return;
  }

  const gameId = generateId();
  const code = generateCode();

  const game: Game = {
    id: gameId,
    code,
    hostId: userIndex,
    questions: data.questions,
    players: [],
    currentQuestion: 0,
    status: 'waiting',
    playerAnswers: new Map(),
  };

  games.set(gameId, game);
  send(ws, 'game_created', { gameId, code });
}

export function handleJoinGame(ws: WebSocket, data: JoinGameData): void {
  const userIndex = wsToUser.get(ws);
  if (!userIndex) {
    send(ws, 'error', { message: 'You must register first' });
    return;
  }

  const user = users.get(userIndex);
  if (!user) {
    send(ws, 'error', { message: 'User not found' });
    return;
  }

  const code = data.code.toUpperCase();
  let game: Game | undefined;
  for (const g of games.values()) {
    if (g.code === code) {
      game = g;
      break;
    }
  }

  if (!game) {
    send(ws, 'error', { message: 'Game not found' });
    return;
  }

  if (game.status !== 'waiting') {
    send(ws, 'error', { message: 'Game has already started' });
    return;
  }

  if (game.hostId === userIndex) {
    send(ws, 'error', { message: 'Host cannot join as a player' });
    return;
  }

  if (game.players.some((p) => p.index === userIndex)) {
    send(ws, 'error', { message: 'You have already joined this game' });
    return;
  }

  const player: Player = { name: user.name, index: userIndex, score: 0, ws };
  game.players.push(player);

  send(ws, 'game_joined', { gameId: game.id });
  broadcastToGame(game, 'player_joined', { playerName: user.name, playerCount: game.players.length });
  broadcastToGame(game, 'update_players', getPlayersPublic(game));
}

export function handleStartGame(ws: WebSocket, data: StartGameData): void {
  const userIndex = wsToUser.get(ws);
  if (!userIndex) {
    send(ws, 'error', { message: 'You must register first' });
    return;
  }

  const game = games.get(data.gameId);
  if (!game) {
    send(ws, 'error', { message: 'Game not found' });
    return;
  }

  if (game.hostId !== userIndex) {
    send(ws, 'error', { message: 'Only the host can start the game' });
    return;
  }

  if (game.status !== 'waiting') {
    send(ws, 'error', { message: 'Game has already started' });
    return;
  }

  game.status = 'in_progress';
  game.currentQuestion = 0;
  sendNextQuestion(game);
}

export function handleAnswer(ws: WebSocket, data: AnswerData): void {
  const userIndex = wsToUser.get(ws);
  if (!userIndex) {
    send(ws, 'error', { message: 'You must register first' });
    return;
  }

  const game = games.get(data.gameId);
  if (!game) {
    send(ws, 'error', { message: 'Game not found' });
    return;
  }

  if (game.status !== 'in_progress') {
    send(ws, 'error', { message: 'Game is not in progress' });
    return;
  }

  if (data.questionIndex !== game.currentQuestion) {
    send(ws, 'error', { message: 'Wrong question index' });
    return;
  }

  const player = game.players.find((p) => p.index === userIndex);
  if (!player) {
    send(ws, 'error', { message: 'You are not in this game' });
    return;
  }

  if (player.hasAnswered) {
    send(ws, 'error', { message: 'You have already answered' });
    return;
  }

  player.hasAnswered = true;
  player.answerTime = Date.now();
  game.playerAnswers.set(userIndex, { answerIndex: data.answerIndex, timestamp: Date.now() });

  send(ws, 'answer_accepted', { questionIndex: data.questionIndex });

  const allAnswered = game.players.every((p) => p.hasAnswered || !p.ws);
  if (allAnswered) {
    endQuestion(game);
  }
}

export function handleDisconnect(ws: WebSocket): void {
  const userIndex = wsToUser.get(ws);
  if (!userIndex) return;

  wsToUser.delete(ws);
  const user = users.get(userIndex);
  if (user && user.ws === ws) user.ws = undefined;

  for (const game of games.values()) {
    const playerIndex = game.players.findIndex((p) => p.index === userIndex);
    if (playerIndex === -1) continue;

    if (game.status === 'waiting') {
      game.players.splice(playerIndex, 1);
      broadcastToGame(game, 'update_players', getPlayersPublic(game));
    } else if (game.status === 'in_progress') {
      game.players[playerIndex].ws = undefined;
      const allAnswered = game.players.every((p) => p.hasAnswered || !p.ws);
      if (allAnswered && game.questionTimer) {
        endQuestion(game);
      }
    }
  }
}
