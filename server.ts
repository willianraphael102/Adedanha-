import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  AVATAR_COLORS,
  CLASSIC_CATEGORIES,
  DEFAULT_CATEGORY_IDS,
  VALID_LETTERS,
  normalizeWord,
  startsWithRoundLetter,
} from './shared/gameTypes.ts';
import type {
  AnswerEvaluation,
  AvatarId,
  ClientToServerMessage,
  GamePhase,
  PlayerPublicState,
  PublicRoomSummary,
  ReactionType,
  RoomSettings,
  RoomState,
  RoundResult,
  ServerToClientMessage,
} from './shared/gameTypes.ts';
import { validateRoundAnswersWithWeb } from './server/validator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS_PER_ROOM = 16;
const ROULETTE_DURATION_MS = 3200;
const STOP_COUNTDOWN_MS = 5000;
const ROOM_IDLE_TTL_MS = 25 * 60 * 1000;
const ALLOWED_AVATARS: AvatarId[] = ['toucan', 'fox', 'frog', 'cat', 'capybara'];
const ALLOWED_REACTIONS: ReactionType[] = ['clap', 'laugh', 'wow', 'fire'];
const ALLOWED_CATEGORIES = new Set(CLASSIC_CATEGORIES.map((c) => c.id));
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface InternalPlayer {
  id: string;
  sessionToken: string;
  name: string;
  avatarId: AvatarId;
  color: string;
  socket: WebSocket | null;
  connected: boolean;
  score: number;
  uniqueCount: number;
  validCount: number;
  invalidCount: number;
  stopCalls: number;
  draft: Record<string, string>;
  submitted: boolean;
  lastReactionAt: number;
  joinedAt: number;
}

interface InternalRoom {
  code: string;
  settings: RoomSettings;
  phase: GamePhase;
  hostPlayerId: string;
  players: Map<string, InternalPlayer>;
  currentRound: number;
  currentLetter: string | null;
  usedLetters: string[];
  phaseEndsAt: number | null;
  rouletteSequence: string[];
  stoppedByPlayerId: string | null;
  stoppedByName: string | null;
  verifyError: string | null;
  latestRoundResult: RoundResult | null;
  roundHistory: RoundResult[];
  timer: ReturnType<typeof setTimeout> | null;
  lastActiveAt: number;
  verifyingInFlight: boolean;
}

interface SocketMeta {
  roomCode: string | null;
  playerId: string | null;
}

const rooms = new Map<string, InternalRoom>();
const socketMeta = new Map<WebSocket, SocketMeta>();
const allSockets = new Set<WebSocket>();

function safeSend(ws: WebSocket | null, payload: ServerToClientMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore transient send errors; close handler will clean up.
  }
}

function generateRoomCode(): string {
  for (let tries = 0; tries < 50; tries++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function sanitizeName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  return s.slice(0, 22);
}

function sanitizeRoomName(raw: unknown, fallbackHostName: string): string {
  const s = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!s) return `Sala de ${fallbackHostName}`;
  return s.slice(0, 32);
}

function sanitizeAvatar(raw: unknown): AvatarId {
  return ALLOWED_AVATARS.includes(raw as AvatarId) ? (raw as AvatarId) : 'toucan';
}

function sanitizeColor(raw: unknown): string {
  return typeof raw === 'string' && AVATAR_COLORS.includes(raw) ? raw : AVATAR_COLORS[0];
}

function sanitizeAnswer(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]/g, ' ').slice(0, 48);
}

function sanitizeSettings(
  current: RoomSettings,
  patch: Partial<RoomSettings> | undefined,
  hostName: string,
): RoomSettings {
  if (!patch) return current;
  const totalRounds =
    typeof patch.totalRounds === 'number' &&
    Number.isInteger(patch.totalRounds) &&
    patch.totalRounds >= 1 &&
    patch.totalRounds <= VALID_LETTERS.length
      ? patch.totalRounds
      : current.totalRounds;
  const roundDurationSec =
    patch.roundDurationSec === 60 ||
    patch.roundDurationSec === 90 ||
    patch.roundDurationSec === 120
      ? patch.roundDurationSec
      : current.roundDurationSec;
  const visibility =
    patch.visibility === 'publica' || patch.visibility === 'privada'
      ? patch.visibility
      : current.visibility;

  let categoryIds = current.categoryIds;
  if (Array.isArray(patch.categoryIds)) {
    const filtered = Array.from(
      new Set(patch.categoryIds.filter((id) => typeof id === 'string' && ALLOWED_CATEGORIES.has(id))),
    );
    if (filtered.length >= 3) {
      // Keep canonical classic order
      categoryIds = CLASSIC_CATEGORIES.map((c) => c.id).filter((id) => filtered.includes(id));
    }
  }

  const roomName =
    patch.roomName !== undefined ? sanitizeRoomName(patch.roomName, hostName) : current.roomName;

  return {
    totalRounds,
    roundDurationSec,
    categoryIds,
    visibility,
    roomName,
  };
}

function clearRoomTimer(room: InternalRoom): void {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
}

function countFilledCategories(player: InternalPlayer, categoryIds: string[]): number {
  let count = 0;
  for (const id of categoryIds) {
    if ((player.draft[id] ?? '').trim().length > 0) count++;
  }
  return count;
}

function buildPublicRoomState(room: InternalRoom): RoomState {
  const players: PlayerPublicState[] = Array.from(room.players.values())
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      color: p.color,
      isHost: p.id === room.hostPlayerId,
      connected: p.connected,
      score: p.score,
      uniqueCount: p.uniqueCount,
      validCount: p.validCount,
      invalidCount: p.invalidCount,
      stopCalls: p.stopCalls,
      filledCount: countFilledCategories(p, room.settings.categoryIds),
      submitted: p.submitted,
    }));

  return {
    code: room.code,
    settings: room.settings,
    phase: room.phase,
    hostPlayerId: room.hostPlayerId,
    players,
    currentRound: room.currentRound,
    currentLetter: room.currentLetter,
    usedLetters: room.usedLetters,
    phaseEndsAt: room.phaseEndsAt,
    rouletteSequence: room.rouletteSequence,
    stoppedByPlayerId: room.stoppedByPlayerId,
    stoppedByName: room.stoppedByName,
    verifyError: room.verifyError,
    latestRoundResult: room.latestRoundResult,
    roundHistory: room.roundHistory,
    serverTime: Date.now(),
  };
}

function getPublicRoomsList(): PublicRoomSummary[] {
  const list: PublicRoomSummary[] = [];
  for (const room of rooms.values()) {
    if (room.settings.visibility !== 'publica') continue;
    const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
    if (connectedCount === 0) continue;
    const host = room.players.get(room.hostPlayerId);
    list.push({
      code: room.code,
      roomName: room.settings.roomName,
      hostName: host?.name ?? 'Anfitrião',
      playerCount: connectedCount,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      phase: room.phase,
      currentRound: room.currentRound,
      totalRounds: room.settings.totalRounds,
      categoryCount: room.settings.categoryIds.length,
    });
  }
  return list.sort((a, b) => {
    if (a.phase === 'LOBBY' && b.phase !== 'LOBBY') return -1;
    if (a.phase !== 'LOBBY' && b.phase === 'LOBBY') return 1;
    return b.playerCount - a.playerCount;
  });
}

function broadcastPublicRoomsToLobbyBrowsers(): void {
  const payload: ServerToClientMessage = {
    type: 'public_rooms',
    rooms: getPublicRoomsList(),
  };
  for (const ws of allSockets) {
    const meta = socketMeta.get(ws);
    if (!meta?.roomCode) {
      safeSend(ws, payload);
    }
  }
}

function broadcastRoomState(room: InternalRoom): void {
  room.lastActiveAt = Date.now();
  const payload: ServerToClientMessage = {
    type: 'room_state',
    room: buildPublicRoomState(room),
  };
  for (const p of room.players.values()) {
    safeSend(p.socket, payload);
  }
}

function broadcastRoomNotice(
  room: InternalRoom,
  message: string,
  tone: 'info' | 'warning' | 'error' = 'info',
): void {
  const payload: ServerToClientMessage = { type: 'notice', message, tone };
  for (const p of room.players.values()) {
    safeSend(p.socket, payload);
  }
}

function ensureValidHost(room: InternalRoom): void {
  const currentHost = room.players.get(room.hostPlayerId);
  if (currentHost && currentHost.connected) return;
  const nextConnected = Array.from(room.players.values())
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .find((p) => p.connected);
  if (nextConnected) {
    room.hostPlayerId = nextConnected.id;
  }
}

function pickNextLetter(usedLetters: string[]): { target: string; sequence: string[] } {
  const available = VALID_LETTERS.filter((l) => !usedLetters.includes(l));
  const pool = available.length > 0 ? available : VALID_LETTERS;
  const target = pool[crypto.randomInt(pool.length)];

  const sequence: string[] = [];
  for (let i = 0; i < 16; i++) {
    sequence.push(VALID_LETTERS[crypto.randomInt(VALID_LETTERS.length)]);
  }
  sequence.push(target);
  return { target, sequence };
}

function startRoundRoulette(room: InternalRoom): void {
  clearRoomTimer(room);
  room.currentRound += 1;
  room.stoppedByPlayerId = null;
  room.stoppedByName = null;
  room.verifyError = null;
  room.latestRoundResult = null;

  for (const p of room.players.values()) {
    p.draft = {};
    p.submitted = false;
  }

  const { target, sequence } = pickNextLetter(room.usedLetters);
  room.currentLetter = target;
  room.usedLetters.push(target);
  room.rouletteSequence = sequence;
  room.phase = 'ROULETTE';
  room.phaseEndsAt = Date.now() + ROULETTE_DURATION_MS;

  broadcastRoomState(room);
  broadcastPublicRoomsToLobbyBrowsers();

  room.timer = setTimeout(() => {
    room.phase = 'PLAYING';
    room.phaseEndsAt = Date.now() + room.settings.roundDurationSec * 1000;
    broadcastRoomState(room);
    broadcastPublicRoomsToLobbyBrowsers();

    room.timer = setTimeout(() => {
      void finalizeAndVerifyRound(room);
    }, room.settings.roundDurationSec * 1000);
  }, ROULETTE_DURATION_MS);
}

async function finalizeAndVerifyRound(room: InternalRoom): Promise<void> {
  if (room.verifyingInFlight) return;
  if (room.phase !== 'PLAYING' && room.phase !== 'STOP_COUNTDOWN' && room.phase !== 'VERIFY_ERROR') {
    return;
  }

  clearRoomTimer(room);
  room.verifyingInFlight = true;
  room.phase = 'VERIFYING';
  room.phaseEndsAt = null;
  room.verifyError = null;

  const participatingPlayers = Array.from(room.players.values()).sort(
    (a, b) => a.joinedAt - b.joinedAt,
  );
  for (const p of participatingPlayers) {
    p.submitted = true;
  }

  broadcastRoomState(room);
  broadcastPublicRoomsToLobbyBrowsers();

  const letter = room.currentLetter ?? 'A';
  const candidates: Array<{ categoryId: string; rawAnswer: string }> = [];

  for (const p of participatingPlayers) {
    for (const categoryId of room.settings.categoryIds) {
      const raw = (p.draft[categoryId] ?? '').trim();
      if (raw) {
        candidates.push({ categoryId, rawAnswer: raw });
      }
    }
  }

  try {
    const verdictMap = await validateRoundAnswersWithWeb(letter, candidates);

    // Count duplicate valid normalized answers per category
    const validCountsByCatWord = new Map<string, number>();
    for (const p of participatingPlayers) {
      for (const categoryId of room.settings.categoryIds) {
        const raw = (p.draft[categoryId] ?? '').trim();
        const norm = normalizeWord(raw);
        if (!norm) continue;
        const key = `${categoryId}::${norm}`;
        const verdict = verdictMap.get(key);
        if (verdict?.valid) {
          validCountsByCatWord.set(key, (validCountsByCatWord.get(key) ?? 0) + 1);
        }
      }
    }

    const evaluations: AnswerEvaluation[] = [];
    const roundScores: Record<string, number> = {};

    for (const p of participatingPlayers) {
      let playerRoundScore = 0;

      for (const categoryId of room.settings.categoryIds) {
        const raw = (p.draft[categoryId] ?? '').trim();
        const norm = normalizeWord(raw);
        const key = `${categoryId}::${norm}`;
        const verdict = verdictMap.get(key);

        if (!norm) {
          evaluations.push({
            playerId: p.id,
            playerName: p.name,
            categoryId,
            rawAnswer: '',
            normalizedAnswer: '',
            valid: false,
            reason: 'Em branco.',
            points: 0,
            isDuplicate: false,
            sources: [],
          });
          continue;
        }

        const isValid = verdict?.valid ?? false;
        const count = validCountsByCatWord.get(key) ?? 0;
        const isDuplicate = isValid && count > 1;
        const points: 0 | 5 | 10 = isValid ? (isDuplicate ? 5 : 10) : 0;

        if (isValid) {
          p.validCount += 1;
          if (!isDuplicate) p.uniqueCount += 1;
        } else {
          p.invalidCount += 1;
        }

        playerRoundScore += points;
        evaluations.push({
          playerId: p.id,
          playerName: p.name,
          categoryId,
          rawAnswer: raw,
          normalizedAnswer: norm,
          valid: isValid,
          reason: verdict?.reason ?? 'Resposta não validada.',
          points,
          isDuplicate,
          sources: verdict?.sources ?? [],
        });
      }

      p.score += playerRoundScore;
      roundScores[p.id] = playerRoundScore;
    }

    const result: RoundResult = {
      roundNumber: room.currentRound,
      letter,
      stoppedByPlayerId: room.stoppedByPlayerId,
      stoppedByName: room.stoppedByName,
      evaluations,
      roundScores,
      completedAt: Date.now(),
    };

    room.latestRoundResult = result;
    room.roundHistory.push(result);
    room.phase = 'RESULTS';
    room.verifyError = null;
  } catch (err) {
    room.phase = 'VERIFY_ERROR';
    room.verifyError =
      err instanceof Error
        ? err.message
        : 'Ocorreu um erro ao buscar as respostas na internet. Tente novamente.';
  } finally {
    room.verifyingInFlight = false;
    broadcastRoomState(room);
    broadcastPublicRoomsToLobbyBrowsers();
  }
}

function handleLeaveCurrentRoom(ws: WebSocket, removePlayerCompletely: boolean): void {
  const meta = socketMeta.get(ws);
  if (!meta?.roomCode || !meta.playerId) return;
  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  meta.playerId = null;
  if (!room) return;

  const player = Array.from(room.players.values()).find((p) =>
    p.socket === ws,
  );
  if (!player) return;

  if (removePlayerCompletely && room.phase === 'LOBBY') {
    room.players.delete(player.id);
    broadcastRoomNotice(room, `${player.name} saiu da sala.`, 'info');
  } else {
    player.connected = false;
    player.socket = null;
  }

  const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
  if (!anyConnected) {
    if (removePlayerCompletely && room.players.size === 0) {
      clearRoomTimer(room);
      rooms.delete(room.code);
    }
  } else {
    ensureValidHost(room);
    broadcastRoomState(room);
  }
  broadcastPublicRoomsToLobbyBrowsers();
}

function attachPlayerToRoom(
  ws: WebSocket,
  room: InternalRoom,
  player: InternalPlayer,
): void {
  // Detach from any previous room first
  const prevMeta = socketMeta.get(ws);
  if (prevMeta?.roomCode && prevMeta.roomCode !== room.code) {
    handleLeaveCurrentRoom(ws, true);
  }

  // If this player already had a different open socket (tab refresh/reconnect), detach it cleanly.
  if (player.socket && player.socket !== ws) {
    const oldMeta = socketMeta.get(player.socket);
    if (oldMeta) {
      oldMeta.roomCode = null;
      oldMeta.playerId = null;
    }
    try {
      player.socket.close();
    } catch {
      // Ignore
    }
  }

  player.socket = ws;
  player.connected = true;
  socketMeta.set(ws, { roomCode: room.code, playerId: player.id });
  room.lastActiveAt = Date.now();

  safeSend(ws, {
    type: 'room_joined',
    room: buildPublicRoomState(room),
    selfPlayerId: player.id,
    selfDraft: player.draft,
  });

  broadcastRoomState(room);
  broadcastPublicRoomsToLobbyBrowsers();
}

function findPlayerBySession(room: InternalRoom, sessionToken: string): InternalPlayer | null {
  for (const p of room.players.values()) {
    if (p.sessionToken === sessionToken) return p;
  }
  return null;
}

function handleClientMessage(ws: WebSocket, msg: ClientToServerMessage): void {
  switch (msg.type) {
    case 'ping': {
      safeSend(ws, { type: 'pong', serverTime: Date.now() });
      return;
    }

    case 'list_public_rooms': {
      safeSend(ws, { type: 'public_rooms', rooms: getPublicRoomsList() });
      return;
    }

    case 'create_room': {
      const playerName = sanitizeName(msg.playerName);
      if (playerName.length < 2) {
        safeSend(ws, { type: 'error', message: 'Digite um apelido com pelo menos 2 letras.' });
        return;
      }

      const code = generateRoomCode();
      const playerId = crypto.randomUUID();
      const sessionToken =
        typeof msg.sessionToken === 'string' && msg.sessionToken.length >= 8
          ? msg.sessionToken
          : crypto.randomUUID();

      const player: InternalPlayer = {
        id: playerId,
        sessionToken,
        name: playerName,
        avatarId: sanitizeAvatar(msg.avatarId),
        color: sanitizeColor(msg.color),
        socket: null,
        connected: true,
        score: 0,
        uniqueCount: 0,
        validCount: 0,
        invalidCount: 0,
        stopCalls: 0,
        draft: {},
        submitted: false,
        lastReactionAt: 0,
        joinedAt: Date.now(),
      };

      const defaultSettings: RoomSettings = {
        totalRounds: 3,
        roundDurationSec: 90,
        categoryIds: DEFAULT_CATEGORY_IDS,
        visibility: 'privada',
        roomName: `Sala de ${playerName}`,
      };

      const room: InternalRoom = {
        code,
        settings: sanitizeSettings(defaultSettings, msg.settings, playerName),
        phase: 'LOBBY',
        hostPlayerId: playerId,
        players: new Map([[playerId, player]]),
        currentRound: 0,
        currentLetter: null,
        usedLetters: [],
        phaseEndsAt: null,
        rouletteSequence: [],
        stoppedByPlayerId: null,
        stoppedByName: null,
        verifyError: null,
        latestRoundResult: null,
        roundHistory: [],
        timer: null,
        lastActiveAt: Date.now(),
        verifyingInFlight: false,
      };

      rooms.set(code, room);
      attachPlayerToRoom(ws, room, player);
      return;
    }

    case 'join_room': {
      const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
      const room = rooms.get(code);
      if (!room) {
        safeSend(ws, {
          type: 'error',
          message: `Sala "${code}" não encontrada. Confira o código ou crie uma nova.`,
        });
        return;
      }

      const sessionToken =
        typeof msg.sessionToken === 'string' && msg.sessionToken.length >= 8
          ? msg.sessionToken
          : crypto.randomUUID();

      // Seamless reconnection for existing player in this room
      const existing = findPlayerBySession(room, sessionToken);
      if (existing) {
        const maybeName = sanitizeName(msg.playerName);
        if (maybeName.length >= 2) existing.name = maybeName;
        existing.avatarId = sanitizeAvatar(msg.avatarId);
        existing.color = sanitizeColor(msg.color);
        attachPlayerToRoom(ws, room, existing);
        return;
      }

      const playerName = sanitizeName(msg.playerName);
      if (playerName.length < 2) {
        safeSend(ws, { type: 'error', message: 'Digite um apelido com pelo menos 2 letras.' });
        return;
      }

      const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
      if (connectedCount >= MAX_PLAYERS_PER_ROOM) {
        safeSend(ws, { type: 'error', message: 'Essa sala já está cheia.' });
        return;
      }

      const playerId = crypto.randomUUID();
      const player: InternalPlayer = {
        id: playerId,
        sessionToken,
        name: playerName,
        avatarId: sanitizeAvatar(msg.avatarId),
        color: sanitizeColor(msg.color),
        socket: null,
        connected: true,
        score: 0,
        uniqueCount: 0,
        validCount: 0,
        invalidCount: 0,
        stopCalls: 0,
        draft: {},
        submitted: false,
        lastReactionAt: 0,
        joinedAt: Date.now(),
      };

      room.players.set(playerId, player);
      attachPlayerToRoom(ws, room, player);
      broadcastRoomNotice(room, `${player.name} entrou no caderno!`, 'info');
      return;
    }

    case 'leave_room': {
      handleLeaveCurrentRoom(ws, true);
      safeSend(ws, { type: 'room_left' });
      safeSend(ws, { type: 'public_rooms', rooms: getPublicRoomsList() });
      return;
    }

    case 'update_settings': {
      const meta = socketMeta.get(ws);
      const room = meta?.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room || !meta?.playerId) return;
      if (room.hostPlayerId !== meta.playerId) return;
      if (room.phase !== 'LOBBY') return;
      const host = room.players.get(room.hostPlayerId);
      room.settings = sanitizeSettings(room.settings, msg.settings, host?.name ?? 'Anfitrião');
      broadcastRoomState(room);
      broadcastPublicRoomsToLobbyBrowsers();
      return;
    }

    case 'start_game': {
      const meta = socketMeta.get(ws);
      const room = meta?.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room || !meta?.playerId) return;
      if (room.hostPlayerId !== meta.playerId) return;
      if (room.phase !== 'LOBBY') return;
      room.currentRound = 0;
      room.usedLetters = [];
      room.roundHistory = [];
      room.latestRoundResult = null;
      for (const p of room.players.values()) {
        p.score = 0;
        p.uniqueCount = 0;
        p.validCount = 0;
        p.invalidCount = 0;
        p.stopCalls = 0;
        p.draft = {};
        p.submitted = false;
      }
      startRoundRoulette(room);
      return;
    }

    case 'update_draft': {
      const meta = socketMeta.get(ws);
      const room = meta?.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room || !meta?.playerId) return;
      if (room.phase !== 'PLAYING' && room.phase !== 'STOP_COUNTDOWN') return;
      const player = room.players.get(meta.playerId);
      if (!player) return;

      const prevFilled = countFilledCategories(player, room.settings.categoryIds);
      for (const catId of room.settings.categoryIds) {
        if (Object.prototype.hasOwnProperty.call(msg.answers, catId)) {
          player.draft[catId] = sanitizeAnswer(msg.answers[catId]);
        }
      }
      const nextFilled = countFilledCategories(player, room.settings.categoryIds);
      if (prevFilled !== nextFilled) {
        broadcastRoomState(room);
      }
      return;
    }

    case 'call_stop': {
      const meta = socketMeta.get(ws);
      const room = meta?.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room || !meta?.playerId) return;
      if (room.phase !== 'PLAYING') return;
      const player = room.players.get(meta.playerId);
      if (!player || !room.currentLetter) return;

      // Save latest answers from STOP request
      for (const catId of room.settings.categoryIds) {
        if (Object.prototype.hasOwnProperty.call(msg.answers, catId)) {
          player.draft[catId] = sanitizeAnswer(msg.answers[catId]);
        }
      }

      // Require every active category filled and starting with the round letter
      const invalidCat = room.settings.categoryIds.find((catId) => {
        const val = (player.draft[catId] ?? '').trim();
        return !val || !startsWithRoundLetter(val, room.currentLetter!);
      });

      if (invalidCat) {
        safeSend(ws, {
          type: 'notice',
          message: `Preencha todas as categorias com palavras iniciadas por "${room.currentLetter}" antes de apertar STOP!`,
          tone: 'warning',
        });
        return;
      }

      clearRoomTimer(room);
      player.stopCalls += 1;
      room.stoppedByPlayerId = player.id;
      room.stoppedByName = player.name;
      room.phase = 'STOP_COUNTDOWN';
      room.phaseEndsAt = Date.now() + STOP_COUNTDOWN_MS;
      broadcastRoomState(room);

      room.timer = setTimeout(() => {
        void finalizeAndVerifyRound(room);
      }, STOP_COUNTDOWN_MS);
      return;
    }

    case 'retry_verification': {
      const meta = socketMeta.get(ws);
      const room = meta?.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room || !meta?.playerId) return;
      if (room.phase !== 'VERIFY_ERROR') return;
      void finalizeAndVerifyRound(room);
      return;
    }

    case 'next_round': {
      const meta = socketMeta.get(ws);
      const room = meta?.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room || !meta?.playerId) return;
      if (room.hostPlayerId !== meta.playerId) return;
      if (room.phase !== 'RESULTS') return;

      if (room.currentRound >= room.settings.totalRounds) {
        room.phase = 'FINISHED';
        room.phaseEndsAt = null;
        broadcastRoomState(room);
        broadcastPublicRoomsToLobbyBrowsers();
      } else {
        startRoundRoulette(room);
      }
      return;
    }

    case 'restart_game': {
      const meta = socketMeta.get(ws);
      const room = meta?.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room || !meta?.playerId) return;
      if (room.hostPlayerId !== meta.playerId) return;
      if (room.phase !== 'FINISHED' && room.phase !== 'RESULTS') return;

      clearRoomTimer(room);
      room.phase = 'LOBBY';
      room.currentRound = 0;
      room.currentLetter = null;
      room.usedLetters = [];
      room.phaseEndsAt = null;
      room.stoppedByPlayerId = null;
      room.stoppedByName = null;
      room.verifyError = null;
      room.latestRoundResult = null;
      room.roundHistory = [];

      for (const p of room.players.values()) {
        p.score = 0;
        p.uniqueCount = 0;
        p.validCount = 0;
        p.invalidCount = 0;
        p.stopCalls = 0;
        p.draft = {};
        p.submitted = false;
      }

      broadcastRoomState(room);
      broadcastPublicRoomsToLobbyBrowsers();
      return;
    }

    case 'send_reaction': {
      const meta = socketMeta.get(ws);
      const room = meta?.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room || !meta?.playerId) return;
      const player = room.players.get(meta.playerId);
      if (!player) return;
      if (!ALLOWED_REACTIONS.includes(msg.reaction)) return;
      const now = Date.now();
      if (now - player.lastReactionAt < 350) return;
      player.lastReactionAt = now;

      const payload: ServerToClientMessage = {
        type: 'reaction',
        event: {
          id: crypto.randomUUID(),
          playerName: player.name,
          reaction: msg.reaction,
          timestamp: now,
        },
      };
      for (const p of room.players.values()) {
        safeSend(p.socket, payload);
      }
      return;
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getPublicRoomsList() });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      }),
    );
    app.use((req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        return next();
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    allSockets.add(ws);
    socketMeta.set(ws, { roomCode: null, playerId: null });
    safeSend(ws, { type: 'public_rooms', rooms: getPublicRoomsList() });

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as ClientToServerMessage;
        if (parsed && typeof parsed.type === 'string') {
          handleClientMessage(ws, parsed);
        }
      } catch {
        safeSend(ws, { type: 'error', message: 'Mensagem inválida recebida pelo servidor.' });
      }
    });

    ws.on('close', () => {
      handleLeaveCurrentRoom(ws, false);
      socketMeta.delete(ws);
      allSockets.delete(ws);
    });
  });

  // Periodic cleanup for abandoned idle rooms
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
      if (!anyConnected && now - room.lastActiveAt > ROOM_IDLE_TTL_MS) {
        clearRoomTimer(room);
        rooms.delete(code);
      }
    }
  }, 60 * 1000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Adedanha Mania rodando na porta ${PORT}`);
  });
}

void startServer();
