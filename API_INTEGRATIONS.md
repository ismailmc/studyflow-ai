# StudyFlow — API & AI Integrations Reference

This document details every server-side API route, authentication/rate-limiting contract, `@google/genai` integration, `pgvector` RAG RPC, and the client voice provider fallback chain in StudyFlow.

---

## 1. Security, Validation & Rate Limiting Architecture

All mutating and AI-backed API routes enforce a consistent defense-in-depth pipeline:

1. **Authentication (`supabase.auth.getUser()`)**
   - Every private/mutating route creates a server Supabase client via `createClient()` (`@/lib/supabase/server`) and verifies the caller with `supabase.auth.getUser()`.
   - Unauthenticated requests receive `401 UNAUTHORIZED`.
   - All database queries and Storage paths are scoped to `user.id` (never trusting client-supplied `userId`).

2. **Sliding-Window Rate Limiting (`@/lib/ai/rate-limit`)**
   - Keyed by authenticated `user:<userId>` (with reverse-proxy IP fallback `resolveRateLimitKey`).
   - Enforced via `checkGuidanceRateLimit(key, { maxRequests, windowMs })`.
   - Every response includes `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers (`buildRateLimitHeaders`).
   - Exceeded limits return `429 RATE_LIMITED` with `Retry-After` (in seconds) and `Cache-Control: no-store`.

3. **Strict Input Validation (`zod`)**
   - Every `POST` JSON route validates its payload using `zod` schemas (`safeParse`), returning `400 BAD_REQUEST` with structured `error.issues` (`{ path, message }[]`) on invalid input.

4. **Server-Only Secrets**
   - `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are read strictly on the server (`runtime = 'nodejs'`) and are never prefixed with `NEXT_PUBLIC_` or exposed in client bundles.

---

## 2. API Endpoints

### 2.1 `POST /api/ai/guidance`
Generates anti-spoiler Socratic study guidance, formula fixes, and time-budget nudges.

- **Source:** `app/api/ai/guidance/route.ts`
- **Auth:** Required (`401` if unauthenticated when Supabase is configured)
- **Rate Limit:** `20` requests / `60s` per user
- **Request Body (`zod` validated):**
  - `sessionId` (`string`, required; UUID when `persistMessages !== false`)
  - `questionId` (`string | null`, optional UUID)
  - `questionText` (`string | null`, optional; required if `spokenOrTypedReasoning` is empty, max `12000`)
  - `spokenOrTypedReasoning` (`string | null`, optional; required if `questionText` is empty, max `16000`)
  - `questionType` (`'text' | 'image' | 'mcq' | 'document_excerpt' | 'voice'`, optional)
  - `mcqOptions` (`Array<{ id, label, text }> | null`, optional)
  - `studentAnswer` (`string | null`, optional)
  - `subjectName`, `topicName`, `educationLevel`, `boardOrExam`, `thinkingLanguage` (optional strings)
  - `thinkingMode` (`'cohesive' | 'deep_think_aloud' | 'creative_ideation' | 'solo_focus'`, required)
  - `explanationStyle` (`'simple' | 'step_by_step' | 'exam_shortcut' | 'first_principles' | 'option_elimination' | 'similar_question'`, required)
  - `timeSpentSeconds`, `timeBudgetSeconds` (`number >= 0`, optional)
  - `previousAttempts`, `priorHints`, `conversationHistory`, `explicitFullExplanationRequested`, `persistMessages` (optional)
- **Response (`200 OK`):**
  ```json
  {
    "ok": true,
    "guidance": {
      "content": "...",
      "messageType": "ai_hint | ai_nudge | ai_explanation | formula_fix",
      "interactionSignal": "nudge | check_in | hint | praise | explanation",
      "detectedMisconception": null,
      "keyFormulaLatex": null,
      "followUpPrompt": "...",
      "formulaFixes": [],
      "shouldIntervene": true,
      "timeBudgetAdvisory": null,
      "savedMessageId": "uuid | null"
    },
    "rateLimit": { "remaining": 19, "resetAt": "ISO-8601" }
  }
  ```
- **Errors:** `400 BAD_REQUEST`, `401 UNAUTHORIZED`, `429 RATE_LIMITED`, `503 AI_UNCONFIGURED`, `502 UPSTREAM_ERROR`

---

### 2.2 `POST /api/ai/takeaway`
Drafts a structured `study_notes` record and categorizes any error into one of the 7 official `mistake_records` categories from a real study session.

- **Source:** `app/api/ai/takeaway/route.ts`
- **Auth:** Required (`401`)
- **Rate Limit:** `15` requests / `60s` per user
- **Request Body (`zod` validated):**
  - `sessionId` (`string` UUID, required — verified against `study_sessions.user_id = user.id`)
  - `questionId` (`string | null` UUID, optional)
  - `saveToDatabase` (`boolean`, optional, default `true`)
  - Optional context overrides: `originalQuestion`, `studentAttempt`, `reasoningTranscript`, `aiHints`, `subjectId` (UUID), `topicId` (UUID), `subjectName`, `topicName`
- **Response (`200 OK`):** Returns drafted structured note (`title`, `subject`, `topic`, `original_question`, `my_mistake`, `why_i_made_the_mistake`, `correct_concept`, `important_formula`, `what_to_remember`, `revision_question`, `tags`), mistake classification (`has_mistake`, `mistake_category`, `what_went_wrong`, `root_cause`, `correct_approach`), and persisted IDs when `saveToDatabase !== false`.
- **Errors:** `400 BAD_REQUEST`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `503 AI_UNCONFIGURED`

---

### 2.3 `POST /api/ai/evaluate-flashcard`
Evaluates a student's spoken or typed active-recall answer against a flashcard's expected answer and recommends an SM-2 rating.

- **Source:** `app/api/ai/evaluate-flashcard/route.ts`
- **Auth:** Required (`401` when Supabase is configured)
- **Rate Limit:** `30` requests / `60s` per user
- **Request Body (`zod` validated):**
  - `flashcardId` (`string` UUID, optional)
  - `front` (`string`, required, 1–4000 chars)
  - `back` (`string`, required, 1–4000 chars)
  - `studentAnswer` (`string`, required, 1–4000 chars)
  - `responseMode` (`'voice' | 'text' | 'self_rated'`, optional, default `'text'`)
  - `timeTakenSeconds` (`number | null`, optional, 0–3600)
- **Response (`200 OK`):**
  ```json
  {
    "ok": true,
    "evaluation": {
      "isCorrect": true,
      "scorePercent": 88,
      "suggestedRating": "good",
      "feedback": "...",
      "missingConcepts": [],
      "detailedExplanation": "..."
    }
  }
  ```
- **Errors:** `400 BAD_REQUEST`, `401 UNAUTHORIZED`, `429 RATE_LIMITED`, `503 AI_UNCONFIGURED`, `502 AI_UPSTREAM_ERROR`

---

### 2.4 `POST /api/flashcards/generate`
Generates 1–5 active-recall flashcards from an owned `study_notes` record or custom study text, using `@google/genai` with a deterministic fallback if `GEMINI_API_KEY` is unconfigured.

- **Source:** `app/api/flashcards/generate/route.ts`
- **Auth:** Required (`401`)
- **Rate Limit:** `20` requests / `60s` per user
- **Request Body (`zod` validated):**
  - `sourceType` (`'note' | 'text'`, required)
  - `noteId` (`string` UUID, required when `sourceType === 'note'`)
  - `customText` (`string`, required >= 10 chars when `sourceType === 'text'`, max `16000`)
  - `subjectId`, `topicId` (`string | null` UUID, optional)
  - `count` (`number`, optional, 1–5, default `3`)
- **Response (`200 OK`):** `{ ok: true, usedAi: boolean, count: number, flashcards: Flashcard[] }`
- **Errors:** `400 BAD_REQUEST`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `503 SUPABASE_UNCONFIGURED`

---

### 2.5 `POST /api/documents/upload`
Uploads a study document (`PDF`, `DOCX`, `PPTX`, `TXT`, `PNG`, `JPEG`, `WEBP`, max 25 MB) to the private `study-documents` bucket under `${user.id}/documents/...`, extracts text/pages in pure JS (with Gemini Vision OCR fallback for images and scanned PDFs), chunks content, generates 768-d embeddings, and stores `study_documents` + `document_chunks`.

- **Source:** `app/api/documents/upload/route.ts`
- **Auth:** Required (`401`)
- **Rate Limit:** `15` requests / `60s` per user (`429` with `Retry-After`)
- **Request Body:** `multipart/form-data` with `file` (`File`, <= 25 MB), optional `title`, `subjectId` (UUID), `topicId` (UUID)
- **Response (`201 Created`):** `{ document, chunkCount, embeddedCount, warning? }`
- **Errors:** `400 BAD_REQUEST`, `401 UNAUTHORIZED`, `422 UNPROCESSABLE_ENTITY`, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`, `503 SUPABASE_UNCONFIGURED`

---

### 2.6 `POST /api/documents/chat`
Citation-backed RAG document assistant supporting Q&A, summarization, topic explanation, formula extraction, practice questions, flashcard generation, and revision note drafting.

- **Source:** `app/api/documents/chat/route.ts`
- **Auth:** Required (`401`)
- **Rate Limit:** `20` requests / `60s` per user
- **Request Body (`zod` validated):**
  - `action` (`'qa' | 'summarize' | 'explain_topic' | 'extract_formulas' | 'practice_questions' | 'generate_flashcards' | 'revision_notes'` and aliases, required)
  - `documentId` (`string | null` UUID, optional — verified against `study_documents.user_id = user.id`)
  - `query` / `prompt` (`string`, required for `qa` and `explain_topic`, max `8000`)
  - `saveGeneratedItems` / `saveToDb` (`boolean`, optional, default `true`)
  - `subjectId`, `topicId` (`string | null` UUID, optional)
- **Response (`200 OK`):**
  ```json
  {
    "ok": true,
    "supported": true,
    "warning": null,
    "answer": "...",
    "citations": [{ "chunkId": "...", "documentId": "...", "documentTitle": "...", "pageNumber": 2, "chunkIndex": 1, "excerpt": "..." }],
    "action": "qa",
    "generatedFlashcardsCount": 0,
    "generatedFlashcardIds": [],
    "generatedNotesCount": 0,
    "savedNoteId": null,
    "usedFallbackSearch": false
  }
  ```
- **Errors:** `400 BAD_REQUEST`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `503 AI_UNCONFIGURED`

---

### 2.7 `POST /api/live/token`
Mints a single-use, short-lived ephemeral token for browser-to-Gemini Live WebSocket audio streaming without exposing `GEMINI_API_KEY` to the client.

- **Source:** `app/api/live/token/route.ts`
- **Auth:** Required (`401` when Supabase is configured)
- **Rate Limit:** `12` requests / `60s` per user
- **Request Body (`zod` validated):** Empty body or `{ sessionId?: UUID, thinkingLanguage?: string }`
- **Response (`200 OK`):** `{ ok: true, token, model, expiresAt }`
- **Errors:** `400 BAD_REQUEST`, `401 UNAUTHORIZED`, `429 RATE_LIMITED`, `503 LIVE_UNCONFIGURED`, `502 UPSTREAM_TOKEN_ERROR`

---

### 2.8 `GET /api/live/status`
Reports server availability of Gemini Live and optional Wispr Flow configuration.

- **Source:** `app/api/live/status/route.ts`
- **Auth:** Public status check (returns booleans & model name only; no secrets)
- **Response (`200 OK`):** `{ ok: true, geminiLiveAvailable, geminiLiveModel, wisprFlowAvailable, serverTimestamp }`

---

### 2.9 `POST /api/account/delete`
Permanently deletes the authenticated user's uploaded files from `study-documents`, cascades profile/study data deletion across all user tables, removes the `auth.users` account (when `SUPABASE_SERVICE_ROLE_KEY` is configured), and signs out.

- **Source:** `app/api/account/delete/route.ts`
- **Auth:** Required (`401`)
- **Request Body (`zod` validated):** `{ confirmation: "DELETE MY ACCOUNT" }`
- **Response (`200 OK`):** `{ success: true, authDeleted: boolean, message: string, storageWarnings?: string[] }`
- **Errors:** `400 BAD_REQUEST`, `401 UNAUTHORIZED`, `500 INTERNAL_ERROR`, `503 SUPABASE_UNCONFIGURED`

---

## 3. `@google/genai` SDK & Ephemeral Token Architecture

- **Standard Reasoning / JSON Structured Output:** Uses `GoogleGenAI` from `@google/genai` with `process.env.GEMINI_API_KEY` and `process.env.GEMINI_MODEL || 'gemini-2.5-flash'`.
- **Embeddings:** Uses `gemini-embedding-001` (`outputDimensionality: 768`) in `lib/documents/embeddings.ts` for 768-dimensional `pgvector` indexing.
- **Gemini Live Ephemeral Tokens:** `POST /api/live/token` initializes `new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1alpha' } })` and calls `ai.authTokens.create` with:
  - `uses: 1`
  - `expireTime`: 30 minutes
  - `newSessionExpireTime`: 2 minutes
  - `liveConnectConstraints`: pinned to `GEMINI_LIVE_MODEL` (`gemini-2.5-flash-native-audio-preview-12-2025`), `responseModalities: [Modality.AUDIO]`, `inputAudioTranscription: {}`, `outputAudioTranscription: {}`.

---

## 4. `pgvector` RAG (`match_document_chunks` RPC)

Defined in `supabase/migrations/001_init_studyflow.sql`:

```sql
public.match_document_chunks(
  query_embedding vector(768),
  match_threshold float DEFAULT 0.5,
  match_count int DEFAULT 6,
  filter_document_id uuid DEFAULT NULL
)
```

- **Security:** `SECURITY INVOKER` with `SET search_path = public`, enforcing `auth.uid() IS NOT NULL AND dc.user_id = auth.uid()`.
- **Vector Index:** `HNSW` cosine index (`vector_cosine_ops`) on `document_chunks.embedding`.
- **Fallback Chain in `/api/documents/chat`:** If `query_embedding` cannot be generated or returns 0 matches above `0.38`, `/api/documents/chat` falls back to scoped keyword ILIKE search (or initial chunks for broad summary/formula/flashcard actions) and explicitly sets `supported: false` with an `unsupportedWarning` whenever the retrieved passages lack evidence.

---

## 5. Voice Provider Abstraction & Fallbacks

Implemented in `lib/voice/`:

1. **`GeminiLiveProvider` (`lib/voice/providers/GeminiLiveProvider.ts`)** — Primary real-time bidirectional voice co-pilot using ephemeral tokens from `/api/live/token`, streaming 16 kHz PCM input and playing 24 kHz PCM output via Web Audio `AudioWorklet` (`public/worklets/`), with echo-prevention gating, instant barge-in (`interrupt()`), and real-time `AnalyserNode` SVG acoustic visualization.
2. **`BrowserSpeechProvider` (`lib/voice/providers/BrowserSpeechProvider.ts`)** — Automatic fallback using Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) + `speechSynthesis` paired with `POST /api/ai/guidance` when Gemini Live is unavailable or disconnected.
3. **`ManualTextProvider` (`lib/voice/providers/ManualTextProvider.ts`)** — Always-available text reasoning fallback routed through `POST /api/ai/guidance` when microphone permissions are denied or speech APIs are unsupported.
