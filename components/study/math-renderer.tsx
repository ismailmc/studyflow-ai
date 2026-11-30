'use client'

import React from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { cn } from '@/lib/utils'

export interface MathErrorBoundaryProps {
  children: React.ReactNode
  fallbackText?: string
  className?: string
}

interface MathErrorBoundaryState {
  hasError: boolean
}

export class MathErrorBoundary extends React.Component<
  MathErrorBoundaryProps,
  MathErrorBoundaryState
> {
  constructor(props: MathErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(): MathErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[MathErrorBoundary] Falling back to raw text:', error.message)
    }
  }

  componentDidUpdate(prevProps: MathErrorBoundaryProps) {
    if (
      this.state.hasError &&
      (prevProps.fallbackText !== this.props.fallbackText ||
        prevProps.children !== this.props.children)
    ) {
      this.setState({ hasError: false })
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <code
          className={cn(
            'inline-block whitespace-pre-wrap break-words rounded-md border border-sand bg-parchment/75 px-2 py-0.5 font-mono text-[0.88em] text-roast',
            this.props.className
          )}
        >
          {this.props.fallbackText ?? 'Unable to render mathematical expression'}
        </code>
      )
    }

    return this.props.children
  }
}

export interface MathBlockProps {
  latex?: string
  math?: string
  children?: string
  displayMode?: boolean
  className?: string
}

function stripOuterMathDelimiters(raw: string): {
  expression: string
  inferredDisplay: boolean
} {
  const trimmed = raw.trim()
  if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length >= 4) {
    return { expression: trimmed.slice(2, -2).trim(), inferredDisplay: true }
  }
  if (trimmed.startsWith('\\[') && trimmed.endsWith('\\]') && trimmed.length >= 4) {
    return { expression: trimmed.slice(2, -2).trim(), inferredDisplay: true }
  }
  if (trimmed.startsWith('\\(') && trimmed.endsWith('\\)') && trimmed.length >= 4) {
    return { expression: trimmed.slice(2, -2).trim(), inferredDisplay: false }
  }
  if (
    trimmed.startsWith('$') &&
    trimmed.endsWith('$') &&
    !trimmed.startsWith('$$') &&
    trimmed.length >= 2
  ) {
    return { expression: trimmed.slice(1, -1).trim(), inferredDisplay: false }
  }
  return { expression: trimmed, inferredDisplay: false }
}

function renderLatexSafe(
  expression: string,
  displayMode: boolean
): { ok: true; html: string } | { ok: false } {
  if (!expression.trim() || expression.length > 10_000) {
    return { ok: false }
  }
  try {
    const html = katex.renderToString(expression, {
      displayMode,
      throwOnError: true,
      strict: false,
      trust: false,
      maxSize: 500,
      maxExpand: 1000,
      output: 'htmlAndMathml',
    })
    return { ok: true, html }
  } catch {
    return { ok: false }
  }
}

export function MathBlock({
  latex,
  math,
  children,
  displayMode,
  className,
}: MathBlockProps) {
  const rawInput = latex ?? math ?? (typeof children === 'string' ? children : '')
  if (!rawInput || !rawInput.trim()) {
    return null
  }

  const { expression, inferredDisplay } = stripOuterMathDelimiters(rawInput)
  const isDisplay = displayMode ?? (inferredDisplay || true)
  const rendered = renderLatexSafe(expression, isDisplay)

  return (
    <MathErrorBoundary fallbackText={rawInput} className={className}>
      {rendered.ok ? (
        isDisplay ? (
          <div
            className={cn(
              'my-2 overflow-x-auto py-1 text-espresso [&_.katex-display]:my-1',
              className
            )}
            dangerouslySetInnerHTML={{ __html: rendered.html }}
          />
        ) : (
          <span
            className={cn('inline-block align-middle text-espresso', className)}
            dangerouslySetInnerHTML={{ __html: rendered.html }}
          />
        )
      ) : (
        <code
          className={cn(
            'inline-block whitespace-pre-wrap break-words rounded border border-sand bg-parchment/75 px-1.5 py-0.5 font-mono text-[0.88em] text-roast',
            isDisplay && 'my-1.5 block px-2.5 py-1.5',
            className
          )}
        >
          {rawInput}
        </code>
      )}
    </MathErrorBoundary>
  )
}

type MathSegment =
  | { kind: 'text'; value: string }
  | { kind: 'math'; latex: string; raw: string; displayMode: boolean }

/**
 * Safely tokenizes mixed prose and LaTeX (`$$...$$`, `\[...\]`, `\(...\)`, `$...$`)
 * without crashing on unclosed or malformed delimiters while a student is actively typing.
 */
function tokenizeMixedMath(input: string): MathSegment[] {
  const segments: MathSegment[] = []
  let cursor = 0
  let textBuffer = ''

  const flushText = () => {
    if (textBuffer.length > 0) {
      segments.push({ kind: 'text', value: textBuffer })
      textBuffer = ''
    }
  }

  while (cursor < input.length) {
    // Escaped dollar \$ -> literal $
    if (input[cursor] === '\\' && input[cursor + 1] === '$') {
      textBuffer += '$'
      cursor += 2
      continue
    }

    // Display math: $$...$$
    if (input.startsWith('$$', cursor)) {
      const closeIndex = input.indexOf('$$', cursor + 2)
      if (closeIndex !== -1) {
        const latex = input.slice(cursor + 2, closeIndex)
        if (latex.trim().length > 0) {
          flushText()
          segments.push({
            kind: 'math',
            latex,
            raw: input.slice(cursor, closeIndex + 2),
            displayMode: true,
          })
          cursor = closeIndex + 2
          continue
        }
      }
      // Unclosed $$ while typing: keep as plain text safely
      textBuffer += '$$'
      cursor += 2
      continue
    }

    // Display math: \[...\]
    if (input.startsWith('\\[', cursor)) {
      const closeIndex = input.indexOf('\\]', cursor + 2)
      if (closeIndex !== -1) {
        const latex = input.slice(cursor + 2, closeIndex)
        flushText()
        segments.push({
          kind: 'math',
          latex,
          raw: input.slice(cursor, closeIndex + 2),
          displayMode: true,
        })
        cursor = closeIndex + 2
        continue
      }
      textBuffer += '\\['
      cursor += 2
      continue
    }

    // Inline math: \(...\)
    if (input.startsWith('\\(', cursor)) {
      const closeIndex = input.indexOf('\\)', cursor + 2)
      if (closeIndex !== -1) {
        const latex = input.slice(cursor + 2, closeIndex)
        flushText()
        segments.push({
          kind: 'math',
          latex,
          raw: input.slice(cursor, closeIndex + 2),
          displayMode: false,
        })
        cursor = closeIndex + 2
        continue
      }
      textBuffer += '\\('
      cursor += 2
      continue
    }

    // Inline math: $...$
    if (input[cursor] === '$') {
      // Find closing unescaped single $ on the same paragraph (allow single newlines inside short formulas, prevent runaway across blank lines)
      let search = cursor + 1
      let closeIndex = -1
      while (search < input.length) {
        if (input[search] === '\\' && search + 1 < input.length) {
          search += 2
          continue
        }
        if (input.startsWith('\n\n', search)) {
          break
        }
        if (input[search] === '$') {
          if (input[search + 1] === '$') {
            break
          }
          closeIndex = search
          break
        }
        search += 1
      }

      if (closeIndex !== -1) {
        const candidate = input.slice(cursor + 1, closeIndex)
        // Avoid treating currency spans like "$5 and $10" as LaTeX when both edges look like currency
        const looksLikeCurrencyPair =
          /^\d/.test(candidate) && /\s/.test(candidate) && !/[\\^_{}=+\-*/<>]/.test(candidate)

        if (candidate.trim().length > 0 && !looksLikeCurrencyPair) {
          flushText()
          segments.push({
            kind: 'math',
            latex: candidate,
            raw: input.slice(cursor, closeIndex + 1),
            displayMode: false,
          })
          cursor = closeIndex + 1
          continue
        }
      }

      textBuffer += '$'
      cursor += 1
      continue
    }

    textBuffer += input[cursor]
    cursor += 1
  }

  flushText()
  return segments
}

export interface MathTextProps {
  text: string
  className?: string
}

export function MathText({ text, className }: MathTextProps) {
  if (!text) {
    return null
  }

  const segments = tokenizeMixedMath(text)

  return (
    <MathErrorBoundary fallbackText={text} className={className}>
      <span className={cn('whitespace-pre-wrap break-words', className)}>
        {segments.map((segment, idx) => {
          if (segment.kind === 'text') {
            return <React.Fragment key={idx}>{segment.value}</React.Fragment>
          }

          const rendered = renderLatexSafe(segment.latex, segment.displayMode)
          if (!rendered.ok) {
            return (
              <code
                key={idx}
                className={cn(
                  'rounded border border-sand bg-parchment/75 px-1.5 py-0.5 font-mono text-[0.88em] text-roast',
                  segment.displayMode && 'my-1.5 block px-2.5 py-1.5'
                )}
              >
                {segment.raw}
              </code>
            )
          }

          if (segment.displayMode) {
            return (
              <span
                key={idx}
                className="my-2 block overflow-x-auto py-1 [&_.katex-display]:my-0.5"
                dangerouslySetInnerHTML={{ __html: rendered.html }}
              />
            )
          }

          return (
            <span
              key={idx}
              className="inline align-baseline"
              dangerouslySetInnerHTML={{ __html: rendered.html }}
            />
          )
        })}
      </span>
    </MathErrorBoundary>
  )
}
