import { WebSocketServer, WebSocket } from 'ws';
import type { WSMessage, RegData, CreateGameData, JoinGameData, StartGameData, AnswerData } from './types.js';
import { send } from './helpers.js';
import {
  handleReg,
  handleCreateGame,
  handleJoinGame,
  handleStartGame,
  handleAnswer,
  handleDisconnect,
} from './handlers.js';

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;

const wss = new WebSocketServer({ port: PORT });

wss.on('connection', (ws: WebSocket) => {
  ws.on('message', (raw: Buffer) => {
    let message: WSMessage;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      send(ws, 'error', { message: 'Invalid message format' });
      return;
    }

    const { type, data } = message;

    switch (type) {
      case 'reg':
        handleReg(ws, data);
        break;
      case 'create_game':
        handleCreateGame(ws, data);
        break;
      case 'join_game':
        handleJoinGame(ws, data);
        break;
      case 'start_game':
        handleStartGame(ws, data);
        break;
      case 'answer':
        handleAnswer(ws, data);
        break;
      default:
        send(ws, 'error', { message: `Unknown command: ${type}` });
    }
  });

  ws.on('close', () => handleDisconnect(ws));
});

console.log(`Quiz WebSocket server is running on ws://localhost:${PORT}`);
