import { GoogleGenAI } from '@google/genai'

export const GEMINI_EMBEDDING_DIMENSION = 768

const PRIMARY_EMBEDDING_MODEL =
  process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001'
const FALLBACK_EMBEDDING_MODEL = 'text-embedding-004'

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null
  return new GoogleGenAI({ apiKey })
}

async function embedWithModel(
  ai: GoogleGenAI,
  model: string,
  text: string
): Promise<number[] | null> {
  const response = await ai.models.embedContent({
    model,
    contents: text,
    config: {
      outputDimensionality: GEMINI_EMBEDDING_DIMENSION,
    },
  })

  const values = response.embeddings?.[0]?.values
  if (!Array.isArray(values) || values.length === 0) {
    return null
  }

  if (values.length === GEMINI_EMBEDDING_DIMENSION) {
    return values
  }

  if (values.length > GEMINI_EMBEDDING_DIMENSION) {
    return values.slice(0, GEMINI_EMBEDDING_DIMENSION)
  }

  return null
}

/**
 * Generates a 768-dimensional embedding vector using @google/genai.
 * Returns null if GEMINI_API_KEY is not configured or embedding generation fails.
 */
export async function generateEmbedding768(
  text: string
): Promise<number[] | null> {
  const cleaned = text.trim()
  if (!cleaned) return null

  const ai = getGeminiClient()
  if (!ai) return null

  try {
    const primary = await embedWithModel(ai, PRIMARY_EMBEDDING_MODEL, cleaned)
    if (primary) return primary
  } catch (err) {
    console.warn(
      `[embeddings] Primary model ${PRIMARY_EMBEDDING_MODEL} failed, trying fallback ${FALLBACK_EMBEDDING_MODEL}:`,
      err instanceof Error ? err.message : String(err)
    )
  }

  if (PRIMARY_EMBEDDING_MODEL !== FALLBACK_EMBEDDING_MODEL) {
    try {
      const fallback = await embedWithModel(ai, FALLBACK_EMBEDDING_MODEL, cleaned)
      if (fallback) return fallback
    } catch (err) {
      console.warn(
        `[embeddings] Fallback model ${FALLBACK_EMBEDDING_MODEL} failed:`,
        err instanceof Error ? err.message : String(err)
      )
    }
  }

  return null
}

/**
 * Generates 768-d embeddings for an array of texts with bounded concurrency.
 */
export async function generateEmbeddingsBatch(
  texts: string[],
  concurrency = 4
): Promise<(number[] | null)[]> {
  if (texts.length === 0) return []

  const ai = getGeminiClient()
  if (!ai) {
    return texts.map(() => null)
  }

  const results: (number[] | null)[] = new Array(texts.length).fill(null)
  let nextIndex = 0

  async function worker() {
    while (nextIndex < texts.length) {
      const current = nextIndex++
      const text = texts[current]
      if (!text || !text.trim()) {
        results[current] = null
        continue
      }
      results[current] = await generateEmbedding768(text)
    }
  }

  const workerCount = Math.min(concurrency, texts.length)
  await Promise.all(Array.from({ length: workerCount }, () => worker()))

  return results
}

/**
 * Formats a numeric vector as a pgvector literal string: "[0.1,0.2,...]".
 */
export function formatPgVectorLiteral(vec: number[]): string {
  return `[${vec.map((n) => (Number.isFinite(n) ? n : 0)).join(',')}]`
}
