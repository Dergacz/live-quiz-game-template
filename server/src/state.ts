import type { WebSocket } from 'ws';
import type { User, Game } from './types.js';

export const users = new Map<string, User>();
export const games = new Map<string, Game>();
export const wsToUser = new Map<WebSocket, string>();
