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

export function useAdedanhaSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionTokenRef = useRef<string>(getOrCreateSessionToken());
  const clockOffsetRef = useRef<number>(0);
  const currentRoomCodeRef = useRef<string | null>(null);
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
            try {
              sessionStorage.setItem(LAST_ROOM_KEY, msg.room.code);
              const nextUrl = new URL(window.location.href);
              nextUrl.searchParams.set('sala', msg.room.code);
              window.history.replaceState({}, '', nextUrl.toString());
            } catch {
              // Ignore history errors
            }
            setJoiningError(null);
            setSelfPlayerId(msg.selfPlayerId);
            setDraft(msg.selfDraft || {});
            setRoom(msg.room);
            break;
          }
          case 'room_state': {
            clockOffsetRef.current = msg.room.serverTime - Date.now();
            setRoom((prev) => {
              // Reset local draft cleanly when a new round roulette begins
              if (
                msg.room.phase === 'ROULETTE' &&
                prev?.currentRound !== msg.room.currentRound
              ) {
                setDraft({});
              }
              return msg.room;
            });
            break;
          }
          case 'room_left': {
            currentRoomCodeRef.current = null;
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
      setDraft((prev) => {
        const next = { ...prev, [categoryId]: value };
        send({ type: 'update_draft', answers: next });
        return next;
      });
    },
    [send],
  );

  const callStop = useCallback(() => {
    send({ type: 'call_stop', answers: draft });
  }, [send, draft]);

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
