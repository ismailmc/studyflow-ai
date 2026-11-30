# STUDYFLOW — Complete Product & Engineering Specification

## 1. PRODUCT VISION
StudyFlow is a voice-first, adaptive learning companion that helps students understand concepts, solve questions, identify mistakes and improve their learning process.
It is designed for:
- School students (Grades 6–12).
- CBSE, ICSE and State Board students.
- JEE and NEET aspirants.
- College students.
- UPSC and other competitive examination aspirants.

### Core Innovation
Most AI study tools simply answer questions. StudyFlow understands how a student thinks.
A student can explain their reasoning aloud while solving a problem. The AI observes the reasoning, identifies misconceptions and offers contextual guidance without unnecessarily interrupting the student's thinking.
For example:
A student is solving a physics problem and says:
*"I think I should use the moment of inertia formula MR squared, but something doesn't seem right."*
Instead of immediately revealing the solution, StudyFlow recognises the uncertainty and offers a directional hint.
The goal is to help students develop independent problem-solving abilities rather than become dependent on AI-generated answers.

---

## 2. COMPLETE APPLICATION STRUCTURE

### A. Authentication and User Onboarding
Implement real authentication using Supabase Auth:
- Sign up (`/signup`), Login (`/login`), Logout, Forgot password (`/forgot-password`), Password reset (`/reset-password`).
- Protected routes via Next.js middleware, persistent user sessions, and profile management.
- During onboarding (`/onboarding`), collect:
  - Student name.
  - Education level.
  - Class or college year.
  - Board or examination.
  - Preferred subjects.
  - Preferred thinking language (English, Hinglish, Manglish, Tanglish, and other supported regional languages).
  - Learning preferences & minor/parental privacy consent confirmation where applicable.
- Store onboarding information in `profiles` and `user_preferences`, and personalise the dashboard using the student's actual information.

### B. Main Dashboard (`/dashboard`)
Display real database-driven metrics (with clean `0` empty states for new users—never hardcoded sample analytics):
- Welcome message.
- Continue studying button & New study session button.
- Daily study streak, Total study sessions, Questions attempted, Questions completed.
- Topic mastery, Repeated mistakes, Flashcards awaiting revision.
- Recent study activity & Subject-wise progress.

### C. Study Session Workspace (`/study/new`, `/study/[sessionId]`, `/study/history`)
Students can:
1. Create a new study session.
2. Select education level, examination, subject, and topic.
3. Enter or upload a question (text, image, or PDF).
4. Choose a thinking mode and per-question time budget.
5. Start the voice assistant and work through the problem.
6. Receive contextual AI guidance.
7. Save their learning takeaway and return to the session later (full persistence and restoration).

#### Four Thinking Modes
1. **Cohesive Mode:** Designed for students who prefer short interactions (e.g., *"I'm stuck here"*, *"Why is option C correct?"*, *"What's the next step?"*). Provide concise, context-aware guidance.
2. **Deep Think-Aloud Mode:** Students explain their complete reasoning. The AI follows their explanation, identifies incorrect assumptions, detects formula mistakes, recognises logical inconsistencies, identifies repeated backtracking, and offers hints when appropriate without interrupting normal thinking pauses.
3. **Creative Ideation Mode:** Help students explore concepts through analogies, alternative explanations, concept connections, memory techniques, and creative problem-solving approaches.
4. **Solo Focus Mode:** Allow students to study independently. The AI remains quiet unless requested. Students can create voice bookmarks and request assistance when necessary.

---

## 3. VOICE ASSISTANT – A CORE FEATURE
Implement a genuinely functional voice assistant using the Gemini Live API (following officially supported API and model documentation) and Web Audio API / `AudioWorklet`.

### Required Capabilities
- Microphone permission handling, real-time speech input, voice responses, speech interruption (barge-in), audio playback controls, mute/resume, connection status, reconnection handling, live transcript display, language-aware interaction, and clear recording indicators.

### Persistent Microphone & Privacy
- The microphone remains active across the study workflow when explicitly enabled by the student, with a visible status indicator at all times.
- Students can stop or mute it immediately. Never record secretly. Stop recording when the student ends the session or disables the microphone. Do not retain raw audio by default.

### Intelligent Interaction & Time-Budget Rules
- Distinguish between normal thinking, temporary calculation pauses, uncertainty, incorrect reasoning, repeated confusion, and explicit requests for help. Silence alone must never be interpreted as confusion.
- Respect the per-question time budget (e.g., 5, 10, or 15 minutes): stay silent during normal pauses before time expires, intervene early with a short Socratic hint only when a logical/formula slip or tight spot occurs, and ask gently if help is needed when the time budget runs out.
- Allow the student to interrupt AI speech at any time (flush current audio playback immediately and process new input).

### Voice Provider Abstraction & Fallbacks
- Implement a clean provider interface supporting: (1) Gemini Live, (2) Browser speech recognition (`SpeechRecognition`), and (3) Manual text input.
- Use Wispr Flow only if an officially supported integration/credential is configured; never invent endpoints or pretend voice processing is active when unavailable.

---

## 4. QUESTION AND PROBLEM WORKSPACE
Two-column layout (`58% / 42%` split on desktop, stacked on mobile):
- **Left Side – Problem Sheet (`58%`):** Type/paste questions, upload images/PDFs, view MCQ options, navigate between questions, track time spent, save questions, and render mathematical expressions via KaTeX (wrapped in an Error Boundary).
- **Right Side – Voice Co-Pilot (`42%`):** Live audio-reactive acoustic visualiser (driven by real Web Audio `AnalyserNode` frequency data), microphone status, listening/processing indicators, recognised speech transcript with inline formula/term fix chips, AI suggestions, Socratic hints, formula corrections, and AI voice playback controls.

---

## 5. AI LEARNING ENGINE
Server-side Gemini integration via `@google/genai`:
- Context includes current question, subject, topic, previous attempts, spoken reasoning, previous hints, selected thinking mode, and chosen explanation style (`Simple explanation`, `Step-by-step explanation`, `Exam-oriented shortcut`, `First-principles explanation`, `Explain why other options are incorrect`, `Give me a similar practice question`).
- Prioritise understanding reasoning → identifying misconception → giving a small directional hint → checking understanding → detailed explanation only when requested. Do not reveal final answers prematurely in think-aloud modes. Include error handling, rate limits, and secure server-side API keys.

---

## 6. LEARNING NOTES AND MISTAKE TRACKER (`/learning/notes`, `/learning/mistakes`)
- Auto-draft structured post-question notes (`subject`, `topic`, `original_question`, `my_mistake`, `why_i_made_the_mistake`, `correct_concept`, `important_formula`, `what_to_remember`, `revision_question`) that students can edit and save.
- Dedicated Notes & Mistake Tracker pages: view, search, filter by subject/topic, edit, delete, reopen original study session, and generate flashcards from notes.
- Mistake categories: `Conceptual mistake`, `Formula mistake`, `Calculation mistake`, `Misreading the question`, `Incorrect assumption`, `Logical reasoning error`, `Careless mistake`.

---

## 7. FLASHCARDS AND REVISION SYSTEM (`/learning/flashcards`, `/learning/flashcards/review`)
- Generate flashcards from study notes or uploaded documents, or create/edit/delete manually, organised by subject and topic.
- **Audio Flashcard Drill:** Read questions aloud via TTS, play/pause/repeat, thinking countdown timer, voice-based or text-based answers, AI answer evaluation, detailed explanations, and `Mastered` / `Review Again` rating.
- Implement **SM-2 spaced repetition** storing review history and next revision dates in `flashcards` and `flashcard_reviews`, surfacing due cards on `/dashboard`.

---

## 8. DOCUMENT UPLOAD AND AI STUDY ASSISTANT (`/learning/documents`)
- Support uploading PDF, DOCX, PPTX, Images, and TXT files to Supabase Storage with file-type and size validation.
- Extract text with page/slide metadata, split into semantic chunks, generate embeddings via `@google/genai`, and store in `document_chunks` (`pgvector`).
- Grounded RAG actions: summarise chapter, explain topic, extract formulas, generate practice questions, generate flashcards, create revision notes, and Q&A with explicit page/source citations. Never fabricate citations.

---

## 9. EXTERNAL AI STUDY TOOLS
- Optional secondary `More Options ▾ → Ask Another AI` exporter packaging question, answer choices, attempt, reasoning, doubt, and prior hint into formatted prompts for ChatGPT, Claude, Gemini, and Perplexity via verified URL deep links (`?q=`) or copy-prompt + open website fallback.

---

## 10. STUDY HISTORY AND SESSION RESTORATION (`/study/history`)
- Organise sessions by `Today`, `Yesterday`, `Earlier this week`, and `Earlier`, retaining original question, subject/topic, thinking mode, transcript, AI responses, saved notes, generated flashcards, duration, and completion status, with search/filtering and full restoration.

---

## 11. ANALYTICS AND LEARNING PROGRESS (`/progress`)
- Compute real metrics from database tables: daily activity, study streak, study duration, questions attempted/completed, subject performance, topic mastery, repeated mistakes, flashcard performance, and revision completion.
- Clearly distinguish **Estimated Mastery** (assisted sessions) from **Tested Performance** (solo completions & flashcard evaluations).

---

## 12. COMPLETE APPLICATION NAVIGATION
1. **Dashboard:** `/dashboard` (Overview, Study progress, Recent activity)
2. **Study:** `/study/new`, `/study/[sessionId]`, `/study/history`
3. **My Learning:** `/learning/notes`, `/learning/mistakes`, `/learning/flashcards`, `/learning/flashcards/review`, `/learning/documents`
4. **Progress:** `/progress` (Analytics, Subject performance, Topic mastery, Revision statistics)
5. **Settings:** `/settings` (Profile, Education preferences, Language preferences, Voice settings, AI preferences, Privacy settings, Account management)

---

## 13. VISUAL DESIGN SYSTEM
- **Palette:**
  - Main background: `#FAF6F0` (with subtle paper texture)
  - Card background: `#FFFDF9`
  - Sidebar: `#F3ECE1`
  - Border: `#E6DDD0`
  - Primary text: `#2A1C13`
  - Secondary text: `#6B5344`
  - Accent: `#B56532`
  - Dark roast: `#3D281A`
  - Success: `#4A6B50` (on `#F1F5F0` background)
- **Typography:** `Plus Jakarta Sans` (UI), `Lora` (questions, explanations, learning content), `JetBrains Mono` (formulas, timers, technical info).
- **Layout & Motion:** Collapsible `290px` desktop sidebar + mobile drawer, top utility bar, `1380
