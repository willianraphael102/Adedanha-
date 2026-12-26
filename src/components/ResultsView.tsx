import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  CLASSIC_CATEGORIES,
  type ReactionType,
  type RoomState,
} from '../../shared/gameTypes';
import { PlayerAvatar } from './PlayerAvatar';

interface ResultsViewProps {
  room: RoomState;
  selfPlayerId: string;
  onRetryVerification: () => void;
  onNextRound: () => void;
  onSendReaction: (reaction: ReactionType) => void;
}

const REACTION_BUTTONS: Array<{ type: ReactionType; emoji: string; label: string }> = [
  { type: 'clap', emoji: '👏', label: 'Aplaudir' },
  { type: 'laugh', emoji: '😂', label: 'Rir' },
  { type: 'wow', emoji: '😮', label: 'Surpresa' },
  { type: 'fire', emoji: '🔥', label: 'Mandou bem' },
];

export function ResultsView({
  room,
  selfPlayerId,
  onRetryVerification,
  onNextRound,
  onSendReaction,
}: ResultsViewProps) {
  const isHost = room.hostPlayerId === selfPlayerId;

  if (room.phase === 'VERIFYING') {
    return (
      <main className="mx-auto flex min-h-[68vh] w-full max-w-xl flex-col items-center justify-center px-4 py-12 text-center animate-sheet-enter">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-hairline bg-sheet shadow-sm">
          <Loader2 className="h-9 w-9 animate-spin text-cobalt" />
        </div>
        <h1 className="mt-6 font-display text-3xl font-bold text-ink">
          Conferindo na internet...
        </h1>
        <p className="mt-2 max-w-md text-base text-graphite">
          Estamos buscando na web se cada resposta da letra{' '}
          <span className="font-bold text-ink">{room.currentLetter}</span> realmente existe nas
          categorias clássicas.
        </p>
        <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-graphite">
          <Globe className="h-4 w-4 text-cobalt" />
          Única válida: 10 pts · Repetida válida: 5 pts · Inválida: 0 pts
        </p>
      </main>
    );
  }

  if (room.phase === 'VERIFY_ERROR') {
    return (
      <main className="mx-auto flex min-h-[68vh] w-full max-w-xl flex-col items-center justify-center px-4 py-12 text-center animate-sheet-enter">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-coral/30 bg-rose-50 text-coral">
          <AlertTriangle className="h-9 w-9" />
        </div>
        <h1 className="mt-6 font-display text-2xl font-bold text-ink sm:text-3xl">
          Falha ao checar na internet
        </h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-graphite">
          {room.verifyError ||
            'Não foi possível completar a busca online agora. Tente novamente em instantes.'}
        </p>
        <button
          type="button"
          onClick={onRetryVerification}
          className="mt-6 flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-cobalt px-6 py-3 font-display text-base font-bold text-white transition-colors hover:bg-cobalt-dark"
        >
          <RefreshCw className="h-4 w-4" />
          Tentar checar novamente
        </button>
      </main>
    );
  }

  const result = room.latestRoundResult;
  if (!result) return null;

  const isLastRound = room.currentRound >= room.settings.totalRounds;
  const sortedByTotal = [...room.players].sort((a, b) => b.score - a.score);
  const categories = room.settings.categoryIds
    .map((id) => CLASSIC_CATEGORIES.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6 animate-sheet-enter">
      {/* Header Summary Bar */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl border border-hairline bg-sheet p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-marker-amber bg-amber-50 font-display text-4xl font-bold text-ink animate-stamp">
            {result.letter}
          </div>
          <div>
            <p className="text-xs font-medium text-graphite">
              Resultado da rodada{' '}
              <span className="font-mono font-bold tabular-nums text-ink">
                {result.roundNumber}/{room.settings.totalRounds}
              </span>
              {result.stoppedByName ? ` · STOP por ${result.stoppedByName}` : ' · Tempo esgotado'}
            </p>
            <h1 className="mt-0.5 font-display text-2xl font-bold text-ink sm:text-3xl">
              Respostas checadas na web
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-2xl border border-hairline bg-paper p-1">
            {REACTION_BUTTONS.map((btn) => (
              <button
                key={btn.type}
                type="button"
                onClick={() => onSendReaction(btn.type)}
                title={btn.label}
                aria-label={btn.label}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-lg transition-transform hover:bg-white active:scale-90"
              >
                {btn.emoji}
              </button>
            ))}
          </div>
          {isHost ? (
            <button
              type="button"
              onClick={onNextRound}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-cobalt px-6 py-2.5 font-display text-base font-bold text-white shadow-sm transition-colors hover:bg-cobalt-dark whitespace-nowrap shrink-0"
            >
              {isLastRound ? (
                <>
                  <Trophy className="h-4 w-4" />
                  Ver pódio final
                </>
              ) : (
                <>
                  Próxima rodada
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          ) : (
            <span className="text-xs font-medium text-graphite">
              Aguardando anfitrião avançar...
            </span>
          )}
        </div>
      </section>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Category-by-Category Verification Breakdown */}
        <section className="space-y-4 lg:col-span-8">
          {categories.map((cat) => {
            const items = result.evaluations.filter((e) => e.categoryId === cat.id);
            return (
              <div
                key={cat.id}
                className="overflow-hidden rounded-2xl border border-hairline bg-sheet shadow-xs"
              >
                <div className="flex items-center justify-between border-b border-hairline bg-paper/70 px-5 py-3">
                  <h2 className="font-display text-base font-bold text-ink">{cat.label}</h2>
                  <span
                    className="font-mono text-xs font-bold"
                    style={{ color: cat.accentColor }}
                  >
                    Letra {result.letter}
                  </span>
                </div>

                <ul className="divide-y divide-rule">
                  {items.map((ev) => {
                    const player = room.players.find((p) => p.id === ev.playerId);
                    return (
                      <li
                        key={`${ev.playerId}_${ev.categoryId}`}
                        className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <span className="text-xs font-semibold text-graphite">
                              {ev.playerName}
                              {ev.playerId === selfPlayerId ? ' (você)' : ''}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="font-display text-lg font-bold text-ink">
                              {ev.rawAnswer ? ev.rawAnswer : '— em branco —'}
                            </span>
                            {ev.valid ? (
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-bold ${
                                  ev.isDuplicate ? 'text-marker-amber' : 'text-stamp-green'
                                }`}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {ev.isDuplicate
                                  ? 'Válida · Repetida (5 pts)'
                                  : 'Válida · Única (10 pts)'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-coral">
                                <XCircle className="h-3.5 w-3.5" />
                                Inválida (0 pts)
                              </span>
                            )}
                          </div>

                          <p className="mt-1 text-xs leading-relaxed text-graphite">
                            {ev.reason}
                          </p>

                          {ev.sources.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                              {ev.sources.map((src) => (
                                <a
                                  key={src.url}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-cobalt hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                  <span className="max-w-[200px] truncate">{src.title}</span>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center sm:pl-4 sm:text-right">
                          <span
                            className={`font-mono text-lg font-bold tabular-nums ${
                              ev.points === 10
                                ? 'text-stamp-green'
                                : ev.points === 5
                                  ? 'text-marker-amber'
                                  : 'text-slate-400'
                            }`}
                          >
                            +{ev.points}
                          </span>
                          <span className="ml-2 text-xs text-graphite">
                            {player ? 'pts' : ''}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>

        {/* Cumulative Leaderboard */}
        <aside className="rounded-3xl border border-hairline bg-sheet p-5 shadow-sm lg:sticky lg:top-20 lg:col-span-4">
          <h2 className="border-b border-hairline pb-3 font-display text-lg font-bold text-ink">
            Placar geral
          </h2>

          <ul className="mt-4 space-y-2.5">
            {sortedByTotal.map((p, index) => {
              const roundPts = result.roundScores[p.id] ?? 0;
              return (
                <li
                  key={p.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                    index === 0
                      ? 'border-marker-amber/50 bg-amber-50/50'
                      : 'border-hairline bg-paper/50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-5 shrink-0 font-mono text-sm font-bold tabular-nums text-graphite">
                      {index + 1}º
                    </span>
                    <PlayerAvatar avatarId={p.avatarId} name={p.name} color={p.color} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-ink">{p.name}</p>
                      <p className="font-mono text-xs text-stamp-green tabular-nums">
                        +{roundPts} nesta rodada
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-lg font-bold tabular-nums text-ink">
                    {p.score}
                  </span>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </main>
  );
}
