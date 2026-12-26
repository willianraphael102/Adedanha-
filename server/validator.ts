import { GoogleGenAI } from '@google/genai';
import {
  CLASSIC_CATEGORIES,
  normalizeWord,
  startsWithRoundLetter,
} from '../shared/gameTypes.ts';
import type { GroundingSource } from '../shared/gameTypes.ts';

export interface CandidateAnswer {
  key: string;
  categoryId: string;
  categoryLabel: string;
  rawAnswer: string;
  normalizedAnswer: string;
}

export interface VerdictResult {
  key: string;
  valid: boolean;
  reason: string;
  sources: GroundingSource[];
}

let cachedClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Chave GEMINI_API_KEY não configurada no servidor. Confira as variáveis de ambiente do servidor (Environment).',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function getCategoryLabel(categoryId: string): string {
  return CLASSIC_CATEGORIES.find((c) => c.id === categoryId)?.label ?? categoryId;
}

function extractCitationSources(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>;
}): GroundingSource[] {
  const byUrl = new Map<string, GroundingSource>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && !byUrl.has(ann.url)) {
              let title = ann.title?.trim() || '';
              if (!title) {
                try {
                  title = new URL(ann.url).hostname.replace(/^www\./, '');
                } catch {
                  title = 'Fonte da web';
                }
              }
              byUrl.set(ann.url, { title, url: ann.url });
            }
          }
        }
      }
    }
  }
  return Array.from(byUrl.values());
}

function extractJsonArray(rawText: string): Array<{
  key?: string;
  valid?: boolean;
  reason?: string;
}> {
  const trimmed = rawText.trim();
  // Strip optional markdown code fences
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let jsonCandidate = unfenced;
  if (!jsonCandidate.startsWith('[')) {
    const start = unfenced.indexOf('[');
    const end = unfenced.lastIndexOf(']');
    if (start !== -1 && end > start) {
      jsonCandidate = unfenced.slice(start, end + 1);
    }
  }

  const parsed = JSON.parse(jsonCandidate);
  if (!Array.isArray(parsed)) {
    throw new Error('Formato inesperado retornado pela checagem online.');
  }
  return parsed;
}

function matchSourcesForAnswer(
  answer: CandidateAnswer,
  allSources: GroundingSource[],
): GroundingSource[] {
  if (allSources.length === 0) return [];
  const norm = answer.normalizedAnswer;
  const tokens = norm.split(' ').filter((t) => t.length >= 3);

  const matched = allSources.filter((src) => {
    const haystack = normalizeWord(`${src.title} ${src.url}`);
    return haystack.includes(norm) || tokens.some((t) => haystack.includes(t));
  });

  if (matched.length > 0) {
    return matched.slice(0, 2);
  }
  return allSources.slice(0, 2);
}

const MAX_CACHE_ENTRIES = 2000;
const REQUEST_TIMEOUT_MS = 18000;
const verdictCache = new Map<string, VerdictResult>();

function setCachedVerdict(cacheKey: string, value: VerdictResult): void {
  if (verdictCache.has(cacheKey)) {
    verdictCache.delete(cacheKey);
  } else if (verdictCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = verdictCache.keys().next().value;
    if (oldestKey !== undefined) verdictCache.delete(oldestKey);
  }
  verdictCache.set(cacheKey, value);
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function verifyBatchWithSearch(
  letter: string,
  batch: CandidateAnswer[],
): Promise<Map<string, VerdictResult>> {
  const ai = getAiClient();
  const listPrompt = batch
    .map(
      (item, idx) =>
        `${idx + 1}. key="${item.key}" | ${item.categoryLabel} | "${item.rawAnswer}"`,
    )
    .join('\n');

  const systemInstruction = `Juiz rigoroso de Adedanha brasileira (letra "${letter}").
Use Google Search para checar se cada item REALMENTE EXISTE, está escrito corretamente na categoria pedida e começa com "${letter}" (tolere apenas falta de acento/maiúsculas). Rejeite (valid: false) qualquer palavra inexistente, inventada, errada/mal escrita ou fora da categoria.
Retorne APENAS um array JSON válido (sem texto extra), mantendo exatamente cada "key":
[{"key":"...","valid":true,"reason":"motivo curto (máx 8 palavras)"}]`;

  const input = `Letra "${letter}". Itens:\n${listPrompt}`;

  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const startedAt = Date.now();
      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-helium',
          input,
          system_instruction: systemInstruction,
          tools: [{ type: 'google_search' }],
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
        REQUEST_TIMEOUT_MS,
        'A busca na internet demorou demais. Tente checar novamente.',
      );

      console.log(
        `[validator] Checagem concluída em ${Date.now() - startedAt}ms (${batch.length} itens, letra ${letter})`,
      );

      const text = interaction.output_text ?? '';
      if (!text.trim()) {
        throw new Error('A checagem online retornou uma resposta vazia.');
      }

      const items = extractJsonArray(text);
      const sources = extractCitationSources(interaction);
      const results = new Map<string, VerdictResult>();

      for (const candidate of batch) {
        const found = items.find((i) => i.key === candidate.key);
        const verdict: VerdictResult =
          !found || typeof found.valid !== 'boolean'
            ? {
                key: candidate.key,
                valid: false,
                reason: 'Não foi possível confirmar na busca.',
                sources: sources.slice(0, 2),
              }
            : {
                key: candidate.key,
                valid: found.valid,
                reason:
                  typeof found.reason === 'string' && found.reason.trim()
                    ? found.reason.trim()
                    : found.valid
                      ? 'Confirmado na busca online.'
                      : 'Não encontrado na categoria.',
                sources: matchSourcesForAnswer(candidate, sources),
              };
        results.set(candidate.key, verdict);
        // Cache only definitive model verdicts
        if (found && typeof found.valid === 'boolean') {
          setCachedVerdict(`${letter.toUpperCase()}::${candidate.key}`, verdict);
        }
      }

      return results;
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(`[validator] Tentativa ${attempt} falhou:`, errMsg);
      // Do not waste time retrying permanent auth/key errors
      if (
        errMsg.includes('403') ||
        errMsg.includes('PERMISSION_DENIED') ||
        errMsg.includes('API_KEY_INVALID') ||
        errMsg.includes('não configurada')
      ) {
        break;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    throw new Error(
      'A chave GEMINI_API_KEY é inválida ou sem permissão. Confira a variável nas configurações do servidor.',
    );
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    throw new Error(
      'Limite momentâneo de buscas atingido. Aguarde alguns segundos e toque em tentar novamente.',
    );
  }
  throw new Error(`Não foi possível validar na internet agora (${msg}).`);
}

/**
 * Validates deduplicated answers for a round using live Google Search grounding.
 * Pre-rejects empty answers and answers not starting with the round letter immediately,
 * and serves previously verified words from an in-memory cache in 0ms.
 */
export async function validateRoundAnswersWithWeb(
  letter: string,
  candidates: Array<{ categoryId: string; rawAnswer: string }>,
): Promise<Map<string, VerdictResult>> {
  const results = new Map<string, VerdictResult>();
  const toSearchMap = new Map<string, CandidateAnswer>();
  const upperLetter = letter.toUpperCase();

  for (const item of candidates) {
    const raw = item.rawAnswer.trim();
    const norm = normalizeWord(raw);
    const key = `${item.categoryId}::${norm}`;

    if (results.has(key) || toSearchMap.has(key)) continue;

    if (!norm) {
      results.set(key, {
        key,
        valid: false,
        reason: 'Resposta em branco.',
        sources: [],
      });
      continue;
    }

    if (norm.length < 2) {
      results.set(key, {
        key,
        valid: false,
        reason: 'Resposta curta demais.',
        sources: [],
      });
      continue;
    }

    if (!startsWithRoundLetter(raw, upperLetter)) {
      results.set(key, {
        key,
        valid: false,
        reason: `Não começa com a letra ${upperLetter}.`,
        sources: [],
      });
      continue;
    }

    const cached = verdictCache.get(`${upperLetter}::${key}`);
    if (cached) {
      results.set(key, cached);
      continue;
    }

    toSearchMap.set(key, {
      key,
      categoryId: item.categoryId,
      categoryLabel: getCategoryLabel(item.categoryId),
      rawAnswer: raw,
      normalizedAnswer: norm,
    });
  }

  const toSearch = Array.from(toSearchMap.values());
  if (toSearch.length === 0) {
    return results;
  }

  // Up to 10 answers per single grounded search call minimizes latency & avoids rate limits.
  const chunkSize = 10;
  const chunks: CandidateAnswer[][] = [];
  for (let i = 0; i < toSearch.length; i += chunkSize) {
    chunks.push(toSearch.slice(i, i + chunkSize));
  }

  const chunkResults = await Promise.all(
    chunks.map((chunk) => verifyBatchWithSearch(upperLetter, chunk)),
  );
  for (const map of chunkResults) {
    for (const [k, v] of map.entries()) {
      results.set(k, v);
    }
  }

  return results;
}
