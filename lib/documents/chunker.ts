import type { DocumentChunkCandidate, ExtractedPage } from './types'

export interface ChunkerOptions {
  targetChars?: number
  maxChars?: number
  overlapChars?: number
}

const DEFAULT_TARGET_CHARS = 1000
const DEFAULT_MAX_CHARS = 1200
const DEFAULT_OVERLAP_CHARS = 180

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4))
}

function splitLongSegment(segment: string, maxChars: number): string[] {
  if (segment.length <= maxChars) return [segment]

  // Split by sentence boundaries first
  const sentences = segment.split(/(?<=[.!?])\s+/)
  const pieces: string[] = []
  let current = ''

  for (const sentence of sentences) {
    const trimmed = sentence.trim()
    if (!trimmed) continue

    if (trimmed.length > maxChars) {
      if (current) {
        pieces.push(current.trim())
        current = ''
      }
      // Hard wrap very long single sentences at word boundaries
      let cursor = 0
      while (cursor < trimmed.length) {
        let end = Math.min(cursor + maxChars, trimmed.length)
        if (end < trimmed.length) {
          const lastSpace = trimmed.lastIndexOf(' ', end)
          if (lastSpace > cursor + Math.floor(maxChars * 0.5)) {
            end = lastSpace
          }
        }
        pieces.push(trimmed.slice(cursor, end).trim())
        cursor = end
      }
      continue
    }

    if (current && current.length + trimmed.length + 1 > maxChars) {
      pieces.push(current.trim())
      current = trimmed
    } else {
      current = current ? `${current} ${trimmed}` : trimmed
    }
  }

  if (current.trim()) {
    pieces.push(current.trim())
  }

  return pieces
}

function getOverlapSuffix(text: string, overlapChars: number): string {
  if (overlapChars <= 0 || text.length <= overlapChars) return text
  const slice = text.slice(text.length - overlapChars)
  const firstSpace = slice.indexOf(' ')
  if (firstSpace > 0 && firstSpace < slice.length - 10) {
    return slice.slice(firstSpace + 1).trim()
  }
  return slice.trim()
}

/**
 * Splits extracted pages into overlapping semantic chunks (~900-1200 chars, ~180 char overlap),
 * preserving pageNumber, sequential chunkIndex, tokenCount estimate, and metadata.
 */
export function chunkExtractedPages(
  pages: ExtractedPage[],
  options: ChunkerOptions = {}
): DocumentChunkCandidate[] {
  const targetChars = options.targetChars ?? DEFAULT_TARGET_CHARS
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS
  const overlapChars = options.overlapChars ?? DEFAULT_OVERLAP_CHARS

  const chunks: DocumentChunkCandidate[] = []
  let chunkIndex = 0

  for (const page of pages) {
    const pageText = page.text.trim()
    if (!pageText) continue

    const rawParagraphs = pageText.split(/\n{2,}/)
    const segments: string[] = []
    for (const para of rawParagraphs) {
      const cleaned = para.trim()
      if (!cleaned) continue
      segments.push(...splitLongSegment(cleaned, maxChars))
    }

    let current = ''

    for (const seg of segments) {
      if (!current) {
        current = seg
        continue
      }

      if (
        current.length + seg.length + 2 <= maxChars &&
        (current.length < targetChars || seg.length < 180)
      ) {
        current = `${current}\n\n${seg}`
      } else {
        const finalized = current.trim()
        chunks.push({
          chunkIndex: chunkIndex++,
          pageNumber: page.pageNumber,
          content: finalized,
          tokenCount: estimateTokens(finalized),
          metadata: {
            charCount: finalized.length,
            sourcePage: page.pageNumber,
          },
        })

        const overlap = getOverlapSuffix(finalized, overlapChars)
        current =
          overlap && overlap.length + seg.length + 2 <= maxChars
            ? `${overlap}\n\n${seg}`
            : seg
      }
    }

    if (current.trim()) {
      const finalized = current.trim()
      chunks.push({
        chunkIndex: chunkIndex++,
        pageNumber: page.pageNumber,
        content: finalized,
        tokenCount: estimateTokens(finalized),
        metadata: {
          charCount: finalized.length,
          sourcePage: page.pageNumber,
        },
      })
    }
  }

  return chunks
}
