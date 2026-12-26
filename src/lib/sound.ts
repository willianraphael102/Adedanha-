// Synthesized Web Audio sound effects — zero external audio file dependencies.

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextCtor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  volume = 0.08,
  delay = 0,
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playTick(enabled: boolean): void {
  if (!enabled) return;
  playTone(620, 0.045, 'square', 0.028);
}

export function playLetterLock(enabled: boolean): void {
  if (!enabled) return;
  playTone(523.25, 0.14, 'triangle', 0.09, 0);
  playTone(659.25, 0.18, 'triangle', 0.09, 0.07);
  playTone(783.99, 0.28, 'triangle', 0.1, 0.14);
}

export function playStopBuzzer(enabled: boolean): void {
  if (!enabled) return;
  playTone(220, 0.18, 'sawtooth', 0.07, 0);
  playTone(196, 0.28, 'sawtooth', 0.07, 0.11);
}

export function playCountdownBeep(enabled: boolean, urgent = false): void {
  if (!enabled) return;
  playTone(urgent ? 880 : 540, 0.085, 'sine', urgent ? 0.08 : 0.05);
}

export function playResultsReady(enabled: boolean): void {
  if (!enabled) return;
  playTone(440, 0.12, 'triangle', 0.07, 0);
  playTone(554.37, 0.12, 'triangle', 0.07, 0.09);
  playTone(659.25, 0.26, 'triangle', 0.085, 0.18);
}

export function playVictoryFanfare(enabled: boolean): void {
  if (!enabled) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    playTone(n, idx === notes.length - 1 ? 0.45 : 0.15, 'triangle', 0.085, idx * 0.11);
  });
}

export function playReactionPop(enabled: boolean): void {
  if (!enabled) return;
  playTone(720, 0.06, 'sine', 0.035);
}
