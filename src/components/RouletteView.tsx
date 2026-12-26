import { useEffect, useState } from 'react';
import type { RoomState } from '../../shared/gameTypes';
import { playLetterLock, playTick } from '../lib/sound';

interface RouletteViewProps {
  room: RoomState;
  soundEnabled: boolean;
}

export function RouletteView({ room, soundEnabled }: RouletteViewProps) {
  const sequence =
    room.rouletteSequence.length > 0
      ? room.rouletteSequence
      : [room.currentLetter || 'A'];
  const [idx, setIdx] = useState(0);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    setIdx(0);
    setLocked(false);

    let step = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const totalSteps = sequence.length - 1;

    const advance = () => {
      step += 1;
      if (step >= totalSteps) {
        setIdx(totalSteps);
        setLocked(true);
        playLetterLock(soundEnabled);
        return;
      }
      setIdx(step);
      playTick(soundEnabled);
      const progress = step / totalSteps;
      const delay = Math.round(70 + progress * progress * 220);
      timer = setTimeout(advance, delay);
    };

    timer = setTimeout(advance, 90);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [room.currentRound, sequence.length, soundEnabled]);

  const currentChar = sequence[idx] ?? room.currentLetter ?? 'A';

  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-2xl flex-col items-center justify-center px-4 py-12 text-center animate-sheet-enter">
      <p className="text-sm font-medium text-graphite">
        Rodada{' '}
        <span className="font-mono font-bold tabular-nums text-ink">
          {room.currentRound}/{room.settings.totalRounds}
        </span>{' '}
        · Sorteando a letra
      </p>

      <div
        className={`relative mt-6 flex h-44 w-44 items-center justify-center rounded-[2.25rem] border-4 bg-sheet shadow-lg transition-transform sm:h-52 sm:w-52 ${
          locked
            ? 'border-marker-amber scale-105 animate-stamp'
            : 'border-cobalt/40 scale-100'
        }`}
      >
        <span className="font-display text-8xl font-bold leading-none text-ink sm:text-9xl">
          {currentChar}
        </span>
      </div>

      <h1 className="mt-7 font-display text-2xl font-bold text-ink sm:text-3xl">
        {locked ? `Valendo com a letra ${currentChar}!` : 'Preparar lápis e papel...'}
      </h1>
      <p className="mt-2 text-sm text-graphite">
        {locked
          ? 'As respostas serão conferidas na internet ao fim da rodada.'
          : 'A mesma letra aparece na tela de todos os jogadores.'}
      </p>
    </main>
  );
}
