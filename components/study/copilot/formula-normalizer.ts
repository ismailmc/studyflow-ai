import type { FormulaFixSuggestion } from '@/lib/ai/types'
import type { Json } from '@/types/database'

export interface CopilotFormulaFix extends FormulaFixSuggestion {
  applied?: boolean
  source?: 'local' | 'ai' | 'manual'
}

interface MathSpanRange {
  start: number
  end: number
}

/**
 * Finds existing LaTeX spans (`$$...$$`, `$...$`, `\(...\)`, `\[...\]`) so local
 * spoken-phrase detectors and replacements never corrupt already-formatted math.
 */
function findMathSpans(text: string): MathSpanRange[] {
  const spans: MathSpanRange[] = []
  let i = 0

  while (i < text.length) {
    if (text[i] === '\\' && text[i + 1] === '$') {
      i += 2
      continue
    }

    if (text.startsWith('$$', i)) {
      const end = text.indexOf('$$', i + 2)
      if (end !== -1) {
        spans.push({ start: i, end: end + 2 })
        i = end + 2
        continue
      }
    }

    if (text.startsWith('\\[', i)) {
      const end = text.indexOf('\\]', i + 2)
      if (end !== -1) {
        spans.push({ start: i, end: end + 2 })
        i = end + 2
        continue
      }
    }

    if (text.startsWith('\\(', i)) {
      const end = text.indexOf('\\)', i + 2)
      if (end !== -1) {
        spans.push({ start: i, end: end + 2 })
        i = end + 2
        continue
      }
    }

    if (text[i] === '$') {
      const end = text.indexOf('$', i + 1)
      if (end !== -1) {
        spans.push({ start: i, end: end + 1 })
        i = end + 1
        continue
      }
    }

    i += 1
  }

  return spans
}

function isRangeInsideMath(
  start: number,
  end: number,
  spans: MathSpanRange[]
): boolean {
  return spans.some((span) => start < span.end && end > span.start)
}

interface SpokenMathRule {
  pattern: RegExp
  buildSuggestion: (match: RegExpExecArray) => CopilotFormulaFix | null
}

const SPOKEN_MATH_RULES: SpokenMathRule[] = [
  {
    pattern: /\b(?:one\s+)?half\s+m\s*r\s+squared\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: '½MR²',
      latex: '\\frac{1}{2}MR^2',
      reason: 'Moment of inertia of a uniform disc/cylinder',
      source: 'local',
    }),
  },
  {
    pattern: /\btwo\s+fifths?\s+m\s*r\s+squared\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: '⅖MR²',
      latex: '\\frac{2}{5}MR^2',
      reason: 'Moment of inertia of a solid sphere',
      source: 'local',
    }),
  },
  {
    pattern: /\b(?:one\s+)?half\s+m\s*v\s+squared\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: '½mv²',
      latex: '\\frac{1}{2}mv^2',
      reason: 'Translational kinetic energy expression',
      source: 'local',
    }),
  },
  {
    pattern: /\bm\s*r\s+squared\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: 'MR²',
      latex: 'MR^2',
      reason: 'Rotational inertia / radius squared notation',
      source: 'local',
    }),
  },
  {
    pattern: /\bpi\s+r\s+squared\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: 'πr²',
      latex: '\\pi r^2',
      reason: 'Area of a circle formula',
      source: 'local',
    }),
  },
  {
    pattern: /\btwo\s+pi\s+r\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: '2πr',
      latex: '2\\pi r',
      reason: 'Circumference formula',
      source: 'local',
    }),
  },
  {
    pattern: /\bm\s+g\s+h\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: 'mgh',
      latex: 'mgh',
      reason: 'Gravitational potential energy',
      source: 'local',
    }),
  },
  {
    pattern: /\bsin(?:e)?\s+theta\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: 'sin θ',
      latex: '\\sin\\theta',
      reason: 'Trigonometric sine of θ',
      source: 'local',
    }),
  },
  {
    pattern: /\bcos(?:ine)?\s+theta\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: 'cos θ',
      latex: '\\cos\\theta',
      reason: 'Trigonometric cosine of θ',
      source: 'local',
    }),
  },
  {
    pattern: /\btan(?:gent)?\s+theta\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: 'tan θ',
      latex: '\\tan\\theta',
      reason: 'Trigonometric tangent of θ',
      source: 'local',
    }),
  },
  {
    pattern: /\b(?:root\s+over|square\s+root(?:\s+of)?)\s+([a-zA-Z0-9]+)\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: `√(${m[1]})`,
      latex: `\\sqrt{${m[1]}}`,
      reason: 'Square root notation',
      source: 'local',
    }),
  },
  {
    pattern: /\b(?:root\s+over|square\s+root)\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: '√()',
      latex: '\\sqrt{}',
      reason: 'Square root radical symbol',
      source: 'local',
    }),
  },
  {
    pattern: /\bdelta\s+([a-zA-Z])\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: `Δ${m[1]}`,
      latex: `\\Delta ${m[1]}`,
      reason: 'Change in variable notation',
      source: 'local',
    }),
  },
  {
    pattern: /\bdelta\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: 'Δ',
      latex: '\\Delta',
      reason: 'Greek uppercase Delta symbol',
      source: 'local',
    }),
  },
  {
    pattern: /\bomega\s+squared\b/gi,
    buildSuggestion: (m) => ({
      original: m[0],
      corrected: 'ω²',
      latex: '\\omega^2',
      reason: 'Angular velocity squared',
      source: 'local',
    }),
  },
  {
    pattern: /\b([a-zA-Z])\s+squared\b/gi,
    buildSuggestion: (m) => {
      const symbol = m[1]
      if (!symbol || symbol.toLowerCase() === 'i') return null
      return {
        original: m[0],
        corrected: `${symbol}²`,
        latex: `${symbol}^2`,
        reason: 'Squared variable exponent',
        source: 'local',
      }
    },
  },
  {
    pattern: /\b([a-zA-Z])\s+cubed\b/gi,
    buildSuggestion: (m) => {
      const symbol = m[1]
      if (!symbol) return null
      return {
        original: m[0],
        corrected: `${symbol}³`,
        latex: `${symbol}^3`,
        reason: 'Cubed variable exponent',
        source: 'local',
      }
    },
  },
]

export function detectLocalFormulaFixes(text: string): CopilotFormulaFix[] {
  if (!text || !text.trim()) {
    return []
  }

  const mathSpans = findMathSpans(text)
  const acceptedRanges: MathSpanRange[] = []
  const seenOriginals = new Set<string>()
  const suggestions: CopilotFormulaFix[] = []

  for (const rule of SPOKEN_MATH_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags)
    let match: RegExpExecArray | null = regex.exec(text)

    while (match !== null) {
      const start = match.index
      const end = start + match[0].length

      const overlapsMath = isRangeInsideMath(start, end, mathSpans)
      const overlapsAccepted = isRangeInsideMath(start, end, acceptedRanges)

      if (!overlapsMath && !overlapsAccepted) {
        const built = rule.buildSuggestion(match)
        if (built) {
          const normalizedKey = built.original.trim().toLowerCase()
          if (!seenOriginals.has(normalizedKey)) {
            seenOriginals.add(normalizedKey)
            suggestions.push(built)
          }
          acceptedRanges.push({ start, end })
        }
      }

      if (match[0].length === 0) {
        regex.lastIndex += 1
      }
      match = regex.exec(text)
    }
  }

  return suggestions
}

export function parseStoredFormulaFixes(
  raw: Json | null | undefined
): CopilotFormulaFix[] {
  if (!raw || !Array.isArray(raw)) {
    return []
  }

  const fixes: CopilotFormulaFix[] = []
  for (const item of raw) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const rec = item as Record<string, Json | undefined>
      const original = typeof rec.original === 'string' ? rec.original.trim() : ''
      const corrected =
        typeof rec.corrected === 'string' ? rec.corrected.trim() : ''
      const latex =
        typeof rec.latex === 'string' && rec.latex.trim().length > 0
          ? rec.latex.trim()
          : undefined
      const reason =
        typeof rec.reason === 'string' && rec.reason.trim().length > 0
          ? rec.reason.trim()
          : undefined
      const applied = typeof rec.applied === 'boolean' ? rec.applied : undefined
      const source =
        rec.source === 'local' || rec.source === 'ai' || rec.source === 'manual'
          ? rec.source
          : undefined

      if (original && (corrected || latex)) {
        fixes.push({
          original,
          corrected: corrected || latex || original,
          latex,
          reason,
          applied,
          source,
        })
      }
    }
  }

  return fixes
}

export function serializeFormulaFixes(fixes: CopilotFormulaFix[]): Json {
  return fixes.map((fix) => ({
    original: fix.original,
    corrected: fix.corrected,
    latex: fix.latex ?? null,
    reason: fix.reason ?? null,
    applied: Boolean(fix.applied),
    source: fix.source ?? 'local',
  }))
}

export function mergeFormulaFixes(
  currentText: string,
  storedFixes: CopilotFormulaFix[],
  aiFixes: FormulaFixSuggestion[] = []
): CopilotFormulaFix[] {
  const localFixes = detectLocalFormulaFixes(currentText)
  const merged = new Map<string, CopilotFormulaFix>()

  for (const fix of storedFixes) {
    const key = fix.original.trim().toLowerCase()
    if (key) {
      merged.set(key, { ...fix })
    }
  }

  for (const aiFix of aiFixes) {
    const key = aiFix.original.trim().toLowerCase()
    if (!key) continue
    const existing = merged.get(key)
    merged.set(key, {
      original: aiFix.original.trim(),
      corrected: aiFix.corrected.trim(),
      latex: aiFix.latex?.trim() || existing?.latex,
      reason: aiFix.reason?.trim() || existing?.reason,
      applied: existing?.applied ?? false,
      source: 'ai',
    })
  }

  for (const localFix of localFixes) {
    const key = localFix.original.trim().toLowerCase()
    if (!key) continue
    if (!merged.has(key)) {
      merged.set(key, localFix)
    }
  }

  return Array.from(merged.values())
}

export function formatFixLatexToken(fix: CopilotFormulaFix): string {
  if (fix.latex && fix.latex.trim().length > 0) {
    const clean = fix.latex.trim()
    if (
      (clean.startsWith('$') && clean.endsWith('$')) ||
      (clean.startsWith('\\(') && clean.endsWith('\\)'))
    ) {
      return clean
    }
    return `$${clean}$`
  }
  return fix.corrected
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function containsUnappliedPhrase(
  currentText: string,
  phrase: string
): boolean {
  if (!currentText || !phrase.trim()) return false
  const mathSpans = findMathSpans(currentText)
  const escaped = escapeRegExp(phrase.trim())
  const boundaryPrefix = /^\w/.test(phrase.trim()) ? '\\b' : ''
  const boundarySuffix = /\w$/.test(phrase.trim()) ? '\\b' : ''
  const regex = new RegExp(`${boundaryPrefix}${escaped}${boundarySuffix}`, 'gi')

  let match = regex.exec(currentText)
  while (match !== null) {
    const start = match.index
    const end = start + match[0].length
    if (!isRangeInsideMath(start, end, mathSpans)) {
      return true
    }
    if (match[0].length === 0) regex.lastIndex += 1
    match = regex.exec(currentText)
  }
  return false
}

/**
 * Replaces a spoken math phrase outside existing `$...$` blocks with clean inline LaTeX
 * (using a function replacer so `$` characters in LaTeX are never interpreted as regex backreferences).
 */
export function applyFormulaFixToText(
  currentText: string,
  fix: CopilotFormulaFix
): string {
  const targetPhrase = fix.original.trim()
  if (!currentText || !targetPhrase) {
    return currentText
  }

  const replacementToken = formatFixLatexToken(fix)
  const mathSpans = findMathSpans(currentText)
  const escaped = escapeRegExp(targetPhrase)
  const boundaryPrefix = /^\w/.test(targetPhrase) ? '\\b' : ''
  const boundarySuffix = /\w$/.test(targetPhrase) ? '\\b' : ''
  const regex = new RegExp(`${boundaryPrefix}${escaped}${boundarySuffix}`, 'gi')

  let result = ''
  let lastIndex = 0
  let match = regex.exec(currentText)

  while (match !== null) {
    const start = match.index
    const end = start + match[0].length

    if (!isRangeInsideMath(start, end, mathSpans)) {
      result += currentText.slice(lastIndex, start) + replacementToken
      lastIndex = end
    }

    if (match[0].length === 0) {
      regex.lastIndex += 1
    }
    match = regex.exec(currentText)
  }

  if (lastIndex === 0) {
    return currentText
  }

  result += currentText.slice(lastIndex)
  return result
}
