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

interface WikiHit {
  title: string;
  snippet: string;
  url: string;
}

interface CandidateWithWeb extends CandidateAnswer {
  webHits: WikiHit[];
}

const MAX_CACHE_ENTRIES = 2000;
const WIKI_TIMEOUT_MS = 3500;
const AI_TIMEOUT_MS = 10000;
const WIKI_CONCURRENCY = 8;
const WIKI_USER_AGENT = 'AdedanhaMania/1.0 (https://adedanha-mania.onrender.com)';

const verdictCache = new Map<string, VerdictResult>();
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

function stripHtmlTags(text: string): string {
  return text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

async function searchWikipediaPt(word: string): Promise<WikiHit[]> {
  try {
    const url =
      'https://pt.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=2&srprop=snippet&srsearch=' +
      encodeURIComponent(word);
    const resp = await fetch(url, {
      headers: { 'User-Agent': WIKI_USER_AGENT },
      signal: AbortSignal.timeout(WIKI_TIMEOUT_MS),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    const rawHits = data.query?.search ?? [];
    return rawHits
      .filter((h): h is { title: string; snippet?: string } => Boolean(h.title))
      .map((h) => ({
        title: h.title,
        snippet: stripHtmlTags(h.snippet ?? '').slice(0, 140),
        url: `https://pt.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}`,
      }));
  } catch {
    // Gracefully skip if Wikipedia is temporarily slow or unreachable
    return [];
  }
}

async function fetchWebEvidence(batch: CandidateAnswer[]): Promise<CandidateWithWeb[]> {
  const results: CandidateWithWeb[] = new Array(batch.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < batch.length) {
      const idx = nextIndex++;
      const item = batch[idx];
      const webHits = await searchWikipediaPt(item.rawAnswer);
      results[idx] = { ...item, webHits };
    }
  }

  const workerCount = Math.min(WIKI_CONCURRENCY, batch.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function extractJsonArray(rawText: string): Array<{
  key?: string;
  valid?: boolean;
  reason?: string;
  src?: number;
}> {
  const trimmed = rawText.trim();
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

async function verifyBatch(
  letter: string,
  batch: CandidateAnswer[],
): Promise<Map<string, VerdictResult>> {
  const startedAt = Date.now();
  const ai = getAiClient();

  // Stage 1: Fast parallel live lookup on Portuguese Wikipedia (~200-450ms)
  const withWeb = await fetchWebEvidence(batch);
  const wikiMs = Date.now() - startedAt;

  const listPrompt = withWeb
    .map((item, idx) => {
      const webText =
        item.webHits.length > 0
          ? item.webHits.map((h, hIdx) => `[${hIdx}] ${h.title}: ${h.snippet}`).join(' | ')
          : 'nenhum resultado exato na Wikipédia PT';
      return `${idx + 1}. key="${item.key}" | ${item.categoryLabel} | "${item.rawAnswer}" | web: ${webText}`;
    })
    .join('\n');

  const systemInstruction = `Juiz rigoroso de Adedanha brasileira (letra "${letter}").
Use os trechos da busca na Wikipédia PT + seu conhecimento para julgar se cada resposta:
1) REALMENTE EXISTE (não é inventada ou sem sentido),
2) está escrita corretamente — **ACENTOS (´ ^ ~ \`) SÃO OPCIONAIS, MAS A CEDILHA (ç) É OBRIGATÓRIA**:
   - ACEITE (valid: true) se a palavra estiver correta e faltar apenas acento agudo/circunflexo/til/crase, maiúsculas ou hífen (ex.: "agua", "medico", "pao", "aviao", "sao paulo", "onibus", "ziper", "cafe", "limao", "feijao", "jacare", "leao" são VÁLIDAS).
   - ACEITE (valid: true) se a palavra CONTÉM o caractere "ç" no lugar certo mesmo sem acento (ex.: "açucar", "maça", "coraçao", "onça" JÁ TÊM "ç" e são VÁLIDAS).
   - REJEITE (valid: false) SOMENTE se faltar o caractere "ç" onde a palavra exige cedilha (ex.: "acucar", "maca", "coracao", "onca" NÃO têm "ç" e são INVÁLIDAS) ou se houver erro real de ortografia (letras extras/faltando/trocadas).
3) pertence exatamente à categoria pedida,
4) começa com a letra "${letter}".
Se falhar em QUALQUER critério, marque "valid": false.
Para "src", informe o índice numérico [0] ou [1] SOMENTE se o título/trecho web realmente definir aquela palavra na categoria pedida (ignore filmes, séries, músicas ou livros com o mesmo nome); caso contrário retorne -1.
Para "reason", escreva um motivo curto em português (máx 8 palavras).`;

  const input = `Letra "${letter}". Avalie os itens:\n${listPrompt}`;

  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const aiStart = Date.now();
      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  valid: { type: 'boolean' },
                  reason: { type: 'string' },
                  src: { type: 'integer' },
                },
                required: ['key', 'valid', 'reason', 'src'],
              },
            },
          },
          store: false,
        }),
        AI_TIMEOUT_MS,
        'A validação demorou demais. Tente checar novamente.',
      );

      console.log(
        `[validator] OK em ${Date.now() - startedAt}ms (wiki=${wikiMs}ms, ai=${Date.now() - aiStart}ms, ${batch.length} itens, letra ${letter})`,
      );

      const text = interaction.output_text ?? '';
      if (!text.trim()) {
        throw new Error('A checagem online retornou uma resposta vazia.');
      }

      const items = extractJsonArray(text);
      const results = new Map<string, VerdictResult>();

      for (const candidate of withWeb) {
        const found = items.find((i) => i.key === candidate.key);
        const sources: GroundingSource[] = [];
        if (
          found &&
          typeof found.src === 'number' &&
          found.src >= 0 &&
          found.src < candidate.webHits.length
        ) {
          const hit = candidate.webHits[found.src];
          sources.push({ title: `Wikipédia: ${hit.title}`, url: hit.url });
        }

        const verdict: VerdictResult =
          !found || typeof found.valid !== 'boolean'
            ? {
                key: candidate.key,
                valid: false,
                reason: 'Não foi possível confirmar na busca.',
                sources: [],
              }
            : {
                key: candidate.key,
                valid: found.valid,
                reason:
                  typeof found.reason === 'string' && found.reason.trim()
                    ? found.reason.trim()
                    : found.valid
                      ? 'Confirmado na categoria.'
                      : 'Resposta inválida ou inexistente.',
                sources,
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
      if (
        errMsg.includes('403') ||
        errMsg.includes('PERMISSION_DENIED') ||
        errMsg.includes('API_KEY_INVALID') ||
        errMsg.includes('não configurada')
      ) {
        break;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 350));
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
      'Limite momentâneo de checagens atingido. Aguarde alguns segundos e tente novamente.',
    );
  }
  throw new Error(`Não foi possível validar na internet agora (${msg}).`);
}

/**
 * Validates deduplicated answers for a round using fast parallel Portuguese Wikipedia
 * lookup combined with gemini-3.5-flash-lite structured judging (~1.5-2.5s total).
 * Pre-rejects empty/short answers and wrong starting letters immediately,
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

  const chunkSize = 12;
  const chunks: CandidateAnswer[][] = [];
  for (let i = 0; i < toSearch.length; i += chunkSize) {
    chunks.push(toSearch.slice(i, i + chunkSize));
  }

  const chunkResults = await Promise.all(
    chunks.map((chunk) => verifyBatch(upperLetter, chunk)),
  );
  for (const map of chunkResults) {
    for (const [k, v] of map.entries()) {
      results.set(k, v);
    }
  }

  return results;
}
