import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Hand } from 'lucide-react';
import {
  CLASSIC_CATEGORIES,
  startsWithRoundLetter,
  type RoomState,
} from '../../shared/gameTypes';
import { playCountdownBeep, playStopBuzzer } from '../lib/sound';
import { PlayerAvatar } from './PlayerAvatar';

interface RoundSheetViewProps {
  room: RoomState;
  selfPlayerId: string;
  draft: Record<string, string>;
  soundEnabled: boolean;
  getServerNow: () => number;
  onUpdateField: (categoryId: string, value: string) => void;
  onCallStop: () => void;
}

export function RoundSheetView({
  room,
  selfPlayerId,
  draft,
  soundEnabled,
  getServerNow,
  onUpdateField,
  onCallStop,
}: RoundSheetViewProps) {
  const letter = room.currentLetter || 'A';
  const activeCategories = room.settings.categoryIds
    .map((id) => CLASSIC_CATEGORIES.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const lastBeepSecRef = useRef<number | null>(null);
  const stopBuzzedRef = useRef<number | null>(null);

  const [remainingMs, setRemainingMs] = useState<number>(() =>
    room.phaseEndsAt ? Math.max(0, room.phaseEndsAt - getServerNow()) : 0,
  );

  const isStopCountdown = room.phase === 'STOP_COUNTDOWN';

  useEffect(() => {
    if (isStopCountdown && stopBuzzedRef.current !== room.currentRound) {
      stopBuzzedRef.current = room.currentRound;
      playStopBuzzer(soundEnabled);
    }
  }, [isStopCountdown, room.currentRound, soundEnabled]);

  useEffect(() => {
    const tick = () => {
      if (!room.phaseEndsAt) {
        setRemainingMs(0);
        return;
      }
      const left = Math.max(0, room.phaseEndsAt - getServerNow());
      setRemainingMs(left);
      const sec = Math.ceil(left / 1000);
      if (
        (isStopCountdown || sec <= 10) &&
        sec > 0 &&
        sec !== lastBeepSecRef.current
      ) {
        lastBeepSecRef.current = sec;
        playCountdownBeep(soundEnabled, isStopCountdown || sec <= 5);
      }
    };
    tick();
    const interval = window.setInterval(tick, 120);
    return () => window.clearInterval(interval);
  }, [room.phaseEndsAt, getServerNow, isStopCountdown, soundEnabled]);

  const focusedRoundRef = useRef<string | null>(null);

  useEffect(() => {
    const key = `${room.code}::${room.currentRound}`;
    if (focusedRoundRef.current === key) return;
    focusedRoundRef.current = key;
    if (!document.activeElement || document.activeElement === document.body) {
      inputRefs.current[0]?.focus();
    }
  }, [room.code, room.currentRound]);

  const remainingSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formattedTime = isStopCountdown
    ? `${remainingSec}s`
    : `${mins}:${secs.toString().padStart(2, '0')}`;

  const validFilledCount = activeCategories.filter((cat) =>
    startsWithRoundLetter(draft[cat.id] ?? '', letter),
  ).length;
  const totalCount = activeCategories.length;
  const canCallStop = !isStopCountdown && validFilledCount === totalCount && totalCount > 0;
  const urgent = isStopCountdown || remainingSec <= 10;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6 animate-sheet-enter">
      {/* Urgent STOP countdown banner */}
      {isStopCountdown && (
        <div
          role="alert"
          className="mb-5 flex items-center justify-between gap-4 rounded-2xl bg-coral px-5 py-3.5 text-white shadow-md animate-stamp"
        >
          <div className="flex items-center gap-2.5">
            <Hand className="h-5 w-5 shrink-0" />
            <p className="font-display text-base font-bold sm:text-lg">
              {room.stoppedByName || 'Alguém'} gritou STOP! Termine agora!
            </p>
          </div>
          <span className="font-mono text-2xl font-bold tabular-nums">{remainingSec}s</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Main Lined Notebook Sheet */}
        <section className="overflow-hidden rounded-3xl border border-hairline bg-sheet shadow-sm lg:col-span-8">
          {/* Compact Sheet Header */}
          <div className="flex items-center justify-between gap-4 border-b border-hairline bg-paper/70 px-5 py-4 sm:px-7">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-marker-amber bg-amber-50 font-display text-3xl font-bold text-ink shadow-xs">
                {letter}
              </div>
              <div>
                <p className="text-xs font-medium text-graphite">
                  Rodada{' '}
                  <span className="font-mono font-bold tabular-nums text-ink">
                    {room.currentRound}/{room.settings.totalRounds}
                  </span>{' '}
                  · Comece com <span className="font-bold text-ink">{letter}</span>
                </p>
                <p className="mt-0.5 font-display text-lg font-bold text-ink">
                  <span className="font-mono tabular-nums">
                    {validFilledCount}/{totalCount}
                  </span>{' '}
                  categorias prontas
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-2xl border px-4 py-2 font-mono text-xl font-bold tabular-nums sm:text-2xl ${
                urgent
                  ? 'border-coral/40 bg-rose-50 text-coral'
                  : 'border-hairline bg-sheet text-ink'
              }`}
            >
              <Clock className="h-5 w-5 shrink-0" />
              {formattedTime}
            </div>
          </div>

          {/* Ruled Notebook Rows */}
          <div className="sheet-ruled divide-y divide-rule">
            {activeCategories.map((cat, idx) => {
              const value = draft[cat.id] ?? '';
              const trimmed = value.trim();
              const isValidLetter = trimmed.length > 0 && startsWithRoundLetter(trimmed, letter);
              const isWrongLetter = trimmed.length > 0 && !isValidLetter;

              return (
                <div
                  key={cat.id}
                  className="grid grid-cols-1 items-center gap-2 py-3.5 pl-14 pr-4 sm:grid-cols-12 sm:gap-4 sm:py-4 sm:pl-14 sm:pr-7"
                >
                  <label
                    htmlFor={`cat-${cat.id}`}
                    className="flex items-center justify-between sm:col-span-4"
                  >
                    <span className="flex items-baseline gap-2">
                      <span
                        className="font-mono text-xs font-bold tabular-nums"
                        style={{ color: cat.accentColor }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-display text-base font-bold text-ink">
                        {cat.label}
                      </span>
                    </span>
                  </label>

                  <div className="relative sm:col-span-8">
                    <input
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      id={`cat-${cat.id}`}
                      type="text"
                      maxLength={48}
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      value={value}
                      onChange={(e) => onUpdateField(cat.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const next = inputRefs.current[idx + 1];
                          if (next) {
                            next.focus();
                          } else if (canCallStop) {
                            onCallStop();
                          }
                        }
                      }}
                      placeholder={`Começa com ${letter}...`}
                      className={`min-h-[46px] w-full rounded-xl border bg-sheet px-3.5 pr-10 text-base font-medium text-ink placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                        isWrongLetter
                          ? 'border-coral/60 focus:border-coral focus:ring-coral/20'
                          : isValidLetter
                            ? 'border-stamp-green/50 focus:border-stamp-green focus:ring-stamp-green/20'
                            : 'border-hairline focus:border-cobalt focus:ring-cobalt/20'
                      }`}
                    />
                    {isValidLetter && (
                      <CheckCircle2
                        className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-stamp-green"
                        aria-label="Letra correta"
                      />
                    )}
                    {isWrongLetter && (
                      <AlertCircle
                        className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-coral"
                        aria-label={`Deve começar com ${letter}`}
                      />
                    )}
                    {isWrongLetter && (
                      <p className="mt-1 text-xs font-medium text-coral">
                        Precisa começar com a letra {letter}.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Action Footer with Giant STOP Button */}
          <div className="flex flex-col items-stretch justify-between gap-3 border-t border-hairline bg-paper/70 p-5 sm:flex-row sm:items-center sm:px-7">
            <p className="text-xs text-graphite">
              Acentos são opcionais (mantenha o <span className="font-bold text-ink">ç</span>) ·
              Pressione <span className="font-mono font-bold text-ink">Enter</span> para pular de
              linha.
            </p>
            <button
              type="button"
              disabled={!canCallStop}
              onClick={onCallStop}
              className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-coral px-8 py-3 font-display text-lg font-bold tracking-wide text-white shadow-sm transition-transform hover:bg-coral-dark active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 whitespace-nowrap shrink-0"
            >
              <Hand className="h-5 w-5" />
              {isStopCountdown ? 'Contagem STOP...' : 'STOP!'}
            </button>
          </div>
        </section>

        {/* Live Progress Rail */}
        <aside className="rounded-3xl border border-hairline bg-sheet p-5 shadow-sm lg:col-span-4">
          <h2 className="border-b border-hairline pb-3 font-display text-lg font-bold text-ink">
            Progresso da mesa
          </h2>
          <p className="mt-2 text-xs text-graphite">
            As respostas ficam ocultas até o fim do tempo.
          </p>

          <ul className="mt-4 space-y-3">
            {room.players.map((p) => {
              const pct = totalCount > 0 ? Math.min(100, (p.filledCount / totalCount) * 100) : 0;
              return (
                <li key={p.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PlayerAvatar avatarId={p.avatarId} name={p.name} color={p.color} size="sm" />
                      <span className="truncate text-sm font-semibold text-ink">
                        {p.name}
                        {p.id === selfPlayerId ? ' (você)' : ''}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums text-graphite">
                      {p.filledCount}/{totalCount}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-paper">
                    <div
                      className="h-full rounded-full transition-transform duration-200 origin-left"
                      style={{
                        backgroundColor: p.filledCount === totalCount ? '#059669' : p.color,
                        transform: `scaleX(${pct / 100})`,
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-5 border-t border-hairline pt-4">
            <h3 className="text-xs font-semibold text-graphite">Placar acumulado</h3>
            <ul className="mt-2.5 space-y-1.5">
              {[...room.players]
                .sort((a, b) => b.score - a.score)
                .map((p, i) => (
                  <li key={p.id} className="flex items-center justify-between text-sm">
                    <span className="truncate text-ink">
                      <span className="mr-2 font-mono text-xs text-graphite tabular-nums">
                        {i + 1}.
                      </span>
                      {p.name}
                    </span>
                    <span className="font-mono font-bold tabular-nums text-cobalt">
                      {p.score} pts
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
