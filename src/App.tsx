/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Volume2, VolumeX } from 'lucide-react';
import type { ReactionType, RoomVisibility } from '../shared/gameTypes';
import {
  loadSavedProfile,
  useAdedanhaSocket,
  type SavedProfile,
} from './hooks/useAdedanhaSocket';
import { HomeView } from './components/HomeView';
import { LobbyView } from './components/LobbyView';
import { RouletteView } from './components/RouletteView';
import { RoundSheetView } from './components/RoundSheetView';
import { ResultsView } from './components/ResultsView';
import { PodiumView } from './components/PodiumView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineBanner } from './components/OfflineBanner';
import { playReactionPop, playResultsReady, playVictoryFanfare } from './lib/sound';

const SOUND_KEY = 'adedanha_mania_sound_v1';

const REACTION_EMOJI: Record<ReactionType, string> = {
  clap: '👏',
  laugh: '😂',
  wow: '😮',
  fire: '🔥',
};

export default function App() {
  const socket = useAdedanhaSocket();
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  const initialProfile = useMemo(() => loadSavedProfile(), []);
  const initialRoomCode = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('sala') || '').trim().toUpperCase();
    } catch {
      return '';
    }
  }, []);

  const prevPhaseRef = useRef<string | null>(null);
  const lastReactionIdRef = useRef<string | null>(null);

  useEffect(() => {
    const phase = socket.room?.phase ?? null;
    if (phase && phase !== prevPhaseRef.current) {
      if (phase === 'RESULTS') playResultsReady(soundEnabled);
      if (phase === 'FINISHED') playVictoryFanfare(soundEnabled);
    }
    prevPhaseRef.current = phase;
  }, [socket.room?.phase, soundEnabled]);

  useEffect(() => {
    const last = socket.reactions[socket.reactions.length - 1];
    if (last && last.id !== lastReactionIdRef.current) {
      lastReactionIdRef.current = last.id;
      playReactionPop(soundEnabled);
    }
  }, [socket.reactions, soundEnabled]);

  function toggleSound() {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SOUND_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }

  function handleCreateRoom(
    profile: SavedProfile,
    visibility: RoomVisibility,
    roomName: string,
  ) {
    socket.createRoom(profile, { visibility, roomName: roomName || undefined });
  }

  const room = socket.room;
  const selfPlayerId = socket.selfPlayerId ?? '';

  return (
    <div className="min-h-screen flex flex-col">
      {/* Clean single-row Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-sheet/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-3.5 sm:gap-8 sm:px-6">
          <a
            href="/"
            onClick={(e) => {
              if (room) {
                e.preventDefault();
                socket.leaveRoom();
              }
            }}
            className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 sm:text-xl"
          >
            Adedanha Mania
          </a>

          <div className="hidden md:flex items-center gap-6 text-sm font-medium text-graphite">
            {room ? (
              <span className="font-mono text-xs font-bold text-ink tabular-nums whitespace-nowrap shrink-0">
                Sala {room.code}
              </span>
            ) : (
              <>
                <span className="whitespace-nowrap shrink-0">Categorias clássicas</span>
                <span className="whitespace-nowrap shrink-0">Checagem online</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 sm:gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Desligar sons' : 'Ligar sons'}
              title={soundEnabled ? 'Desligar sons' : 'Ligar sons'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-paper text-ink transition-colors hover:bg-slate-100 shrink-0"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            {room && (
              <button
                type="button"
                onClick={socket.leaveRoom}
                aria-label="Sair da sala"
                title="Sair da sala"
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-hairline bg-paper px-3 text-sm font-semibold text-ink transition-colors hover:bg-rose-50 hover:text-coral whitespace-nowrap shrink-0 sm:px-3.5"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Phase Switcher */}
      <div className="flex-1">
        {!room ? (
          <HomeView
            initialProfile={initialProfile}
            initialRoomCode={initialRoomCode}
            publicRooms={socket.publicRooms}
            connected={socket.connected}
            joiningError={socket.joiningError}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={socket.joinRoom}
            onRefreshRooms={socket.refreshPublicRooms}
          />
        ) : room.phase === 'LOBBY' ? (
          <LobbyView
            room={room}
            selfPlayerId={selfPlayerId}
            onUpdateSettings={socket.updateSettings}
            onStartGame={socket.startGame}
          />
        ) : room.phase === 'ROULETTE' ? (
          <RouletteView room={room} soundEnabled={soundEnabled} />
        ) : room.phase === 'PLAYING' || room.phase === 'STOP_COUNTDOWN' ? (
          <RoundSheetView
            room={room}
            selfPlayerId={selfPlayerId}
            draft={socket.draft}
            soundEnabled={soundEnabled}
            getServerNow={socket.getServerNow}
            onUpdateField={socket.updateDraftField}
            onCallStop={socket.callStop}
          />
        ) : room.phase === 'VERIFYING' ||
          room.phase === 'VERIFY_ERROR' ||
          room.phase === 'RESULTS' ? (
          <ResultsView
            room={room}
            selfPlayerId={selfPlayerId}
            onRetryVerification={socket.retryVerification}
            onNextRound={socket.nextRound}
            onSendReaction={socket.sendReaction}
          />
        ) : (
          <PodiumView
            room={room}
            selfPlayerId={selfPlayerId}
            onRestart={socket.restartGame}
            onLeave={socket.leaveRoom}
            onSendReaction={socket.sendReaction}
          />
        )}
      </div>

      {/* Floating Live Reactions */}
      {socket.reactions.length > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed bottom-20 right-5 z-40 flex flex-col items-end gap-2 sm:right-8"
        >
          {socket.reactions.map((ev) => (
            <div
              key={ev.id}
              className="flex items-center gap-1.5 rounded-2xl border border-hairline bg-sheet/95 px-3 py-1.5 shadow-md animate-float-up"
            >
              <span className="text-xl">{REACTION_EMOJI[ev.reaction]}</span>
              <span className="text-xs font-bold text-ink">{ev.playerName}</span>
            </div>
          ))}
        </div>
      )}

      {/* Subtle Toast Notice */}
      {socket.notice && (
        <div
          role="status"
          className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-2xl border px-4 py-2.5 text-sm font-semibold shadow-lg whitespace-nowrap ${
            socket.notice.tone === 'error'
              ? 'border-coral/40 bg-coral text-white'
              : socket.notice.tone === 'warning'
                ? 'border-marker-amber/40 bg-amber-50 text-amber-950'
                : 'border-hairline bg-ink text-white'
          }`}
        >
          {socket.notice.message}
        </div>
      )}

      <OfflineBanner />
    </div>
  );
}
