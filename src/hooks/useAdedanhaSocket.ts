import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AvatarId,
  ClientToServerMessage,
  PublicRoomSummary,
  ReactionEvent,
  ReactionType,
  RoomSettings,
  RoomState,
  ServerToClientMessage,
} from '../../shared/gameTypes';

const SESSION_KEY = 'adedanha_mania_session_v1';
const LAST_ROOM_KEY = 'adedanha_mania_last_room_v1';
const PROFILE_KEY = 'adedanha_mania_profile_v1';

export interface SavedProfile {
  name: string;
  avatarId: AvatarId;
  color: string;
}

export interface ToastNotice {
  id: string;
  message: string;
  tone: 'info' | 'warning' | 'error';
}

function getOrCreateSessionToken(): string {
  try {
    const existing = localStorage.getItem(SESSION_KEY);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sess_${Math.random().toString(36).slice(2)}_${Date.now()}`;
    localStorage.setItem(SESSION_KEY, created);
    return created;
  } catch {
    return `sess_${Math.random().toString(36).slice(2)}_${Date.now()}`;
  }
}

export function loadSavedProfile(): SavedProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedProfile>;
      if (typeof parsed.name === 'string') {
        return {
          name: parsed.name.slice(0, 22),
          avatarId: (parsed.avatarId as AvatarId) || 'toucan',
          color: parsed.color || '#2563EB',
        };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { name: '', avatarId: 'toucan', color: '#2563EB' };
}

export function saveProfile(profile: SavedProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

const DRAFT_STORAGE_KEY = 'adedanha_mania_draft_v1';

interface StoredDraft {
  roundKey: string;
  answers: Record<string, string>;
}

function loadStoredDraft(roundKey: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    if (parsed.roundKey === roundKey && parsed.answers && typeof parsed.answers === 'object') {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed.answers)) {
        if (typeof v === 'string') clean[k] = v;
      }
      return clean;
    }
  } catch {
    // Ignore storage errors
  }
  return {};
}

function saveStoredDraft(roundKey: string, answers: Record<string, string>): void {
  try {
    const payload: StoredDraft = { roundKey, answers };
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

function clearStoredDraft(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function mergeDrafts(
  serverDraft: Record<string, string>,
  localDraft: Record<string, string>,
  preferLocal: boolean,
): Record<string, string> {
  const merged: Record<string, string> = { ...serverDraft };
  for (const [k, localVal] of Object.entries(localDraft)) {
    const serverVal = merged[k] ?? '';
    if (preferLocal) {
      merged[k] = localVal;
    } else if (localVal.length > 0 && serverVal.length === 0) {
      merged[k] = localVal;
    } else if (!(k in merged)) {
      merged[k] = localVal;
    }
  }
  return merged;
}

export function useAdedanhaSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionTokenRef = useRef<string>(getOrCreateSessionToken());
  const clockOffsetRef = useRef<number>(0);
  const currentRoomCodeRef = useRef<string | null>(null);
  const currentRoundKeyRef = useRef<string | null>(null);
  const lastRouletteKeyRef = useRef<string | null>(null);
  const draftRef = useRef<Record<string, string>>({});
  const profileRef = useRef<SavedProfile>(loadSavedProfile());

  const [connected, setConnected] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [selfPlayerId, setSelfPlayerId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [notice, setNotice] = useState<ToastNotice | null>(null);
  const [joiningError, setJoiningError] = useState<string | null>(null);

  const pushNotice = useCallback((message: string, tone: 'info' | 'warning' | 'error' = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setNotice({ id, message, tone });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  const send = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  const connect = useCallback(() => {
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      ws.send(JSON.stringify({ type: 'ping' }));

      // Rejoin room seamlessly after reconnect if we were already in one
      const roomCode =
        currentRoomCodeRef.current || (() => {
          try {
            return sessionStorage.getItem(LAST_ROOM_KEY);
          } catch {
            return null;
          }
        })();

      if (roomCode && profileRef.current.name.trim().length >= 2) {
        ws.send(
          JSON.stringify({
            type: 'join_room',
            code: roomCode,
            playerName: profileRef.current.name,
            avatarId: profileRef.current.avatarId,
            color: profileRef.current.color,
            sessionToken: sessionTokenRef.current,
          } satisfies ClientToServerMessage),
        );
      } else {
        ws.send(JSON.stringify({ type: 'list_public_rooms' }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as ServerToClientMessage;
        switch (msg.type) {
          case 'pong': {
            clockOffsetRef.current = msg.serverTime - Date.now();
            break;
          }
          case 'public_rooms': {
            setPublicRooms(msg.rooms);
            break;
          }
          case 'room_joined': {
            clockOffsetRef.current = msg.room.serverTime - Date.now();
            currentRoomCodeRef.current = msg.room.code;
            const roundKey = `${msg.room.code}::${msg.room.currentRound}`;
            const isSameRound = currentRoundKeyRef.current === roundKey;
            currentRoundKeyRef.current = roundKey;
            if (msg.room.phase === 'ROULETTE') {
              lastRouletteKeyRef.current = roundKey;
            }
            try {
              sessionStorage.setItem(LAST_ROOM_KEY, msg.room.code);
              const nextUrl = new URL(window.location.href);
              nextUrl.searchParams.set('sala', msg.room.code);
              window.history.replaceState({}, '', nextUrl.toString());
            } catch {
              // Ignore history errors
            }

            // Preserve any words already typed on this device (even across drops or refreshes)
            const stored = loadStoredDraft(roundKey);
            const localBase = isSameRound ? { ...stored, ...draftRef.current } : stored;
            const serverDraft = msg.selfDraft || {};
            const isActiveRound =
              msg.room.phase === 'PLAYING' || msg.room.phase === 'STOP_COUNTDOWN';
            const nextDraft = isActiveRound
              ? mergeDrafts(serverDraft, localBase, isSameRound)
              : { ...serverDraft };

            draftRef.current = nextDraft;
            if (isActiveRound) {
              saveStoredDraft(roundKey, nextDraft);
              // Push any locally recovered answers back to the server immediately
              const hasLocalAhead = Object.entries(nextDraft).some(
                ([k, v]) => v !== (serverDraft[k] ?? ''),
              );
              if (hasLocalAhead && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'update_draft', answers: nextDraft }));
              }
            } else if (msg.room.phase === 'LOBBY' || msg.room.phase === 'FINISHED') {
              clearStoredDraft();
            }

            setJoiningError(null);
            setSelfPlayerId(msg.selfPlayerId);
            setDraft(nextDraft);
            setRoom(msg.room);
            break;
          }
          case 'room_state': {
            clockOffsetRef.current = msg.room.serverTime - Date.now();
            const nextRoundKey = `${msg.room.code}::${msg.room.currentRound}`;

            // Clear draft strictly when entering a brand-new round roulette (never during typing)
            if (
              msg.room.phase === 'ROULETTE' &&
              lastRouletteKeyRef.current !== nextRoundKey
            ) {
              lastRouletteKeyRef.current = nextRoundKey;
              currentRoundKeyRef.current = nextRoundKey;
              draftRef.current = {};
              clearStoredDraft();
              setDraft({});
            } else {
              currentRoundKeyRef.current = nextRoundKey;
              if (msg.room.phase === 'FINISHED' || msg.room.phase === 'LOBBY') {
                clearStoredDraft();
              }
            }

            setRoom(msg.room);
            break;
          }
          case 'room_left': {
            currentRoomCodeRef.current = null;
            currentRoundKeyRef.current = null;
            lastRouletteKeyRef.current = null;
            draftRef.current = {};
            clearStoredDraft();
            try {
              sessionStorage.removeItem(LAST_ROOM_KEY);
              const nextUrl = new URL(window.location.href);
              nextUrl.searchParams.delete('sala');
              window.history.replaceState({}, '', nextUrl.toString());
            } catch {
              // Ignore history errors
            }
            setRoom(null);
            setSelfPlayerId(null);
            setDraft({});
            break;
          }
          case 'reaction': {
            setReactions((prev) => [...prev.slice(-12), msg.event]);
            window.setTimeout(() => {
              setReactions((prev) => prev.filter((r) => r.id !== msg.event.id));
            }, 2200);
            break;
          }
          case 'notice': {
            pushNotice(msg.message, msg.tone);
            break;
          }
          case 'error': {
            setJoiningError(msg.message);
            pushNotice(msg.message, 'error');
            break;
          }
        }
      } catch {
        // Ignore malformed message
      }
    };

    ws.onclose = () => {
      setConnected(false);
      wsRef.current = null;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(() => {
        connect();
      }, 1400);
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }, [pushNotice]);

  useEffect(() => {
    connect();
    const keepAlive = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25000);
    return () => {
      window.clearInterval(keepAlive);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  const createRoom = useCallback(
    (profile: SavedProfile, settings?: Partial<RoomSettings>) => {
      profileRef.current = profile;
      saveProfile(profile);
      setJoiningError(null);
      send({
        type: 'create_room',
        playerName: profile.name,
        avatarId: profile.avatarId,
        color: profile.color,
        sessionToken: sessionTokenRef.current,
        settings,
      });
    },
    [send],
  );

  const joinRoom = useCallback(
    (code: string, profile: SavedProfile) => {
      profileRef.current = profile;
      saveProfile(profile);
      setJoiningError(null);
      send({
        type: 'join_room',
        code: code.trim().toUpperCase(),
        playerName: profile.name,
        avatarId: profile.avatarId,
        color: profile.color,
        sessionToken: sessionTokenRef.current,
      });
    },
    [send],
  );

  const leaveRoom = useCallback(() => {
    send({ type: 'leave_room' });
  }, [send]);

  const updateSettings = useCallback(
    (settings: Partial<RoomSettings>) => {
      send({ type: 'update_settings', settings });
    },
    [send],
  );

  const startGame = useCallback(() => {
    send({ type: 'start_game' });
  }, [send]);

  const updateDraftField = useCallback(
    (categoryId: string, value: string) => {
      const next = { ...draftRef.current, [categoryId]: value };
      draftRef.current = next;
      if (currentRoundKeyRef.current) {
        saveStoredDraft(currentRoundKeyRef.current, next);
      }
      setDraft(next);
      send({ type: 'update_draft', answers: next });
    },
    [send],
  );

  const callStop = useCallback(() => {
    send({ type: 'call_stop', answers: draftRef.current });
  }, [send]);

  const retryVerification = useCallback(() => {
    send({ type: 'retry_verification' });
  }, [send]);

  const nextRound = useCallback(() => {
    send({ type: 'next_round' });
  }, [send]);

  const restartGame = useCallback(() => {
    send({ type: 'restart_game' });
  }, [send]);

  const sendReaction = useCallback(
    (reaction: ReactionType) => {
      send({ type: 'send_reaction', reaction });
    },
    [send],
  );

  const refreshPublicRooms = useCallback(() => {
    send({ type: 'list_public_rooms' });
  }, [send]);

  const getServerNow = useCallback(() => Date.now() + clockOffsetRef.current, []);

  return {
    connected,
    publicRooms,
    room,
    selfPlayerId,
    draft,
    reactions,
    notice,
    joiningError,
    setJoiningError,
    createRoom,
    joinRoom,
    leaveRoom,
    updateSettings,
    startGame,
    updateDraftField,
    callStop,
    retryVerification,
    nextRound,
    restartGame,
    sendReaction,
    refreshPublicRooms,
    getServerNow,
  };
}
