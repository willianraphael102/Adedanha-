import { Award, RotateCcw, Trophy, Zap } from 'lucide-react';
import type { ReactionType, RoomState } from '../../shared/gameTypes';
import { PlayerAvatar } from './PlayerAvatar';

interface PodiumViewProps {
  room: RoomState;
  selfPlayerId: string;
  onRestart: () => void;
  onLeave: () => void;
  onSendReaction: (reaction: ReactionType) => void;
}

export function PodiumView({
  room,
  selfPlayerId,
  onRestart,
  onLeave,
  onSendReaction,
}: PodiumViewProps) {
  const isHost = room.hostPlayerId === selfPlayerId;
  const ranked = [...room.players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.uniqueCount - a.uniqueCount;
  });

  const mostStops = [...room.players].sort((a, b) => b.stopCalls - a.stopCalls)[0];
  const mostUnique = [...room.players].sort((a, b) => b.uniqueCount - a.uniqueCount)[0];
  const mostInvalid = [...room.players].sort((a, b) => b.invalidCount - a.invalidCount)[0];

  const topThree = [ranked[1], ranked[0], ranked[2]].filter(Boolean);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8 sm:px-6 animate-sheet-enter">
      <section className="rounded-3xl border border-hairline bg-sheet p-6 text-center shadow-sm sm:p-10">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-marker-amber border border-marker-amber/30">
          <Trophy className="h-8 w-8" />
        </div>
        <h1 className="mt-4 font-display text-3xl font-bold text-ink sm:text-5xl">
          Fim de partida!
        </h1>
        <p className="mt-2 text-sm text-graphite">
          {room.settings.totalRounds} rodadas · {room.usedLetters.join(', ')}
        </p>

        {/* Podium Cards */}
        <div className="mt-8 grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
          {topThree.map((p) => {
            const rankIdx = ranked.findIndex((x) => x.id === p.id);
            const isFirst = rankIdx === 0;
            const isSecond = rankIdx === 1;
            const heightClass = isFirst
              ? 'sm:min-h-[240px] border-marker-amber bg-amber-50/50'
              : isSecond
                ? 'sm:min-h-[195px] border-slate-300 bg-paper'
                : 'sm:min-h-[175px] border-hairline bg-paper/60';

            return (
              <div
                key={p.id}
                className={`flex flex-col items-center justify-end rounded-3xl border-2 p-6 ${heightClass}`}
              >
                <span className="font-mono text-sm font-bold tabular-nums text-graphite">
                  {rankIdx + 1}º lugar
                </span>
                <div className="mt-3">
                  <PlayerAvatar
                    avatarId={p.avatarId}
                    name={p.name}
                    color={p.color}
                    size={isFirst ? 'xl' : 'lg'}
                  />
                </div>
                <p className="mt-3 font-display text-xl font-bold text-ink">{p.name}</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-cobalt">
                  {p.score} pts
                </p>
              </div>
            );
          })}
        </div>

        {/* Fun Awards Row */}
        <div className="mt-8 grid grid-cols-1 gap-3 border-t border-hairline pt-7 text-left sm:grid-cols-3">
          <div className="rounded-2xl border border-hairline bg-paper/70 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-cobalt">
              <Zap className="h-3.5 w-3.5" />
              Mais rápido no STOP
            </p>
            <p className="mt-1 font-display text-lg font-bold text-ink">
              {mostStops && mostStops.stopCalls > 0 ? mostStops.name : 'Ninguém ainda'}
            </p>
            <p className="font-mono text-xs text-graphite tabular-nums">
              {mostStops ? `${mostStops.stopCalls}× STOP` : '0×'}
            </p>
          </div>
          <div className="rounded-2xl border border-hairline bg-paper/70 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-stamp-green">
              <Award className="h-3.5 w-3.5" />
              Mais criativo
            </p>
            <p className="mt-1 font-display text-lg font-bold text-ink">
              {mostUnique && mostUnique.uniqueCount > 0 ? mostUnique.name : 'Empate'}
            </p>
            <p className="font-mono text-xs text-graphite tabular-nums">
              {mostUnique ? `${mostUnique.uniqueCount} respostas únicas` : '0'}
            </p>
          </div>
          <div className="rounded-2xl border border-hairline bg-paper/70 p-4">
            <p className="text-xs font-semibold text-coral">Rei do chute</p>
            <p className="mt-1 font-display text-lg font-bold text-ink">
              {mostInvalid && mostInvalid.invalidCount > 0 ? mostInvalid.name : 'Ninguém!'}
            </p>
            <p className="font-mono text-xs text-graphite tabular-nums">
              {mostInvalid && mostInvalid.invalidCount > 0
                ? `${mostInvalid.invalidCount} inválidas na web`
                : 'Só acertos'}
            </p>
          </div>
        </div>

        {/* Full Standings */}
        <div className="mt-7 overflow-x-auto rounded-2xl border border-hairline">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead className="border-b border-hairline bg-paper text-xs font-semibold text-graphite">
              <tr>
                <th className="px-4 py-3">Posição</th>
                <th className="px-4 py-3">Jogador</th>
                <th className="px-4 py-3 text-right">Válidas</th>
                <th className="px-4 py-3 text-right">Únicas</th>
                <th className="px-4 py-3 text-right">Pontos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule bg-sheet">
              {ranked.map((p, idx) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono font-bold tabular-nums text-graphite">
                    {idx + 1}º
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar avatarId={p.avatarId} name={p.name} color={p.color} size="sm" />
                      <span className="font-semibold text-ink">{p.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-stamp-green">
                    {p.validCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">
                    {p.uniqueCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-base font-bold tabular-nums text-cobalt">
                    {p.score}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Actions */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onSendReaction('clap')}
            className="flex min-h-[48px] items-center gap-2 rounded-2xl border border-hairline bg-paper px-5 py-2.5 text-sm font-semibold text-ink hover:bg-slate-100"
          >
            👏 Aplaudir
          </button>
          {isHost ? (
            <button
              type="button"
              onClick={onRestart}
              className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-cobalt px-7 py-2.5 font-display text-base font-bold text-white shadow-sm hover:bg-cobalt-dark"
            >
              <RotateCcw className="h-4 w-4" />
              Jogar novamente
            </button>
          ) : (
            <span className="text-sm text-graphite">
              O anfitrião pode iniciar a revanche a qualquer momento.
            </span>
          )}
          <button
            type="button"
            onClick={onLeave}
            className="flex min-h-[48px] items-center rounded-2xl border border-hairline bg-sheet px-5 py-2.5 text-sm font-semibold text-graphite hover:text-ink"
          >
            Voltar ao início
          </button>
        </div>
      </section>
    </main>
  );
}
