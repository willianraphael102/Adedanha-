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
      'Chave de busca online não configurada no servidor. Verifique a configuração em Settings > Secrets.',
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

async function verifyBatchWithSearch(
  letter: string,
  batch: CandidateAnswer[],
): Promise<Map<string, VerdictResult>> {
  const ai = getAiClient();
  const listPrompt = batch
    .map(
      (item, idx) =>
        `${idx + 1}. key="${item.key}" | Categoria: "${item.categoryLabel}" | Resposta: "${item.rawAnswer}"`,
    )
    .join('\n');

  const systemInstruction = `Você é o juiz oficial do jogo brasileiro Adedanha (Stop!).
Sua missão é PESQUISAR NA INTERNET (usando Google Search) para confirmar se cada resposta enviada REALMENTE EXISTE no mundo real e pertence corretamente à categoria clássica pedida, começando com a letra sorteada "${letter}".

Regras de julgamento justas e fiéis à Adedanha brasileira:
- Ignore diferença de maiúsculas/minúsculas e pequenos desvios de acento ou erro leve de digitação desde que seja claramente uma palavra real que começa com "${letter}".
- Rejeite palavras inventadas, aleatórias, xingamentos sem relação, respostas em branco, adjetivos vagos ou coisas que não pertencem à categoria (ex.: "Banana" em Animal = inválida; "Azulzinho inventado" = inválida; "Xablau" em Nome = inválida salvo se comprovado nome registrado/real; em "Nome", aceite prenomes reais de pessoas usados no Brasil ou no mundo).
- Em "Cidade / Estado / País", confirme na web se o lugar existe geograficamente.
- Em "Animal", confirme se a espécie ou nome popular existe na biologia.
- Em "Comida / Fruta", confirme se é alimento, prato, ingrediente ou fruta real.
- Em "Cor", confirme se é cor reconhecida (nome de cor real).
- Em "Profissão", confirme se é ocupação/profissão real.
- Em "Objeto", confirme se é objeto físico real.
- Em "Carro / Marca", confirme se é marca comercial real ou modelo de carro real.
- Justifique cada resposta em português de forma curta e amigável (máximo 12 palavras).

Responda EXCLUSIVAMENTE com um array JSON válido, sem texto antes ou depois, neste formato exato:
[
  { "key": "...", "valid": true, "reason": "Explicação curta em português." }
]
Inclua TODOS os itens enviados usando exatamente a mesma "key".`;

  const input = `Letra da rodada: "${letter}"\n\nRespostas para verificar na internet:\n${listPrompt}`;

  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input,
        system_instruction: systemInstruction,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const text = interaction.output_text ?? '';
      if (!text.trim()) {
        throw new Error('A checagem online retornou uma resposta vazia.');
      }

      const items = extractJsonArray(text);
      const sources = extractCitationSources(interaction);
      const results = new Map<string, VerdictResult>();

      for (const candidate of batch) {
        const found = items.find((i) => i.key === candidate.key);
        if (!found || typeof found.valid !== 'boolean') {
          results.set(candidate.key, {
            key: candidate.key,
            valid: false,
            reason: 'Não foi possível confirmar essa resposta na busca.',
            sources: sources.slice(0, 2),
          });
        } else {
          results.set(candidate.key, {
            key: candidate.key,
            valid: found.valid,
            reason:
              typeof found.reason === 'string' && found.reason.trim()
                ? found.reason.trim()
                : found.valid
                  ? 'Confirmado na busca online.'
                  : 'Não encontrado na categoria.',
            sources: matchSourcesForAnswer(candidate, sources),
          });
        }
      }

      return results;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 750 * attempt));
      }
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    throw new Error(
      'A chave de busca online é inválida ou sem permissão. Verifique em Settings > Secrets.',
    );
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    throw new Error(
      'Limite momentâneo de consultas atingido. Aguarde alguns segundos e tente checar novamente.',
    );
  }
  throw new Error(`Não foi possível validar as respostas na internet agora (${msg}).`);
}

/**
 * Validates deduplicated answers for a round using live Google Search grounding.
 * Pre-rejects empty answers and answers not starting with the round letter immediately.
 */
export async function validateRoundAnswersWithWeb(
  letter: string,
  candidates: Array<{ categoryId: string; rawAnswer: string }>,
): Promise<Map<string, VerdictResult>> {
  const results = new Map<string, VerdictResult>();
  const toSearchMap = new Map<string, CandidateAnswer>();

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

    if (!startsWithRoundLetter(raw, letter)) {
      results.set(key, {
        key,
        valid: false,
        reason: `Não começa com a letra ${letter.toUpperCase()}.`,
        sources: [],
      });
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

  // Batch into chunks of up to 8 answers so search grounding stays sharp and fast.
  const chunkSize = 8;
  const chunks: CandidateAnswer[][] = [];
  for (let i = 0; i < toSearch.length; i += chunkSize) {
    chunks.push(toSearch.slice(i, i + chunkSize));
  }

  const chunkResults = await Promise.all(chunks.map((chunk) => verifyBatchWithSearch(letter, chunk)));
  for (const map of chunkResults) {
    for (const [k, v] of map.entries()) {
      results.set(k, v);
    }
  }

  return results;
}
