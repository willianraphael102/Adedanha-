import { useState, type FormEvent } from 'react';
import { ArrowRight, Globe, Lock, Plus, RefreshCw, Search, Users } from 'lucide-react';
import {
  AVATAR_COLORS,
  type AvatarId,
  type PublicRoomSummary,
  type RoomVisibility,
} from '../../shared/gameTypes';
import { AVATAR_OPTIONS, HERO_BANNER_URL } from '../lib/assets';
import type { SavedProfile } from '../hooks/useAdedanhaSocket';
import { PlayerAvatar } from './PlayerAvatar';

interface HomeViewProps {
  initialProfile: SavedProfile;
  initialRoomCode: string;
  publicRooms: PublicRoomSummary[];
  connected: boolean;
  joiningError: string | null;
  onCreateRoom: (profile: SavedProfile, visibility: RoomVisibility, roomName: string) => void;
  onJoinRoom: (code: string, profile: SavedProfile) => void;
  onRefreshRooms: () => void;
}

export function HomeView({
  initialProfile,
  initialRoomCode,
  publicRooms,
  connected,
  joiningError,
  onCreateRoom,
  onJoinRoom,
  onRefreshRooms,
}: HomeViewProps) {
  const [name, setName] = useState(initialProfile.name);
  const [avatarId, setAvatarId] = useState<AvatarId>(initialProfile.avatarId);
  const [color, setColor] = useState(initialProfile.color || AVATAR_COLORS[0]);
  const [mode, setMode] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [visibility, setVisibility] = useState<RoomVisibility>('publica');
  const [roomName, setRoomName] = useState('');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [localError, setLocalError] = useState<string | null>(null);
  const [heroError, setHeroError] = useState(false);

  const currentProfile: SavedProfile = {
    name: name.trim(),
    avatarId,
    color,
  };

  function validateName(): boolean {
    if (name.trim().length < 2) {
      setLocalError('Escolha um apelido com pelo menos 2 letras para jogar.');
      return false;
    }
    setLocalError(null);
    return true;
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validateName()) return;
    if (mode === 'create') {
      onCreateRoom(currentProfile, visibility, roomName.trim());
    } else {
      const cleaned = joinCode.trim().toUpperCase();
      if (cleaned.length < 4) {
        setLocalError('Digite o código da sala (5 caracteres).');
        return;
      }
      onJoinRoom(cleaned, currentProfile);
    }
  }

  function handleJoinPublic(code: string) {
    if (!validateName()) return;
    onJoinRoom(code, currentProfile);
  }

  const shownError = localError || joiningError;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6 lg:pt-10 animate-sheet-enter">
      {/* Split Hero: Editorial Stationery Visual + Instant Join Form */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Notebook Cover Showcase */}
        <div className="flex flex-col justify-between overflow-hidden rounded-3xl border border-hairline bg-sheet shadow-sm lg:col-span-7">
          <div className="relative h-56 w-full overflow-hidden bg-slate-100 sm:h-72">
            {!heroError ? (
              <img
                src={HERO_BANNER_URL}
                alt="Caderno colorido aberto com marcadores e peças de letras sobre a mesa"
                referrerPolicy="no-referrer"
                onError={() => setHeroError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-100 via-amber-50 to-rose-100">
                <span className="font-display text-5xl font-bold tracking-tight text-cobalt">
                  A · B · C
                </span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
              <p className="text-xs font-medium tracking-wide text-amber-300">
                Multiplayer em tempo real · Categorias clássicas
              </p>
              <h1 className="mt-1.5 max-w-xl text-balance font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
                Adedanha clássica com checagem real na internet
              </h1>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-hairline sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-5">
              <div className="font-mono text-lg font-bold tabular-nums text-cobalt">01</div>
              <h2 className="mt-1 font-display text-base font-bold text-ink">Entre pelo link</h2>
              <p className="mt-1 text-sm leading-relaxed text-graphite">
                Sem cadastro. Compartilhe o código e todo mundo entra direto pelo celular ou PC.
              </p>
            </div>
            <div className="p-5">
              <div className="font-mono text-lg font-bold tabular-nums text-coral">02</div>
              <h2 className="mt-1 font-display text-base font-bold text-ink">Grite STOP!</h2>
              <p className="mt-1 text-sm leading-relaxed text-graphite">
                Roleta sincronizada e contagem regressiva de 5 segundos quando alguém completa tudo.
              </p>
            </div>
            <div className="p-5">
              <div className="font-mono text-lg font-bold tabular-nums text-stamp-green">03</div>
              <h2 className="mt-1 font-display text-base font-bold text-ink">Prova na web</h2>
              <p className="mt-1 text-sm leading-relaxed text-graphite">
                Ao fim da rodada, buscamos na internet se cada resposta existe e mostramos a fonte.
              </p>
            </div>
          </div>
        </div>

        {/* Right: Quick Profile + Create / Join Card */}
        <div className="flex flex-col justify-between rounded-3xl border border-hairline bg-sheet p-6 shadow-sm sm:p-7 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-ink">Seu caderno</h2>
              <span className="text-xs font-medium text-graphite">
                {connected ? 'Servidor conectado' : 'Conectando...'}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              {/* Nickname + Preview */}
              <div className="flex items-center gap-3.5">
                <PlayerAvatar avatarId={avatarId} name={name || 'J'} color={color} size="lg" />
                <div className="min-w-0 flex-1">
                  <label htmlFor="player-name" className="block text-sm font-medium text-ink">
                    Seu apelido
                  </label>
                  <input
                    id="player-name"
                    type="text"
                    maxLength={22}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    placeholder="Como quer aparecer?"
                    className="mt-1 w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 text-base font-medium text-ink placeholder:text-slate-400 focus:border-cobalt focus:bg-white focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                  />
                </div>
              </div>

              {/* Sticker Avatar Picker */}
              <div>
                <p className="text-xs font-medium text-graphite">Escolha seu adesivo</p>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {AVATAR_OPTIONS.map((opt) => {
                    const selected = avatarId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAvatarId(opt.id);
                          setColor(opt.accent);
                        }}
                        title={opt.label}
                        className={`flex flex-col items-center rounded-2xl border p-1 transition-transform active:scale-95 ${
                          selected
                            ? 'border-cobalt bg-blue-50/70 ring-2 ring-cobalt/25'
                            : 'border-hairline bg-paper hover:border-slate-300'
                        }`}
                      >
                        <PlayerAvatar avatarId={opt.id} name={opt.label} color={opt.accent} size="sm" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Segmented Create / Join Toggle */}
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-paper p-1 border border-hairline">
                <button
                  type="button"
                  onClick={() => {
                    setMode('create');
                    setLocalError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'create'
                      ? 'bg-white text-ink shadow-xs'
                      : 'text-graphite hover:text-ink'
                  }`}
                >
                  <Plus className="h-4 w-4" />
                  Criar sala
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('join');
                    setLocalError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'join'
                      ? 'bg-white text-ink shadow-xs'
                      : 'text-graphite hover:text-ink'
                  }`}
                >
                  <Search className="h-4 w-4" />
                  Entrar por código
                </button>
              </div>

              {mode === 'create' ? (
                <div className="space-y-3.5">
                  <div>
                    <label htmlFor="room-name" className="block text-sm font-medium text-ink">
                      Nome da sala <span className="text-graphite font-normal">(opcional)</span>
                    </label>
                    <input
                      id="room-name"
                      type="text"
                      maxLength={32}
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Ex.: Mesa da Turma"
                      className="mt-1 w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-cobalt focus:bg-white focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setVisibility('publica')}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                        visibility === 'publica'
                          ? 'border-cobalt bg-blue-50 text-cobalt'
                          : 'border-hairline bg-paper text-graphite hover:text-ink'
                      }`}
                    >
                      <Globe className="h-4 w-4" />
                      Aberta
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibility('privada')}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                        visibility === 'privada'
                          ? 'border-cobalt bg-blue-50 text-cobalt'
                          : 'border-hairline bg-paper text-graphite hover:text-ink'
                      }`}
                    >
                      <Lock className="h-4 w-4" />
                      Privada
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <label htmlFor="join-code" className="block text-sm font-medium text-ink">
                    Código da sala
                  </label>
                  <input
                    id="join-code"
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                      if (localError) setLocalError(null);
                    }}
                    placeholder="EX.: K7M9P"
                    className="mt-1 w-full rounded-xl border border-hairline bg-paper px-4 py-3 text-center font-mono text-xl font-bold uppercase tracking-[0.22em] text-ink placeholder:tracking-normal placeholder:text-slate-400 focus:border-cobalt focus:bg-white focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                  />
                </div>
              )}

              {shownError && (
                <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-coral">
                  {shownError}
                </p>
              )}

              <button
                type="submit"
                disabled={!connected}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-cobalt px-5 py-3 text-base font-bold text-white shadow-sm transition-colors hover:bg-cobalt-dark disabled:cursor-not-allowed disabled:opacity-60"
              >
                {mode === 'create' ? 'Criar sala agora' : 'Entrar na sala'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Public Open Rooms Directory */}
      <section className="mt-10">
        <div className="flex items-center justify-between gap-4 border-b border-hairline pb-3">
          <div>
            <h2 className="font-display text-xl font-bold text-ink">Salas abertas agora</h2>
            <p className="text-sm text-graphite">
              Entre em uma mesa pública ou crie a sua para aparecer aqui.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshRooms}
            className="flex items-center gap-1.5 rounded-xl border border-hairline bg-sheet px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-paper whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-4 w-4" />
            Atualizar
          </button>
        </div>

        {publicRooms.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-hairline bg-sheet/80 p-8 text-center">
            <Users className="mx-auto h-7 w-7 text-slate-400" />
            <p className="mt-2 font-display text-base font-semibold text-ink">
              Nenhuma sala aberta no momento
            </p>
            <p className="mt-1 text-sm text-graphite">
              Crie uma sala aberta acima e chame a galera pelo link de convite.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {publicRooms.map((r) => (
              <div
                key={r.code}
                className="flex flex-col justify-between rounded-2xl border border-hairline bg-sheet p-5 shadow-xs transition-transform hover:-translate-y-0.5"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="truncate font-display text-lg font-bold text-ink">
                      {r.roomName}
                    </h3>
                    <span className="font-mono text-xs font-bold text-cobalt tabular-nums">
                      {r.code}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-graphite">
                    {r.hostName} ·{' '}
                    <span className="tabular-nums">
                      {r.playerCount}/{r.maxPlayers}
                    </span>{' '}
                    jogadores ·{' '}
                    {r.phase === 'LOBBY'
                      ? 'Aguardando'
                      : `Rodada ${r.currentRound}/${r.totalRounds}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleJoinPublic(r.code)}
                  className="mt-4 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-paper px-4 py-2 text-sm font-semibold text-cobalt transition-colors hover:bg-blue-50"
                >
                  Entrar nesta sala
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
