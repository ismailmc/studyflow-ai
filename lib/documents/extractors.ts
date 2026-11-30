import { GoogleGenAI } from '@google/genai'
import type { DocumentFileType } from '@/types/database'
import type { ExtractedPage } from './types'

const VISION_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash'
const VIRTUAL_PAGE_CHAR_LIMIT = 2500

export interface ExtractionResult {
  pages: ExtractedPage[]
  pageCount: number
  warning?: string
}

function normalizeText(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function decodeXmlEntities(xmlText: string): string {
  return xmlText
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const num = Number.parseInt(code, 10)
      return Number.isFinite(num) ? String.fromCodePoint(num) : ''
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const num = Number.parseInt(hex, 16)
      return Number.isFinite(num) ? String.fromCodePoint(num) : ''
    })
}

function splitIntoLogicalPages(
  rawText: string,
  maxCharsPerPage = VIRTUAL_PAGE_CHAR_LIMIT
): ExtractedPage[] {
  const cleaned = normalizeText(rawText)
  if (!cleaned) return []

  const paragraphs = cleaned.split(/\n{2,}/)
  const pages: ExtractedPage[] = []
  let current = ''
  let pageNumber = 1

  for (const para of paragraphs) {
    const trimmed = para.trim()
    if (!trimmed) continue

    if (current && current.length + trimmed.length + 2 > maxCharsPerPage) {
      pages.push({ pageNumber, text: current.trim() })
      pageNumber++
      current = trimmed
    } else {
      current = current ? `${current}\n\n${trimmed}` : trimmed
    }
  }

  if (current.trim()) {
    pages.push({ pageNumber, text: current.trim() })
  }

  return pages
}

async function extractWithGeminiVision(
  buffer: Buffer,
  mimeType: string,
  instruction: string
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured; cannot run multimodal OCR extraction.'
    )
  }

  const ai = new GoogleGenAI({ apiKey })
  const response = await ai.models.generateContent({
    model: VISION_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType,
              data: buffer.toString('base64'),
            },
          },
          { text: instruction },
        ],
      },
    ],
  })

  return normalizeText(response.text || '')
}

async function extractPdfPages(buffer: Buffer): Promise<ExtractionResult> {
  const { PDFParse } = await import('pdf-parse')
  const parser = new PDFParse({ data: new Uint8Array(buffer) })

  try {
    const textResult = await parser.getText()
    const pageCount = Math.max(
      textResult.total || 0,
      textResult.pages?.length || 0,
      1
    )

    const pages: ExtractedPage[] = (textResult.pages || [])
      .map((page) => ({
        pageNumber: page.num,
        text: normalizeText(page.text || ''),
      }))
      .filter((page) => page.text.length > 0)

    const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0)

    if (totalChars >= 40) {
      return { pages, pageCount }
    }

    // Fallback for scanned PDFs when GEMINI_API_KEY is available
    if (process.env.GEMINI_API_KEY?.trim()) {
      const visionText = await extractWithGeminiVision(
        buffer,
        'application/pdf',
        'Extract all readable text, headings, formulas (in LaTeX $...$ or $$...$$), and diagram labels from this PDF. Prefix each page with "--- PAGE N ---" where N is the 1-based page number.'
      )

      if (visionText) {
        const pageBlocks = visionText.split(/---\s*PAGE\s+(\d+)\s*---/i)
        const ocrPages: ExtractedPage[] = []

        if (pageBlocks.length > 1) {
          for (let i = 1; i < pageBlocks.length; i += 2) {
            const pNum = Number.parseInt(pageBlocks[i], 10) || ocrPages.length + 1
            const pText = normalizeText(pageBlocks[i + 1] || '')
            if (pText) {
              ocrPages.push({ pageNumber: pNum, text: pText })
            }
          }
        } else {
          ocrPages.push({ pageNumber: 1, text: visionText })
        }

        if (ocrPages.length > 0) {
          return {
            pages: ocrPages,
            pageCount: Math.max(pageCount, ocrPages.length),
            warning: 'Extracted via Gemini Vision OCR for scanned PDF.',
          }
        }
      }
    }

    return {
      pages,
      pageCount,
      warning:
        pages.length === 0
          ? 'No selectable text found in PDF. If this is a scanned PDF, configure GEMINI_API_KEY for Vision OCR.'
          : undefined,
    }
  } finally {
    await parser.destroy().catch(() => {})
  }
}

async function extractDocxPages(buffer: Buffer): Promise<ExtractionResult> {
  const mammoth = await import('mammoth')
  const result = await mammoth.extractRawText({ buffer })
  const pages = splitIntoLogicalPages(result.value || '')
  return {
    pages,
    pageCount: Math.max(pages.length, 1),
  }
}

async function extractPptxPages(buffer: Buffer): Promise<ExtractionResult> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(buffer)

  const slideEntries: Array<{ slideNumber: number; path: string }> = []
  const slidePattern = /^ppt\/slides\/slide(\d+)\.xml$/i

  for (const path of Object.keys(zip.files)) {
    const match = path.match(slidePattern)
    if (match) {
      slideEntries.push({
        slideNumber: Number.parseInt(match[1], 10),
        path,
      })
    }
  }

  slideEntries.sort((a, b) => a.slideNumber - b.slideNumber)

  const pages: ExtractedPage[] = []
  for (const entry of slideEntries) {
    const file = zip.file(entry.path)
    if (!file) continue
    const xml = await file.async('string')

    // Extract text runs inside <a:t>...</a:t> while preserving paragraph breaks on </a:p>
    const withParagraphBreaks = xml.replace(/<\/a:p>/gi, '\n')
    const matches = withParagraphBreaks.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi)
    const parts: string[] = []
    for (const m of matches) {
      const decoded = decodeXmlEntities(m[1] || '').trim()
      if (decoded) parts.push(decoded)
    }

    const slideText = normalizeText(parts.join(' '))
    if (slideText) {
      pages.push({
        pageNumber: entry.slideNumber,
        text: slideText,
      })
    }
  }

  return {
    pages,
    pageCount: Math.max(slideEntries.length, pages.length, 1),
  }
}

async function extractTxtPages(buffer: Buffer): Promise<ExtractionResult> {
  const raw = buffer.toString('utf8')
  const pages = splitIntoLogicalPages(raw)
  return {
    pages,
    pageCount: Math.max(pages.length, 1),
  }
}

async function extractImagePages(
  buffer: Buffer,
  mimeType: string
): Promise<ExtractionResult> {
  const extracted = await extractWithGeminiVision(
    buffer,
    mimeType,
    'Transcribe all visible text, handwritten notes, headings, and tables from this study image. Format mathematical equations using LaTeX ($...$ or $$...$$), and briefly describe any diagrams or graphs so a student can search and study from them.'
  )

  const pages = extracted ? [{ pageNumber: 1, text: extracted }] : []
  return {
    pages,
    pageCount: 1,
  }
}

export async function extractPagesFromDocument(
  buffer: Buffer,
  fileType: DocumentFileType,
  mimeType: string
): Promise<ExtractionResult> {
  switch (fileType) {
    case 'pdf':
      return extractPdfPages(buffer)
    case 'docx':
      return extractDocxPages(buffer)
    case 'pptx':
      return extractPptxPages(buffer)
    case 'txt':
      return extractTxtPages(buffer)
    case 'image':
      return extractImagePages(buffer, mimeType)
    default:
      throw new Error(`Unsupported document file type: ${String(fileType)}`)
  }
}
