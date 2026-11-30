# StudyFlow

**Voice-first, distraction-free Socratic AI study workspace** for students across school boards, competitive exams, and university courses.

StudyFlow helps students think out loud, catch conceptual and formula mistakes in real time, organize structured revision notes, drill flashcards with spaced repetition, and study directly from uploaded PDFs, slides, documents, and images.

---

## Key Features

- **Voice-First Socratic Study Workspace (`/study/new`, `/study/[sessionId]`):**
  - 4 Thinking Modes: **Cohesive**, **Deep Think-Aloud**, **Creative Ideation**, and **Solo Focus**
  - 6 Explanation Styles: **Simple**, **Step-by-Step**, **Exam Shortcut**, **First Principles**, **Option Elimination**, and **Similar Question**
  - Anti-spoiler Socratic nudges and time-budget awareness
  - Bidirectional **Gemini Live** (`AudioWorklet` 16 kHz / 24 kHz PCM, echo-prevention gate, instant barge-in, `AnalyserNode` SVG waveform) with automatic **Browser Speech** and **Manual Text** fallbacks
  - Inline math & terminology correction chips that update `voice_transcripts` and AI context
  - External AI prompt exporter (**More Options → Ask Another AI**)
- **Structured Notes & 7-Type Mistake Tracker (`/learning/notes`, `/learning/mistakes`):**
  - Auto-drafted from study sessions via `POST /api/ai/takeaway`
  - Categorizes mistakes across 7 official types (`Conceptual mistake`, `Formula mistake`, `Calculation mistake`, `Misreading the question`, `Incorrect assumption`, `Logical reasoning error`, `Careless mistake`)
  - Search, filter by subject/topic, inline edit, reopen original session, or generate flashcards in 1 click
- **Spaced-Repetition Flashcards & Audio Drill (`/learning/flashcards`, `/learning/flashcards/review`):**
  - SM-2 scheduling (`review_again`, `hard`, `good`, `mastered`)
  - Hands-free Audio Drill mode with AI recall evaluation (`POST /api/ai/evaluate-flashcard`)
- **Document Upload & Citation-Backed RAG Assistant (`/learning/documents`):**
  - Pure-JS extraction for `PDF`, `DOCX`, `PPTX`, `TXT`, and `Image` (`PNG`, `JPEG`, `WEBP`) with Gemini Vision OCR fallback
  - 768-dimensional `pgvector` chunking + `match_document_chunks` semantic search with page/chunk citations and unsupported-answer warnings
- **Dashboard, Study History & Progress Analytics (`/dashboard`, `/study/history`, `/progress`):**
  - Chronological session restoration (`Today`, `Yesterday`, `Earlier this week`, `Earlier`)
  - Progress analytics separating **Estimated Mastery** from **Tested Performance**
- **7-Tab Settings & Privacy Controls (`/settings`):**
  - Profile & Curriculum, Study & AI Preferences, Voice & Audio, Notifications & Goals, Privacy & Data (including transcript retention toggle and full `DELETE MY ACCOUNT` cascade), Appearance, and Account & Security

---

## Architecture Overview

- **Framework:** Next.js 15 (App Router), React 19, TypeScript
- **Styling & Motion:** Tailwind CSS, Radix UI primitives, `framer-motion` (with `prefers-reduced-motion` support), KaTeX math rendering (`trust: false`, `maxSize: 500`, `maxExpand: 1000`)
- **Database, Auth & Storage:** Supabase (PostgreSQL + `pgvector`, Row Level Security across all 15 tables, private `study-documents` bucket with per-user folder isolation)
- **AI Engine:** `@google/genai` (`gemini-2.5-flash` for reasoning/evaluation/OCR, `gemini-2.5-flash-native-audio-preview-12-2025` for Gemini Live ephemeral tokens, `gemini-embedding-001` for 768-d embeddings)
- **Validation & Rate Limiting:** `zod` request schemas on all `POST` endpoints + sliding-window rate limiter (`lib/ai/rate-limit.ts`)

---

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

| Variable | Required | Scope | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Public | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public | Your Supabase project anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Recommended | Server-only | Required for full `auth.users` deletion in `/api/account/delete` |
| `GEMINI_API_KEY` | Yes (for AI) | Server-only | Google AI Studio API key for `@google/genai` |
| `GEMINI_MODEL` | Optional | Server-only | Defaults to `gemini-2.5-flash` |
| `GEMINI_LIVE_MODEL` | Optional | Server-only | Defaults to `gemini-2.5-flash-native-audio-preview-12-2025` |
| `NEXT_PUBLIC_APP_URL` | Yes | Public | App origin (e.g. `http://localhost:3000` or production URL) for Auth callbacks |

> **Security Note:** Never prefix `GEMINI_API_KEY` or `SUPABASE_SERVICE_ROLE_KEY` with `NEXT_PUBLIC_`.

---

## Supabase PostgreSQL + `pgvector` Setup

1. Create a new project in [Supabase](https://supabase.com/dashboard).
2. Open **SQL Editor** in your Supabase Dashboard and run the full migration script:
   - [`supabase/migrations/001_init_studyflow.sql`](supabase/migrations/001_init_studyflow.sql)
3. Verify the migration created:
   - Extensions `pgcrypto` and `vector` (`pgvector`)
   - All 15 tables with Row Level Security (`ENABLE ROW LEVEL SECURITY`) and `auth.uid()` policies
   - The `match_document_chunks(vector(768), float, int, uuid)` RPC (`SECURITY INVOKER`)
   - The private `study-documents` Storage bucket (25 MB limit) with per-user folder RLS policies
   - Official curriculum taxonomies in `subjects` and `topics`
4. In **Authentication → URL Configuration**, add your local and production callback URLs:
   - `http://localhost:3000/auth/callback`
   - `https://<your-domain>/auth/callback`

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, GEMINI_API_KEY, etc.

# 3. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Verification Commands

Run all three checks before deploying:

```bash
# TypeScript type check
npx tsc --noEmit

# ESLint check
npm run lint

# Production build
npm run build
```

---

## Production Deployment (Vercel + Supabase)

1. **Prepare Supabase Production Project:**
   - Apply `supabase/migrations/001_init_studyflow.sql` in the production Supabase SQL Editor.
   - Under **Authentication → URL Configuration**, set **Site URL** to your Vercel domain (e.g. `https://studyflow.vercel.app`) and add `https://studyflow.vercel.app/auth/callback` to **Redirect URLs**.
2. **Deploy to Vercel:**
   - Import the repository in [Vercel](https://vercel.com/new) (Framework Preset: **Next.js**).
   - Add all environment variables from `.env.example` in **Project Settings → Environment Variables**:
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `SUPABASE_SERVICE_ROLE_KEY`
     - `GEMINI_API_KEY`
     - `GEMINI_MODEL` (`gemini-2.5-flash`)
     - `GEMINI_LIVE_MODEL` (`gemini-2.5-flash-native-audio-preview-12-2025`)
     - `NEXT_PUBLIC_APP_URL` (`https://<your-vercel-domain>`)
   - Trigger **Deploy**.
3. **Post-Deploy Smoke Check:**
   - Verify `/api/live/status` returns `{ "ok": true, "geminiLiveAvailable": true }`.
   - Test Sign Up → Email/Callback → Onboarding → New Study Session → Document Upload → Account Settings.

---

## Additional Documentation

- [`API_INTEGRATIONS.md`](API_INTEGRATIONS.md) — Complete API route contracts, Zod schemas, rate limits, `@google/genai` ephemeral tokens, `pgvector` RPC, and voice fallback architecture.
