import { useState } from 'react';
import { Check, Copy, Crown, Globe, Link2, Lock, Play, Users } from 'lucide-react';
import {
  CLASSIC_CATEGORIES,
  ROUND_OPTIONS,
  type RoomSettings,
  type RoomState,
} from '../../shared/gameTypes';
import { PlayerAvatar } from './PlayerAvatar';

interface LobbyViewProps {
  room: RoomState;
  selfPlayerId: string;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onStartGame: () => void;
}

export function LobbyView({
  room,
  selfPlayerId,
  onUpdateSettings,
  onStartGame,
}: LobbyViewProps) {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const isHost = room.hostPlayerId === selfPlayerId;

  async function copyText(text: string, kind: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Fallback: prompt not used per environment guidelines
    }
  }

  const isPrivatePreview =
    typeof window !== 'undefined' &&
    (window.location.hostname.startsWith('ais-dev-') ||
      window.location.hostname.includes('aistudio.google.com'));

  function handleCopyLink() {
    const url = new URL('/', window.location.origin);
    url.searchParams.set('sala', room.code);
    void copyText(url.toString(), 'link');
  }

  function toggleCategory(catId: string) {
    if (!isHost) return;
    const exists = room.settings.categoryIds.includes(catId);
    if (exists) {
      if (room.settings.categoryIds.length <= 3) return; // keep at least 3 categories
      onUpdateSettings({
        categoryIds: room.settings.categoryIds.filter((id) => id !== catId),
      });
    } else {
      onUpdateSettings({
        categoryIds: [...room.settings.categoryIds, catId],
      });
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6 animate-sheet-enter">
      {/* Top Room Invite Strip */}
      <section className="flex flex-col justify-between gap-5 rounded-3xl border border-hairline bg-sheet p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-medium text-graphite">
            {room.settings.visibility === 'publica' ? 'Sala aberta' : 'Sala privada'} ·{' '}
            {room.settings.roomName}
          </p>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="font-mono text-4xl font-bold tracking-[0.14em] text-ink tabular-nums sm:text-5xl">
              {room.code}
            </span>
          </div>
          <p className="mt-1 text-sm text-graphite">
            Envie o código ou o link para todos entrarem antes de começar.
          </p>
          {isPrivatePreview && (
            <p className="mt-1.5 text-xs font-medium text-amber-800">
              Você está no endereço de teste privado — publique o app antes de mandar o link para
              seus amigos (senão aparecerá erro 403).
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void copyText(room.code, 'code')}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-hairline bg-paper px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            {copiedType === 'code' ? (
              <Check className="h-4 w-4 text-stamp-green" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            {copiedType === 'code' ? 'Código copiado' : 'Copiar código'}
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-cobalt px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cobalt-dark whitespace-nowrap shrink-0"
          >
            {copiedType === 'link' ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
            {copiedType === 'link' ? 'Link copiado' : 'Copiar link'}
          </button>
        </div>
      </section>

      <div className="mt-7 grid grid-cols-1 gap-7 lg:grid-cols-12">
        {/* Players List */}
        <section className="rounded-3xl border border-hairline bg-sheet p-6 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-ink">
              <Users className="h-5 w-5 text-cobalt" />
              Jogadores na mesa
            </h2>
            <span className="font-mono text-sm font-bold text-graphite tabular-nums">
              {room.players.filter((p) => p.connected).length}/16
            </span>
          </div>

          <ul className="mt-4 space-y-2.5">
            {room.players.map((p) => (
              <li
                key={p.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                  p.id === selfPlayerId
                    ? 'border-cobalt/35 bg-blue-50/45'
                    : 'border-hairline bg-paper/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <PlayerAvatar avatarId={p.avatarId} name={p.name} color={p.color} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-display text-base font-bold text-ink">
                        {p.name}
                      </span>
                      {p.isHost && (
                        <Crown
                          className="h-4 w-4 shrink-0 text-marker-amber"
                          aria-label="Anfitrião"
                        />
                      )}
                    </div>
                    <p className="text-xs text-graphite">
                      {p.isHost ? 'Anfitrião' : 'Convidado'}
                      {p.id === selfPlayerId ? ' · Você' : ''}
                      {!p.connected ? ' · Reconectando...' : ''}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {room.players.filter((p) => p.connected).length === 1 && (
            <p className="mt-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
              Você pode iniciar agora para testar sozinho ou aguardar amigos entrarem pelo código{' '}
              <span className="font-mono font-bold">{room.code}</span>.
            </p>
          )}
        </section>

        {/* Room Settings + Classic Categories */}
        <section className="flex flex-col justify-between rounded-3xl border border-hairline bg-sheet p-6 shadow-sm lg:col-span-7">
          <div className="space-y-6">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <h2 className="font-display text-xl font-bold text-ink">Regras da partida</h2>
              {!isHost && (
                <span className="text-xs text-graphite">Somente o anfitrião altera</span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              {/* Rounds */}
              <div>
                <p className="text-xs font-medium text-graphite">
                  Rodadas <span className="font-normal">(26 = A–Z)</span>
                </p>
                <div className="mt-2 grid grid-cols-4 gap-1 rounded-xl border border-hairline bg-paper p-1">
                  {ROUND_OPTIONS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ totalRounds: val })}
                      title={val === 26 ? 'Alfabeto inteiro (A–Z)' : `${val} rodadas`}
                      className={`min-h-[38px] rounded-lg font-mono text-sm font-bold tabular-nums transition-colors ${
                        room.settings.totalRounds === val
                          ? 'bg-white text-cobalt shadow-xs'
                          : 'text-graphite hover:text-ink disabled:hover:text-graphite'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              {/* Duration */}
              <div>
                <p className="text-xs font-medium text-graphite">Tempo por rodada</p>
                <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-paper p-1">
                  {([60, 90, 120] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ roundDurationSec: sec })}
                      className={`min-h-[38px] rounded-lg font-mono text-xs font-bold tabular-nums transition-colors ${
                        room.settings.roundDurationSec === sec
                          ? 'bg-white text-cobalt shadow-xs'
                          : 'text-graphite hover:text-ink disabled:hover:text-graphite'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Visibility */}
              <div>
                <p className="text-xs font-medium text-graphite">Visibilidade</p>
                <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-paper p-1">
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ visibility: 'publica' })}
                    className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      room.settings.visibility === 'publica'
                        ? 'bg-white text-cobalt shadow-xs'
                        : 'text-graphite hover:text-ink disabled:hover:text-graphite'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Aberta
                  </button>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ visibility: 'privada' })}
                    className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      room.settings.visibility === 'privada'
                        ? 'bg-white text-cobalt shadow-xs'
                        : 'text-graphite hover:text-ink disabled:hover:text-graphite'
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Privada
                  </button>
                </div>
              </div>
            </div>

            {/* Classic Adedanha Categories */}
            <div>
              <div className="flex items-baseline justify-between">
                <p className="text-xs font-medium text-graphite">
                  Categorias clássicas da Adedanha
                </p>
                <span className="font-mono text-xs text-graphite tabular-nums">
                  {room.settings.categoryIds.length}/{CLASSIC_CATEGORIES.length} ativas
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CLASSIC_CATEGORIES.map((cat) => {
                  const active = room.settings.categoryIds.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => toggleCategory(cat.id)}
                      className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 py-2 text-left text-sm font-semibold transition-colors ${
                        active
                          ? 'border-ink/20 bg-paper text-ink'
                          : 'border-hairline bg-white text-slate-400 hover:text-graphite'
                      } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      <span className="truncate">{cat.label}</span>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-xs ${
                          active
                            ? 'border-transparent text-white'
                            : 'border-hairline bg-paper text-transparent'
                        }`}
                        style={{ backgroundColor: active ? cat.accentColor : undefined }}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-graphite">
                Mínimo de 3 categorias · Pontuação: 10 pts única válida, 5 pts repetida válida, 0 pt
                inválida ou em branco.
              </p>
            </div>
          </div>

          <div className="mt-7 border-t border-hairline pt-5">
            {isHost ? (
              <button
                type="button"
                onClick={onStartGame}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-cobalt px-6 py-3.5 font-display text-lg font-bold text-white shadow-sm transition-transform hover:bg-cobalt-dark active:scale-[0.99]"
              >
                <Play className="h-5 w-5 fill-current" />
                Iniciar partida
              </button>
            ) : (
              <div className="rounded-2xl bg-paper px-4 py-3.5 text-center text-sm font-medium text-graphite">
                Aguardando o anfitrião iniciar a primeira rodada...
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
