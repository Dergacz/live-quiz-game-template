import { WebSocket } from 'ws';
import crypto from 'crypto';
import type { Game } from './types.js';
import { users, games } from './state.js';

export function generateId(): string {
  return crypto.randomUUID();
}

export function generateCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const existingCodes = new Set([...games.values()].map((g) => g.code));
  let code: string;
  do {
    code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (existingCodes.has(code));
  return code;
}

export function send(ws: WebSocket, type: string, data: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, data, id: 0 }));
  }
}

export function broadcastToGame(game: Game, type: string, data: unknown): void {
  for (const player of game.players) {
    if (player.ws) send(player.ws, type, data);
  }
  const hostWs = users.get(game.hostId)?.ws;
  if (hostWs) send(hostWs, type, data);
}

export function getPlayersPublic(game: Game): { name: string; index: string; score: number }[] {
  return game.players.map((p) => ({ name: p.name, index: p.index, score: p.score }));
}

export function calculateScore(timeLimitSec: number, answerTimestamp: number, questionStartTime: number): number {
  const elapsedSec = (answerTimestamp - questionStartTime) / 1000;
  const timeRemaining = timeLimitSec - elapsedSec;
  return Math.max(0, Math.round(1000 * (timeRemaining / timeLimitSec)));
}
