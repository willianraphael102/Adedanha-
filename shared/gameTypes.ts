export type GamePhase =
  | 'LOBBY'
  | 'ROULETTE'
  | 'PLAYING'
  | 'STOP_COUNTDOWN'
  | 'VERIFYING'
  | 'VERIFY_ERROR'
  | 'RESULTS'
  | 'FINISHED';

export type RoomVisibility = 'publica' | 'privada';

export type AvatarId = 'toucan' | 'fox' | 'frog' | 'cat' | 'capybara';

export type ReactionType = 'clap' | 'laugh' | 'wow' | 'fire';

export interface ClassicCategory {
  id: string;
  label: string;
  placeholder: string;
  accentColor: string;
}

export const CLASSIC_CATEGORIES: ClassicCategory[] = [
  { id: 'nome', label: 'Nome', placeholder: 'Ex.: Amanda, Artur...', accentColor: '#2563EB' },
  { id: 'animal', label: 'Animal', placeholder: 'Ex.: Arara, Anta...', accentColor: '#059669' },
  { id: 'cor', label: 'Cor', placeholder: 'Ex.: Amarelo, Azul...', accentColor: '#7C3AED' },
  {
    id: 'lugar',
    label: 'Cidade / Estado / País',
    placeholder: 'Ex.: Argentina, Amazonas...',
    accentColor: '#0284C7',
  },
  {
    id: 'comida',
    label: 'Comida / Fruta',
    placeholder: 'Ex.: Abacaxi, Arroz...',
    accentColor: '#EA580C',
  },
  {
    id: 'profissao',
    label: 'Profissão',
    placeholder: 'Ex.: Advogado, Arquiteto...',
    accentColor: '#D97706',
  },
  { id: 'objeto', label: 'Objeto', placeholder: 'Ex.: Apontador, Anel...', accentColor: '#E11D48' },
  {
    id: 'carro_marca',
    label: 'Carro / Marca',
    placeholder: 'Ex.: Audi, Adidas...',
    accentColor: '#4F46E5',
  },
];

export const VALID_LETTERS = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
];

export const ROUND_OPTIONS = [3, 5, 10, 26] as const;

export const DEFAULT_CATEGORY_IDS = CLASSIC_CATEGORIES.slice(0, 6).map((c) => c.id);

export interface RoomSettings {
  totalRounds: number;
  roundDurationSec: 60 | 90 | 120;
  categoryIds: string[];
  visibility: RoomVisibility;
  roomName: string;
}

export interface PlayerPublicState {
  id: string;
  name: string;
  avatarId: AvatarId;
  color: string;
  isHost: boolean;
  connected: boolean;
  score: number;
  uniqueCount: number;
  validCount: number;
  invalidCount: number;
  stopCalls: number;
  filledCount: number;
  submitted: boolean;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface AnswerEvaluation {
  playerId: string;
  playerName: string;
  categoryId: string;
  rawAnswer: string;
  normalizedAnswer: string;
  valid: boolean;
  reason: string;
  points: 0 | 5 | 10;
  isDuplicate: boolean;
  sources: GroundingSource[];
}

export interface RoundResult {
  roundNumber: number;
  letter: string;
  stoppedByPlayerId: string | null;
  stoppedByName: string | null;
  evaluations: AnswerEvaluation[];
  roundScores: Record<string, number>;
  completedAt: number;
}

export interface PublicRoomSummary {
  code: string;
  roomName: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  phase: GamePhase;
  currentRound: number;
  totalRounds: number;
  categoryCount: number;
}

export interface RoomState {
  code: string;
  settings: RoomSettings;
  phase: GamePhase;
  hostPlayerId: string;
  players: PlayerPublicState[];
  currentRound: number;
  currentLetter: string | null;
  usedLetters: string[];
  phaseEndsAt: number | null;
  rouletteSequence: string[];
  stoppedByPlayerId: string | null;
  stoppedByName: string | null;
  verifyError: string | null;
  latestRoundResult: RoundResult | null;
  roundHistory: RoundResult[];
  serverTime: number;
}

export interface ReactionEvent {
  id: string;
  playerName: string;
  reaction: ReactionType;
  timestamp: number;
}

export type ClientToServerMessage =
  | { type: 'list_public_rooms' }
  | {
      type: 'create_room';
      playerName: string;
      avatarId: AvatarId;
      color: string;
      sessionToken: string;
      settings?: Partial<RoomSettings>;
    }
  | {
      type: 'join_room';
      code: string;
      playerName: string;
      avatarId: AvatarId;
      color: string;
      sessionToken: string;
    }
  | { type: 'leave_room' }
  | { type: 'update_settings'; settings: Partial<RoomSettings> }
  | { type: 'start_game' }
  | { type: 'update_draft'; answers: Record<string, string> }
  | { type: 'call_stop'; answers: Record<string, string> }
  | { type: 'retry_verification' }
  | { type: 'next_round' }
  | { type: 'restart_game' }
  | { type: 'send_reaction'; reaction: ReactionType }
  | { type: 'ping' };

export type ServerToClientMessage =
  | { type: 'public_rooms'; rooms: PublicRoomSummary[] }
  | {
      type: 'room_joined';
      room: RoomState;
      selfPlayerId: string;
      selfDraft: Record<string, string>;
    }
  | { type: 'room_state'; room: RoomState }
  | { type: 'room_left' }
  | { type: 'reaction'; event: ReactionEvent }
  | { type: 'notice'; message: string; tone: 'info' | 'warning' | 'error' }
  | { type: 'error'; message: string }
  | { type: 'pong'; serverTime: number };

export function normalizeWord(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/ç/g, '__cedilla__')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/__cedilla__/g, 'ç')
    .replace(/[.,!?;:'"()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function startsWithRoundLetter(word: string, letter: string): boolean {
  const normWord = normalizeWord(word);
  const normLetter = normalizeWord(letter);
  if (!normWord || !normLetter) return false;
  return normWord.startsWith(normLetter);
}

export const AVATAR_COLORS = ['#2563EB', '#E11D48', '#059669', '#D97706', '#7C3AED'];
