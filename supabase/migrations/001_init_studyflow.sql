-- ============================================================================
-- StudyFlow — Phase 1 Foundation Database & Security Schema
-- Migration: 001_init_studyflow.sql
-- Strict No-Mock Policy: Official curriculum taxonomies ONLY; zero fake users.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. EXTENSIONS
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- ----------------------------------------------------------------------------
-- 2. SHARED UPDATED_AT TRIGGER FUNCTION
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. CORE TABLES (15 TABLES IN DEPENDENCY ORDER)
-- ----------------------------------------------------------------------------

-- 3.1 profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  avatar_url text,
  education_level text CHECK (
    education_level IS NULL OR education_level IN ('school', 'college', 'competitive')
  ),
  class_or_year text,
  board_or_exam text,
  state_board_name text,
  age_group text CHECK (
    age_group IS NULL OR age_group IN ('under_13', '13_to_17', '18_plus')
  ),
  is_minor boolean NOT NULL DEFAULT false,
  minor_privacy_consent boolean NOT NULL DEFAULT false,
  minor_consent_timestamp timestamptz,
  onboarding_completed boolean NOT NULL DEFAULT false,
  current_streak_days integer NOT NULL DEFAULT 0 CHECK (current_streak_days >= 0),
  longest_streak_days integer NOT NULL DEFAULT 0 CHECK (longest_streak_days >= 0),
  last_study_date date,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 3.2 user_preferences
CREATE TABLE IF NOT EXISTS public.user_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  preferred_subject_ids text[] NOT NULL DEFAULT '{}'::text[],
  preferred_subjects text[] NOT NULL DEFAULT '{}'::text[],
  thinking_language text NOT NULL DEFAULT 'English',
  default_thinking_mode text NOT NULL DEFAULT 'cohesive' CHECK (
    default_thinking_mode IN ('cohesive', 'deep_think_aloud', 'creative_ideation', 'solo_focus')
  ),
  default_explanation_style text NOT NULL DEFAULT 'step_by_step' CHECK (
    default_explanation_style IN (
      'simple',
      'step_by_step',
      'exam_shortcut',
      'first_principles',
      'option_elimination',
      'similar_question'
    )
  ),
  default_time_budget_minutes integer NOT NULL DEFAULT 10 CHECK (
    default_time_budget_minutes BETWEEN 1 AND 180
  ),
  daily_goal_minutes integer NOT NULL DEFAULT 30 CHECK (
    daily_goal_minutes BETWEEN 5 AND 720
  ),
  voice_provider_preference text NOT NULL DEFAULT 'gemini_live' CHECK (
    voice_provider_preference IN ('gemini_live', 'browser_speech', 'text_only')
  ),
  voice_auto_play boolean NOT NULL DEFAULT true,
  voice_speed numeric(3,2) NOT NULL DEFAULT 1.00 CHECK (
    voice_speed >= 0.50 AND voice_speed <= 2.00
  ),
  retain_transcripts boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT user_preferences_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

-- 3.3 subjects
CREATE TABLE IF NOT EXISTS public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  board_or_exam text NOT NULL,
  education_level text NOT NULL CHECK (
    education_level IN ('school', 'college', 'competitive')
  ),
  grade_range text,
  description text,
  icon_name text,
  is_official boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 3.4 topics
CREATE TABLE IF NOT EXISTS public.topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  chapter_number integer,
  grade_or_paper text,
  description text,
  is_official boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT topics_subject_id_fkey
    FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE
);

-- 3.5 study_documents
CREATE TABLE IF NOT EXISTS public.study_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  subject_id uuid,
  topic_id uuid,
  title text NOT NULL,
  file_name text NOT NULL,
  file_type text NOT NULL CHECK (
    file_type IN ('pdf', 'docx', 'pptx', 'image', 'txt')
  ),
  mime_type text NOT NULL,
  file_size_bytes integer NOT NULL CHECK (file_size_bytes >= 0 AND file_size_bytes <= 26214400),
  storage_path text NOT NULL,
  page_count integer CHECK (page_count IS NULL OR page_count >= 0),
  processing_status text NOT NULL DEFAULT 'pending' CHECK (
    processing_status IN ('pending', 'processing', 'ready', 'failed')
  ),
  processing_error text,
  summary text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT study_documents_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT study_documents_subject_id_fkey
    FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL,
  CONSTRAINT study_documents_topic_id_fkey
    FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE SET NULL
);

-- 3.6 document_chunks
CREATE TABLE IF NOT EXISTS public.document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL,
  user_id uuid NOT NULL,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  page_number integer CHECK (page_number IS NULL OR page_number >= 1),
  content text NOT NULL,
  token_count integer CHECK (token_count IS NULL OR token_count >= 0),
  embedding vector(768),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT document_chunks_document_id_fkey
    FOREIGN KEY (document_id) REFERENCES public.study_documents(id) ON DELETE CASCADE,
  CONSTRAINT document_chunks_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT document_chunks_doc_chunk_unique
    UNIQUE (document_id, chunk_index)
);

-- 3.7 study_sessions
CREATE TABLE IF NOT EXISTS public.study_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  subject_id uuid,
  topic_id uuid,
  title text NOT NULL DEFAULT 'Study Session',
  education_level text CHECK (
    education_level IS NULL OR education_level IN ('school', 'college', 'competitive')
  ),
  board_or_exam text,
  thinking_mode text NOT NULL DEFAULT 'cohesive' CHECK (
    thinking_mode IN ('cohesive', 'deep_think_aloud', 'creative_ideation', 'solo_focus')
  ),
  explanation_style text NOT NULL DEFAULT 'step_by_step' CHECK (
    explanation_style IN (
      'simple',
      'step_by_step',
      'exam_shortcut',
      'first_principles',
      'option_elimination',
      'similar_question'
    )
  ),
  thinking_language text NOT NULL DEFAULT 'English',
  time_budget_minutes integer NOT NULL DEFAULT 10 CHECK (
    time_budget_minutes BETWEEN 1 AND 180
  ),
  status text NOT NULL DEFAULT 'active' CHECK (
    status IN ('active', 'paused', 'completed', 'abandoned')
  ),
  is_assisted boolean NOT NULL DEFAULT true,
  duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  questions_attempted integer NOT NULL DEFAULT 0 CHECK (questions_attempted >= 0),
  questions_completed integer NOT NULL DEFAULT 0 CHECK (questions_completed >= 0),
  learning_takeaway text,
  started_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  ended_at timestamptz,
  last_active_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT study_sessions_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT study_sessions_subject_id_fkey
    FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL,
  CONSTRAINT study_sessions_topic_id_fkey
    FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE SET NULL
);

-- 3.8 study_questions
CREATE TABLE IF NOT EXISTS public.study_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  user_id uuid NOT NULL,
  subject_id uuid,
  topic_id uuid,
  question_index integer NOT NULL DEFAULT 0 CHECK (question_index >= 0),
  question_text text NOT NULL,
  question_type text NOT NULL DEFAULT 'subjective' CHECK (
    question_type IN ('mcq', 'numerical', 'subjective', 'derivation', 'case_study')
  ),
  options jsonb,
  correct_answer text,
  student_answer text,
  source_image_path text,
  source_document_id uuid,
  status text NOT NULL DEFAULT 'in_progress' CHECK (
    status IN ('in_progress', 'completed', 'skipped', 'needs_review')
  ),
  is_correct boolean,
  used_hints_count integer NOT NULL DEFAULT 0 CHECK (used_hints_count >= 0),
  solved_independently boolean NOT NULL DEFAULT false,
  time_spent_seconds integer NOT NULL DEFAULT 0 CHECK (time_spent_seconds >= 0),
  time_budget_seconds integer NOT NULL DEFAULT 600 CHECK (time_budget_seconds > 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT study_questions_session_id_fkey
    FOREIGN KEY (session_id) REFERENCES public.study_sessions(id) ON DELETE CASCADE,
  CONSTRAINT study_questions_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT study_questions_subject_id_fkey
    FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL,
  CONSTRAINT study_questions_topic_id_fkey
    FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE SET NULL,
  CONSTRAINT study_questions_source_document_id_fkey
    FOREIGN KEY (source_document_id) REFERENCES public.study_documents(id) ON DELETE SET NULL
);

-- 3.9 study_session_messages
CREATE TABLE IF NOT EXISTS public.study_session_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  question_id uuid,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (
    role IN ('user', 'assistant', 'system')
  ),
  message_type text NOT NULL DEFAULT 'reasoning' CHECK (
    message_type IN (
      'reasoning',
      'hint',
      'formula_correction',
      'question',
      'explanation',
      'bookmark',
      'summary'
    )
  ),
  content text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT study_session_messages_session_id_fkey
    FOREIGN KEY (session_id) REFERENCES public.study_sessions(id) ON DELETE CASCADE,
  CONSTRAINT study_session_messages_question_id_fkey
    FOREIGN KEY (question_id) REFERENCES public.study_questions(id) ON DELETE SET NULL,
  CONSTRAINT study_session_messages_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

-- 3.10 voice_transcripts
CREATE TABLE IF NOT EXISTS public.voice_transcripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  question_id uuid,
  user_id uuid NOT NULL,
  speaker text NOT NULL CHECK (
    speaker IN ('student', 'assistant')
  ),
  raw_transcript text NOT NULL,
  normalized_transcript text,
  detected_language text,
  formula_fixes jsonb NOT NULL DEFAULT '[]'::jsonb,
  interaction_signal text CHECK (
    interaction_signal IS NULL OR interaction_signal IN (
      'thinking',
      'pause',
      'uncertainty',
      'misconception',
      'repeated_confusion',
      'help_request',
      'bookmark'
    )
  ),
  duration_ms integer CHECK (duration_ms IS NULL OR duration_ms >= 0),
  provider text NOT NULL DEFAULT 'gemini_live' CHECK (
    provider IN ('gemini_live', 'browser_speech', 'manual_text')
  ),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT voice_transcripts_session_id_fkey
    FOREIGN KEY (session_id) REFERENCES public.study_sessions(id) ON DELETE CASCADE,
  CONSTRAINT voice_transcripts_question_id_fkey
    FOREIGN KEY (question_id) REFERENCES public.study_questions(id) ON DELETE SET NULL,
  CONSTRAINT voice_transcripts_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

-- 3.11 study_notes
CREATE TABLE IF NOT EXISTS public.study_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  session_id uuid,
  question_id uuid,
  subject_id uuid,
  topic_id uuid,
  title text NOT NULL,
  subject_name text,
  topic_name text,
  original_question text,
  my_mistake text,
  why_i_made_the_mistake text,
  correct_concept text,
  important_formula text,
  what_to_remember text,
  revision_question text,
  tags text[] NOT NULL DEFAULT '{}'::text[],
  is_auto_drafted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT study_notes_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT study_notes_session_id_fkey
    FOREIGN KEY (session_id) REFERENCES public.study_sessions(id) ON DELETE SET NULL,
  CONSTRAINT study_notes_question_id_fkey
    FOREIGN KEY (question_id) REFERENCES public.study_questions(id) ON DELETE SET NULL,
  CONSTRAINT study_notes_subject_id_fkey
    FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL,
  CONSTRAINT study_notes_topic_id_fkey
    FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE SET NULL
);

-- 3.12 mistake_records
CREATE TABLE IF NOT EXISTS public.mistake_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  session_id uuid,
  question_id uuid,
  note_id uuid,
  subject_id uuid,
  topic_id uuid,
  mistake_category text NOT NULL CHECK (
    mistake_category IN (
      'Conceptual mistake',
      'Formula mistake',
      'Calculation mistake',
      'Misreading the question',
      'Incorrect assumption',
      'Logical reasoning error',
      'Careless mistake'
    )
  ),
  question_excerpt text,
  what_went_wrong text NOT NULL,
  root_cause text,
  correct_approach text,
  occurrence_count integer NOT NULL DEFAULT 1 CHECK (occurrence_count >= 1),
  is_resolved boolean NOT NULL DEFAULT false,
  last_occurred_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT mistake_records_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT mistake_records_session_id_fkey
    FOREIGN KEY (session_id) REFERENCES public.study_sessions(id) ON DELETE SET NULL,
  CONSTRAINT mistake_records_question_id_fkey
    FOREIGN KEY (question_id) REFERENCES public.study_questions(id) ON DELETE SET NULL,
  CONSTRAINT mistake_records_note_id_fkey
    FOREIGN KEY (note_id) REFERENCES public.study_notes(id) ON DELETE SET NULL,
  CONSTRAINT mistake_records_subject_id_fkey
    FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL,
  CONSTRAINT mistake_records_topic_id_fkey
    FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE SET NULL
);

-- 3.13 flashcards
CREATE TABLE IF NOT EXISTS public.flashcards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  subject_id uuid,
  topic_id uuid,
  source_note_id uuid,
  source_document_id uuid,
  front text NOT NULL,
  back text NOT NULL,
  hint text,
  explanation text,
  ease_factor numeric(4,2) NOT NULL DEFAULT 2.50 CHECK (ease_factor >= 1.30),
  interval_days integer NOT NULL DEFAULT 0 CHECK (interval_days >= 0),
  repetitions integer NOT NULL DEFAULT 0 CHECK (repetitions >= 0),
  lapses integer NOT NULL DEFAULT 0 CHECK (lapses >= 0),
  status text NOT NULL DEFAULT 'new' CHECK (
    status IN ('new', 'learning', 'review', 'mastered')
  ),
  next_review_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  last_reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT flashcards_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT flashcards_subject_id_fkey
    FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL,
  CONSTRAINT flashcards_topic_id_fkey
    FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE SET NULL,
  CONSTRAINT flashcards_source_note_id_fkey
    FOREIGN KEY (source_note_id) REFERENCES public.study_notes(id) ON DELETE SET NULL,
  CONSTRAINT flashcards_source_document_id_fkey
    FOREIGN KEY (source_document_id) REFERENCES public.study_documents(id) ON DELETE SET NULL
);

-- 3.14 flashcard_reviews
CREATE TABLE IF NOT EXISTS public.flashcard_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flashcard_id uuid NOT NULL,
  user_id uuid NOT NULL,
  response_mode text NOT NULL DEFAULT 'self_rated' CHECK (
    response_mode IN ('voice', 'text', 'self_rated')
  ),
  student_answer text,
  ai_evaluation text,
  rating text NOT NULL CHECK (
    rating IN ('review_again', 'hard', 'good', 'mastered')
  ),
  quality_score integer NOT NULL CHECK (quality_score BETWEEN 0 AND 5),
  previous_interval_days integer NOT NULL DEFAULT 0 CHECK (previous_interval_days >= 0),
  new_interval_days integer NOT NULL DEFAULT 0 CHECK (new_interval_days >= 0),
  previous_ease_factor numeric(4,2) NOT NULL DEFAULT 2.50,
  new_ease_factor numeric(4,2) NOT NULL DEFAULT 2.50,
  time_taken_seconds integer CHECK (time_taken_seconds IS NULL OR time_taken_seconds >= 0),
  reviewed_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT flashcard_reviews_flashcard_id_fkey
    FOREIGN KEY (flashcard_id) REFERENCES public.flashcards(id) ON DELETE CASCADE,
  CONSTRAINT flashcard_reviews_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

-- 3.15 learning_progress
CREATE TABLE IF NOT EXISTS public.learning_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  topic_id uuid,
  estimated_mastery_score numeric(5,2) NOT NULL DEFAULT 0 CHECK (
    estimated_mastery_score >= 0 AND estimated_mastery_score <= 100
  ),
  tested_performance_score numeric(5,2) NOT NULL DEFAULT 0 CHECK (
    tested_performance_score >= 0 AND tested_performance_score <= 100
  ),
  sessions_count integer NOT NULL DEFAULT 0 CHECK (sessions_count >= 0),
  total_study_seconds integer NOT NULL DEFAULT 0 CHECK (total_study_seconds >= 0),
  questions_attempted integer NOT NULL DEFAULT 0 CHECK (questions_attempted >= 0),
  questions_completed integer NOT NULL DEFAULT 0 CHECK (questions_completed >= 0),
  solo_questions_completed integer NOT NULL DEFAULT 0 CHECK (solo_questions_completed >= 0),
  mistakes_count integer NOT NULL DEFAULT 0 CHECK (mistakes_count >= 0),
  repeated_mistakes_count integer NOT NULL DEFAULT 0 CHECK (repeated_mistakes_count >= 0),
  flashcards_total integer NOT NULL DEFAULT 0 CHECK (flashcards_total >= 0),
  flashcards_mastered integer NOT NULL DEFAULT 0 CHECK (flashcards_mastered >= 0),
  last_studied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT learning_progress_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT learning_progress_subject_id_fkey
    FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE,
  CONSTRAINT learning_progress_topic_id_fkey
    FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE,
  CONSTRAINT learning_progress_user_subject_topic_unique
    UNIQUE NULLS NOT DISTINCT (user_id, subject_id, topic_id)
);

-- ----------------------------------------------------------------------------
-- 4. UPDATED_AT TRIGGERS ON ALL 15 TABLES
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_subjects_updated_at ON public.subjects;
CREATE TRIGGER trg_subjects_updated_at
  BEFORE UPDATE ON public.subjects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_topics_updated_at ON public.topics;
CREATE TRIGGER trg_topics_updated_at
  BEFORE UPDATE ON public.topics
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_study_documents_updated_at ON public.study_documents;
CREATE TRIGGER trg_study_documents_updated_at
  BEFORE UPDATE ON public.study_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_document_chunks_updated_at ON public.document_chunks;
CREATE TRIGGER trg_document_chunks_updated_at
  BEFORE UPDATE ON public.document_chunks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_study_sessions_updated_at ON public.study_sessions;
CREATE TRIGGER trg_study_sessions_updated_at
  BEFORE UPDATE ON public.study_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_study_questions_updated_at ON public.study_questions;
CREATE TRIGGER trg_study_questions_updated_at
  BEFORE UPDATE ON public.study_questions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_study_session_messages_updated_at ON public.study_session_messages;
CREATE TRIGGER trg_study_session_messages_updated_at
  BEFORE UPDATE ON public.study_session_messages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_voice_transcripts_updated_at ON public.voice_transcripts;
CREATE TRIGGER trg_voice_transcripts_updated_at
  BEFORE UPDATE ON public.voice_transcripts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_study_notes_updated_at ON public.study_notes;
CREATE TRIGGER trg_study_notes_updated_at
  BEFORE UPDATE ON public.study_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_mistake_records_updated_at ON public.mistake_records;
CREATE TRIGGER trg_mistake_records_updated_at
  BEFORE UPDATE ON public.mistake_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_flashcards_updated_at ON public.flashcards;
CREATE TRIGGER trg_flashcards_updated_at
  BEFORE UPDATE ON public.flashcards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_flashcard_reviews_updated_at ON public.flashcard_reviews;
CREATE TRIGGER trg_flashcard_reviews_updated_at
  BEFORE UPDATE ON public.flashcard_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_learning_progress_updated_at ON public.learning_progress;
CREATE TRIGGER trg_learning_progress_updated_at
  BEFORE UPDATE ON public.learning_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. AUTH.USERS TRIGGER: DEFAULT PROFILE & USER_PREFERENCES ON SIGN-UP
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    NULLIF(
      TRIM(
        COALESCE(
          NEW.raw_user_meta_data->>'full_name',
          NEW.raw_user_meta_data->>'name',
          ''
        )
      ),
      ''
    )
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 6. PERFORMANCE & VECTOR INDEXES
-- ----------------------------------------------------------------------------
-- Curriculum taxonomy lookup indexes
CREATE INDEX IF NOT EXISTS idx_subjects_board_sort
  ON public.subjects (board_or_exam, sort_order);

CREATE INDEX IF NOT EXISTS idx_subjects_education_level
  ON public.subjects (education_level, is_official);

CREATE INDEX IF NOT EXISTS idx_topics_subject_sort
  ON public.topics (subject_id, sort_order);

-- Study documents & chunks (including HNSW cosine index on vector(768))
CREATE INDEX IF NOT EXISTS idx_study_documents_user_created
  ON public.study_documents (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_document_chunks_user_doc_idx
  ON public.document_chunks (user_id, document_id, chunk_index);

CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_hnsw
  ON public.document_chunks
  USING hnsw (embedding vector_cosine_ops);

-- Study sessions, questions, messages, transcripts
CREATE INDEX IF NOT EXISTS idx_study_sessions_user_created
  ON public.study_sessions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_sessions_user_status_active
  ON public.study_sessions (user_id, status, last_active_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_questions_user_created
  ON public.study_questions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_questions_user_status
  ON public.study_questions (user_id, status);

CREATE INDEX IF NOT EXISTS idx_study_questions_session_idx
  ON public.study_questions (session_id, question_index);

CREATE INDEX IF NOT EXISTS idx_study_session_messages_user_created
  ON public.study_session_messages (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_session_messages_session_created
  ON public.study_session_messages (session_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_voice_transcripts_user_created
  ON public.voice_transcripts (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_voice_transcripts_session_created
  ON public.voice_transcripts (session_id, created_at ASC);

-- Study notes & mistake tracker
CREATE INDEX IF NOT EXISTS idx_study_notes_user_created
  ON public.study_notes (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mistake_records_user_created
  ON public.mistake_records (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mistake_records_user_resolved
  ON public.mistake_records (user_id, is_resolved);

CREATE INDEX IF NOT EXISTS idx_mistake_records_user_unresolved_count
  ON public.mistake_records (user_id, is_resolved, occurrence_count DESC);

-- Flashcards & SM-2 reviews
CREATE INDEX IF NOT EXISTS idx_flashcards_user_created
  ON public.flashcards (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_flashcards_user_next_review
  ON public.flashcards (user_id, next_review_at ASC);

CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_user_created
  ON public.flashcard_reviews (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_flashcard_reviewed
  ON public.flashcard_reviews (flashcard_id, reviewed_at DESC);

-- Learning progress
CREATE INDEX IF NOT EXISTS idx_learning_progress_user_subject
  ON public.learning_progress (user_id, subject_id);

CREATE INDEX IF NOT EXISTS idx_learning_progress_user_last_studied
  ON public.learning_progress (user_id, last_studied_at DESC);

-- ----------------------------------------------------------------------------
-- 7. RAG VECTOR SEARCH RPC (STRICT SECURITY INVOKER + USER ISOLATION)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.match_document_chunks(
  query_embedding vector(768),
  match_threshold float DEFAULT 0.5,
  match_count int DEFAULT 6,
  filter_document_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  document_id uuid,
  chunk_index int,
  page_number int,
  content text,
  metadata jsonb,
  similarity float
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    dc.id,
    dc.document_id,
    dc.chunk_index,
    dc.page_number,
    dc.content,
    dc.metadata,
    (1 - (dc.embedding <=> query_embedding))::float AS similarity
  FROM public.document_chunks AS dc
  WHERE auth.uid() IS NOT NULL
    AND dc.user_id = auth.uid()
    AND dc.embedding IS NOT NULL
    AND (filter_document_id IS NULL OR dc.document_id = filter_document_id)
    AND (1 - (dc.embedding <=> query_embedding)) >= match_threshold
  ORDER BY dc.embedding <=> query_embedding ASC
  LIMIT GREATEST(match_count, 1);
$$;

GRANT EXECUTE ON FUNCTION public.match_document_chunks(vector(768), float, int, uuid)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY (ALL 15 TABLES)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_session_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mistake_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_progress ENABLE ROW LEVEL SECURITY;

-- 8.1 profiles (auth.uid() = id)
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_delete_own" ON public.profiles;
CREATE POLICY "profiles_delete_own"
  ON public.profiles FOR DELETE
  TO authenticated
  USING (auth.uid() = id);

-- 8.2 subjects & topics (read-only official taxonomy for anon & authenticated)
DROP POLICY IF EXISTS "subjects_select_official" ON public.subjects;
CREATE POLICY "subjects_select_official"
  ON public.subjects FOR SELECT
  TO anon, authenticated
  USING (is_official = true);

DROP POLICY IF EXISTS "topics_select_official" ON public.topics;
CREATE POLICY "topics_select_official"
  ON public.topics FOR SELECT
  TO anon, authenticated
  USING (is_official = true);

-- 8.3 user_preferences (auth.uid() = user_id)
DROP POLICY IF EXISTS "user_preferences_select_own" ON public.user_preferences;
CREATE POLICY "user_preferences_select_own"
  ON public.user_preferences FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_preferences_insert_own" ON public.user_preferences;
CREATE POLICY "user_preferences_insert_own"
  ON public.user_preferences FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_preferences_update_own" ON public.user_preferences;
CREATE POLICY "user_preferences_update_own"
  ON public.user_preferences FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_preferences_delete_own" ON public.user_preferences;
CREATE POLICY "user_preferences_delete_own"
  ON public.user_preferences FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.4 study_documents (auth.uid() = user_id)
DROP POLICY IF EXISTS "study_documents_select_own" ON public.study_documents;
CREATE POLICY "study_documents_select_own"
  ON public.study_documents FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_documents_insert_own" ON public.study_documents;
CREATE POLICY "study_documents_insert_own"
  ON public.study_documents FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_documents_update_own" ON public.study_documents;
CREATE POLICY "study_documents_update_own"
  ON public.study_documents FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_documents_delete_own" ON public.study_documents;
CREATE POLICY "study_documents_delete_own"
  ON public.study_documents FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.5 document_chunks (auth.uid() = user_id)
DROP POLICY IF EXISTS "document_chunks_select_own" ON public.document_chunks;
CREATE POLICY "document_chunks_select_own"
  ON public.document_chunks FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "document_chunks_insert_own" ON public.document_chunks;
CREATE POLICY "document_chunks_insert_own"
  ON public.document_chunks FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "document_chunks_update_own" ON public.document_chunks;
CREATE POLICY "document_chunks_update_own"
  ON public.document_chunks FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "document_chunks_delete_own" ON public.document_chunks;
CREATE POLICY "document_chunks_delete_own"
  ON public.document_chunks FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.6 study_sessions (auth.uid() = user_id)
DROP POLICY IF EXISTS "study_sessions_select_own" ON public.study_sessions;
CREATE POLICY "study_sessions_select_own"
  ON public.study_sessions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_sessions_insert_own" ON public.study_sessions;
CREATE POLICY "study_sessions_insert_own"
  ON public.study_sessions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_sessions_update_own" ON public.study_sessions;
CREATE POLICY "study_sessions_update_own"
  ON public.study_sessions FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_sessions_delete_own" ON public.study_sessions;
CREATE POLICY "study_sessions_delete_own"
  ON public.study_sessions FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.7 study_questions (auth.uid() = user_id)
DROP POLICY IF EXISTS "study_questions_select_own" ON public.study_questions;
CREATE POLICY "study_questions_select_own"
  ON public.study_questions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_questions_insert_own" ON public.study_questions;
CREATE POLICY "study_questions_insert_own"
  ON public.study_questions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_questions_update_own" ON public.study_questions;
CREATE POLICY "study_questions_update_own"
  ON public.study_questions FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_questions_delete_own" ON public.study_questions;
CREATE POLICY "study_questions_delete_own"
  ON public.study_questions FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.8 study_session_messages (auth.uid() = user_id)
DROP POLICY IF EXISTS "study_session_messages_select_own" ON public.study_session_messages;
CREATE POLICY "study_session_messages_select_own"
  ON public.study_session_messages FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_session_messages_insert_own" ON public.study_session_messages;
CREATE POLICY "study_session_messages_insert_own"
  ON public.study_session_messages FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_session_messages_update_own" ON public.study_session_messages;
CREATE POLICY "study_session_messages_update_own"
  ON public.study_session_messages FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_session_messages_delete_own" ON public.study_session_messages;
CREATE POLICY "study_session_messages_delete_own"
  ON public.study_session_messages FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.9 voice_transcripts (auth.uid() = user_id)
DROP POLICY IF EXISTS "voice_transcripts_select_own" ON public.voice_transcripts;
CREATE POLICY "voice_transcripts_select_own"
  ON public.voice_transcripts FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "voice_transcripts_insert_own" ON public.voice_transcripts;
CREATE POLICY "voice_transcripts_insert_own"
  ON public.voice_transcripts FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "voice_transcripts_update_own" ON public.voice_transcripts;
CREATE POLICY "voice_transcripts_update_own"
  ON public.voice_transcripts FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "voice_transcripts_delete_own" ON public.voice_transcripts;
CREATE POLICY "voice_transcripts_delete_own"
  ON public.voice_transcripts FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.10 study_notes (auth.uid() = user_id)
DROP POLICY IF EXISTS "study_notes_select_own" ON public.study_notes;
CREATE POLICY "study_notes_select_own"
  ON public.study_notes FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_notes_insert_own" ON public.study_notes;
CREATE POLICY "study_notes_insert_own"
  ON public.study_notes FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_notes_update_own" ON public.study_notes;
CREATE POLICY "study_notes_update_own"
  ON public.study_notes FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "study_notes_delete_own" ON public.study_notes;
CREATE POLICY "study_notes_delete_own"
  ON public.study_notes FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.11 mistake_records (auth.uid() = user_id)
DROP POLICY IF EXISTS "mistake_records_select_own" ON public.mistake_records;
CREATE POLICY "mistake_records_select_own"
  ON public.mistake_records FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "mistake_records_insert_own" ON public.mistake_records;
CREATE POLICY "mistake_records_insert_own"
  ON public.mistake_records FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "mistake_records_update_own" ON public.mistake_records;
CREATE POLICY "mistake_records_update_own"
  ON public.mistake_records FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "mistake_records_delete_own" ON public.mistake_records;
CREATE POLICY "mistake_records_delete_own"
  ON public.mistake_records FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.12 flashcards (auth.uid() = user_id)
DROP POLICY IF EXISTS "flashcards_select_own" ON public.flashcards;
CREATE POLICY "flashcards_select_own"
  ON public.flashcards FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcards_insert_own" ON public.flashcards;
CREATE POLICY "flashcards_insert_own"
  ON public.flashcards FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcards_update_own" ON public.flashcards;
CREATE POLICY "flashcards_update_own"
  ON public.flashcards FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcards_delete_own" ON public.flashcards;
CREATE POLICY "flashcards_delete_own"
  ON public.flashcards FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.13 flashcard_reviews (auth.uid() = user_id)
DROP POLICY IF EXISTS "flashcard_reviews_select_own" ON public.flashcard_reviews;
CREATE POLICY "flashcard_reviews_select_own"
  ON public.flashcard_reviews FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcard_reviews_insert_own" ON public.flashcard_reviews;
CREATE POLICY "flashcard_reviews_insert_own"
  ON public.flashcard_reviews FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcard_reviews_update_own" ON public.flashcard_reviews;
CREATE POLICY "flashcard_reviews_update_own"
  ON public.flashcard_reviews FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcard_reviews_delete_own" ON public.flashcard_reviews;
CREATE POLICY "flashcard_reviews_delete_own"
  ON public.flashcard_reviews FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8.14 learning_progress (auth.uid() = user_id)
DROP POLICY IF EXISTS "learning_progress_select_own" ON public.learning_progress;
CREATE POLICY "learning_progress_select_own"
  ON public.learning_progress FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "learning_progress_insert_own" ON public.learning_progress;
CREATE POLICY "learning_progress_insert_own"
  ON public.learning_progress FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "learning_progress_update_own" ON public.learning_progress;
CREATE POLICY "learning_progress_update_own"
  ON public.learning_progress FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "learning_progress_delete_own" ON public.learning_progress;
CREATE POLICY "learning_progress_delete_own"
  ON public.learning_progress FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 9. SUPABASE STORAGE BUCKET & USER-FOLDER RLS POLICIES
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'study-documents',
  'study-documents',
  false,
  26214400, -- 25 MB
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/plain'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "study_documents_bucket_select_own" ON storage.objects;
CREATE POLICY "study_documents_bucket_select_own"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "study_documents_bucket_insert_own" ON storage.objects;
CREATE POLICY "study_documents_bucket_insert_own"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "study_documents_bucket_update_own" ON storage.objects;
CREATE POLICY "study_documents_bucket_update_own"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "study_documents_bucket_delete_own" ON storage.objects;
CREATE POLICY "study_documents_bucket_delete_own"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 10. OFFICIAL CURRICULUM TAXONOMY SEED (ZERO FAKE USER DATA)
-- ----------------------------------------------------------------------------

-- 10.1 Official Subjects across CBSE, ICSE, State Board, JEE, NEET, UPSC, College/University
INSERT INTO public.subjects (
  code, name, board_or_exam, education_level, grade_range, description, icon_name, is_official, sort_order
)
VALUES
  -- CBSE (Grades 6–10)
  ('cbse-math-6-10', 'Mathematics', 'CBSE', 'school', 'Grades 6–10', 'NCERT CBSE Secondary Mathematics: Algebra, Geometry, Mensuration, Trigonometry & Statistics', 'Calculator', true, 10),
  ('cbse-science-6-10', 'Science', 'CBSE', 'school', 'Grades 6–10', 'NCERT CBSE Integrated Science: Chemical Substances, World of Living, Natural Phenomena & Current', 'FlaskConical', true, 20),
  ('cbse-social-science-6-10', 'Social Science', 'CBSE', 'school', 'Grades 6–10', 'NCERT History, Geography, Political Science (Democratic Politics) & Economics', 'Globe', true, 30),
  ('cbse-english-6-10', 'English Language & Literature', 'CBSE', 'school', 'Grades 6–10', 'CBSE Reading Comprehension, Grammar, Analytical Writing & Literature', 'BookOpen', true, 40),

  -- CBSE Senior Secondary (Grades 11–12)
  ('cbse-physics-11-12', 'Physics (Class 11–12)', 'CBSE', 'school', 'Grades 11–12', 'NCERT Senior Secondary Physics: Mechanics, Electrodynamics, Optics & Modern Physics', 'Atom', true, 50),
  ('cbse-chemistry-11-12', 'Chemistry (Class 11–12)', 'CBSE', 'school', 'Grades 11–12', 'NCERT Senior Secondary Physical, Inorganic & Organic Chemistry', 'FlaskConical', true, 60),
  ('cbse-math-11-12', 'Mathematics (Class 11–12)', 'CBSE', 'school', 'Grades 11–12', 'NCERT Senior Secondary Calculus, Vectors, 3D Geometry, Algebra & Probability', 'Sigma', true, 70),
  ('cbse-biology-11-12', 'Biology (Class 11–12)', 'CBSE', 'school', 'Grades 11–12', 'NCERT Senior Secondary Cell Biology, Plant & Human Physiology, Genetics & Ecology', 'Microscope', true, 80),
  ('cbse-cs-11-12', 'Computer Science', 'CBSE', 'school', 'Grades 11–12', 'CBSE Python Programming, Computer Networks, SQL & Data Management', 'Code', true, 90),
  ('cbse-economics-11-12', 'Economics', 'CBSE', 'school', 'Grades 11–12', 'Introductory Microeconomics, Macroeconomics & Indian Economic Development', 'TrendingUp', true, 100),
  ('cbse-accountancy-11-12', 'Accountancy', 'CBSE', 'school', 'Grades 11–12', 'Financial Accounting, Partnership Accounts, Company Accounts & Cash Flow Analysis', 'FileSpreadsheet', true, 110),

  -- ICSE & ISC (Grades 6–12)
  ('icse-math-6-10', 'Mathematics', 'ICSE', 'school', 'Grades 6–10', 'CISCE ICSE Commercial Mathematics, Algebra, Geometry, Trigonometry & Mensuration', 'Calculator', true, 120),
  ('icse-physics-6-10', 'Physics', 'ICSE', 'school', 'Grades 6–10', 'CISCE ICSE Force, Work, Light, Sound, Electricity, Magnetism & Calorimetry', 'Atom', true, 130),
  ('icse-chemistry-6-10', 'Chemistry', 'ICSE', 'school', 'Grades 6–10', 'CISCE ICSE Periodic Properties, Chemical Bonding, Stoichiometry & Organic Chemistry', 'FlaskConical', true, 140),
  ('icse-biology-6-10', 'Biology', 'ICSE', 'school', 'Grades 6–10', 'CISCE ICSE Plant Physiology, Human Anatomy, Genetics & Circulatory/Nervous Systems', 'Microscope', true, 150),
  ('icse-history-civics-6-10', 'History, Civics & Geography', 'ICSE', 'school', 'Grades 6–10', 'Indian National Movement, Union Parliament/Judiciary, Contemporary World & Topography', 'Landmark', true, 160),
  ('isc-physics-11-12', 'ISC Physics (Class 11–12)', 'ICSE', 'school', 'Grades 11–12', 'CISCE ISC Mechanics, Electrostatics, Current Electricity, Optics & Atoms/Nuclei', 'Atom', true, 170),
  ('isc-chemistry-11-12', 'ISC Chemistry (Class 11–12)', 'ICSE', 'school', 'Grades 11–12', 'CISCE ISC Chemical Kinetics, Electrochemistry, Coordination Compounds & Biomolecules', 'FlaskConical', true, 180),
  ('isc-math-11-12', 'ISC Mathematics (Class 11–12)', 'ICSE', 'school', 'Grades 11–12', 'CISCE ISC Relations, Calculus, Differential Equations, Probability & Linear Programming', 'Sigma', true, 190),

  -- State Boards (Grades 6–12)
  ('state-math-6-10', 'Mathematics (Secondary)', 'State Board', 'school', 'Grades 6–10', 'State Board Secondary Curriculum: Arithmetic, Algebra, Geometry & Mensuration', 'Calculator', true, 200),
  ('state-science-6-10', 'General Science', 'State Board', 'school', 'Grades 6–10', 'State Board Secondary Physical Science & Life Science', 'FlaskConical', true, 210),
  ('state-social-6-10', 'Social Studies', 'State Board', 'school', 'Grades 6–10', 'State Board History, Civics, Geography & Regional Economics', 'Globe', true, 220),
  ('state-physics-11-12', 'Physics (Higher Secondary)', 'State Board', 'school', 'Grades 11–12', 'Higher Secondary Mechanics, Thermodynamics, Electromagnetism & Modern Physics', 'Atom', true, 230),
  ('state-chemistry-11-12', 'Chemistry (Higher Secondary)', 'State Board', 'school', 'Grades 11–12', 'Higher Secondary Physical, Inorganic & Organic Chemistry', 'FlaskConical', true, 240),
  ('state-math-11-12', 'Mathematics (Higher Secondary)', 'State Board', 'school', 'Grades 11–12', 'Higher Secondary Algebra, Trigonometry, Analytical Geometry & Calculus', 'Sigma', true, 250),
  ('state-biology-11-12', 'Biology (Higher Secondary)', 'State Board', 'school', 'Grades 11–12', 'Higher Secondary Botany & Zoology Official Curriculum', 'Microscope', true, 260),

  -- JEE (Main & Advanced)
  ('jee-physics', 'JEE Physics', 'JEE', 'competitive', 'JEE Main & Advanced', 'NTA JEE Mechanics, Rotational Dynamics, Thermodynamics, Electrodynamics, Optics & Modern Physics', 'Atom', true, 300),
  ('jee-chemistry', 'JEE Chemistry', 'JEE', 'competitive', 'JEE Main & Advanced', 'NTA JEE Physical Chemistry, Inorganic Coordination/Block Chemistry & Reaction Mechanisms', 'FlaskConical', true, 310),
  ('jee-mathematics', 'JEE Mathematics', 'JEE', 'competitive', 'JEE Main & Advanced', 'NTA JEE Complex Numbers, Matrices, Conic Sections, Differential & Integral Calculus, Vectors & 3D', 'Sigma', true, 320),

  -- NEET (UG)
  ('neet-physics', 'NEET Physics', 'NEET', 'competitive', 'NEET UG', 'NMC NEET Physics: Kinematics, Laws of Motion, Gravitation, Electrostatics, Optics & Semiconductors', 'Atom', true, 400),
  ('neet-chemistry', 'NEET Chemistry', 'NEET', 'competitive', 'NEET UG', 'NMC NEET Physical, Organic & Inorganic Chemistry', 'FlaskConical', true, 410),
  ('neet-biology', 'NEET Biology (Botany & Zoology)', 'NEET', 'competitive', 'NEET UG', 'NMC NEET Diversity in Living World, Cell Structure, Human & Plant Physiology, Genetics & Biotechnology', 'Microscope', true, 420),

  -- UPSC Civil Services Examination
  ('upsc-gs1', 'General Studies Paper I', 'UPSC', 'competitive', 'Prelims & Mains', 'Indian Heritage & Culture, Modern & World History, and Indian & World Geography', 'Landmark', true, 500),
  ('upsc-gs2', 'General Studies Paper II (Polity & IR)', 'UPSC', 'competitive', 'Prelims & Mains', 'Indian Constitution, Polity, Governance, Social Justice & International Relations', 'Scale', true, 510),
  ('upsc-gs3', 'General Studies Paper III (Economy & S&T)', 'UPSC', 'competitive', 'Prelims & Mains', 'Economic Development, Agriculture, Science & Technology, Biodiversity, Environment & Internal Security', 'TrendingUp', true, 520),
  ('upsc-gs4', 'General Studies Paper IV (Ethics)', 'UPSC', 'competitive', 'Mains', 'Ethics, Integrity, Aptitude, Emotional Intelligence, Public Service Values & Case Studies', 'Compass', true, 530),
  ('upsc-csat', 'CSAT (General Studies Paper II Prelims)', 'UPSC', 'competitive', 'Prelims', 'Comprehension, Logical Reasoning, Analytical Ability, Data Interpretation & Quantitative Numeracy', 'Brain', true, 540),
  ('upsc-essay', 'Essay Paper', 'UPSC', 'competitive', 'Mains', 'Structured Philosophical, Socio-Economic & Policy Essay Writing', 'PenTool', true, 550),

  -- College / University (STEM & Humanities)
  ('college-eng-math', 'Engineering Mathematics', 'College/University', 'college', 'UG Years 1–2', 'Linear Algebra, Multivariable Calculus, Differential Equations, Laplace/Fourier Transforms & Probability', 'Sigma', true, 600),
  ('college-dsa', 'Data Structures & Algorithms', 'College/University', 'college', 'UG Computer Science', 'Asymptotic Analysis, Trees, Graphs, Dynamic Programming, Greedy Algorithms & Hashing', 'Code', true, 610),
  ('college-os-dbms', 'Operating Systems & DBMS', 'College/University', 'college', 'UG Computer Science', 'Process Scheduling, Concurrency, Virtual Memory, Relational Algebra, Normalization & Transactions', 'Database', true, 620),
  ('college-physics', 'University Physics', 'College/University', 'college', 'UG STEM', 'Classical Mechanics, Electrodynamics, Quantum Mechanics & Statistical Thermodynamics', 'Atom', true, 630),
  ('college-chemistry', 'University Chemistry', 'College/University', 'college', 'UG STEM', 'Chemical Thermodynamics, Quantum Chemistry, Spectroscopy & Stereochemistry', 'FlaskConical', true, 640),
  ('college-economics', 'Microeconomics & Macroeconomics', 'College/University', 'college', 'UG Humanities & Commerce', 'Consumer Choice, Game Theory, Market Structures, IS-LM, Fiscal/Monetary Policy & Growth Models', 'TrendingUp', true, 650),
  ('college-psychology', 'Cognitive Psychology & Research Methods', 'College/University', 'college', 'UG Humanities', 'Memory, Attention, Problem Solving, Learning Theories & Experimental Design/Statistics', 'Brain', true, 660)
ON CONFLICT (code) DO NOTHING;

-- 10.2 Official Core Topics across seeded subjects
WITH topic_seed (subject_code, code, name, chapter_number, grade_or_paper, description, sort_order) AS (
  VALUES
    -- CBSE 6-10 Math & Science
    ('cbse-math-6-10', 'cbse-math-quad-eq', 'Quadratic Equations', 4, 'Class 10', 'Standard form, factorization, nature of roots, and discriminant applications', 10),
    ('cbse-math-6-10', 'cbse-math-arith-prog', 'Arithmetic Progressions', 5, 'Class 10', 'nth term and sum of first n terms of an Arithmetic Progression', 20),
    ('cbse-math-6-10', 'cbse-math-triangles', 'Triangles & Similarity', 6, 'Class 10', 'Basic Proportionality Theorem (Thales Theorem) and criteria for similarity of triangles', 30),
    ('cbse-math-6-10', 'cbse-math-trigonometry', 'Introduction to Trigonometry', 8, 'Class 10', 'Trigonometric ratios, standard angles, and trigonometric identities', 40),
    ('cbse-science-6-10', 'cbse-sci-chem-reactions', 'Chemical Reactions and Equations', 1, 'Class 10', 'Balanced chemical equations, combination, decomposition, displacement, and redox reactions', 10),
    ('cbse-science-6-10', 'cbse-sci-life-processes', 'Life Processes', 5, 'Class 10', 'Nutrition, respiration, transport, and excretion in plants and humans', 20),
    ('cbse-science-6-10', 'cbse-sci-light-optics', 'Light – Reflection and Refraction', 9, 'Class 10', 'Spherical mirrors, mirror/lens formulas, magnification, and Snell''s law of refraction', 30),
    ('cbse-science-6-10', 'cbse-sci-electricity', 'Electricity', 11, 'Class 10', 'Ohm''s law, series/parallel resistance networks, Joule''s heating, and electric power', 40),

    -- CBSE 11-12 Physics, Chemistry, Math, Biology
    ('cbse-physics-11-12', 'cbse-phy-rotational', 'System of Particles and Rotational Motion', 7, 'Class 11', 'Centre of mass, torque, angular momentum, moment of inertia, and rolling motion', 10),
    ('cbse-physics-11-12', 'cbse-phy-electrostatics', 'Electric Charges, Fields & Potential', 1, 'Class 12', 'Coulomb''s law, Gauss''s theorem, electric dipole, equipotential surfaces, and capacitance', 20),
    ('cbse-physics-11-12', 'cbse-phy-current', 'Current Electricity', 3, 'Class 12', 'Drift velocity, Ohm''s law, Kirchhoff''s rules, Wheatstone bridge, and EMF cells', 30),
    ('cbse-chemistry-11-12', 'cbse-chem-thermodynamics', 'Chemical Thermodynamics', 5, 'Class 11', 'First & second laws, enthalpy, Hess''s law, entropy, and Gibbs free energy', 10),
    ('cbse-chemistry-11-12', 'cbse-chem-electrochem', 'Electrochemistry', 2, 'Class 12', 'Galvanic cells, Nernst equation, conductance, Kohlrausch''s law, and Faraday''s laws', 20),
    ('cbse-math-11-12', 'cbse-math12-calculus', 'Continuity, Differentiability & Applications of Derivatives', 5, 'Class 12', 'Chain rule, implicit/logarithmic differentiation, maxima & minima, and rate of change', 10),
    ('cbse-math-11-12', 'cbse-math12-integrals', 'Integrals & Differential Equations', 7, 'Class 12', 'Indefinite/definite integration, integration by parts, and first-order differential equations', 20),
    ('cbse-biology-11-12', 'cbse-bio-genetics', 'Principles of Inheritance and Molecular Basis', 5, 'Class 12', 'Mendelian inheritance, linkage, DNA replication, transcription, translation, and lac operon', 10),

    -- ICSE & ISC
    ('icse-physics-6-10', 'icse-phy-force-work', 'Force, Work, Power and Energy', 1, 'Class 10', 'Moment of force, principle of moments, centre of gravity, mechanical energy conservation', 10),
    ('icse-chemistry-6-10', 'icse-chem-mole-stoich', 'Mole Concept and Stoichiometry', 5, 'Class 10', 'Gay-Lussac''s law, Avogadro''s law, empirical/molecular formula, and vapour density', 10),
    ('icse-math-6-10', 'icse-math-mensuration', 'Mensuration & Trigonometry', 17, 'Class 10', 'Cylinders, cones, spheres, trigonometric identities, and heights & distances', 10),

    -- State Board
    ('state-math-6-10', 'state-math-algebra-geo', 'Algebra, Coordinate Geometry & Trigonometry', 1, 'Class 10', 'Linear equations, polynomials, coordinate distance/section formulas, and right-triangle trigonometry', 10),
    ('state-science-6-10', 'state-sci-core', 'Matter, Motion, Electricity & Living Systems', 1, 'Class 10', 'Laws of motion, atomic structure, electric circuits, and cellular biology', 10),

    -- JEE Physics, Chemistry, Mathematics
    ('jee-physics', 'jee-phy-mechanics', 'Mechanics & Rotational Dynamics', 1, 'JEE Main & Advanced', 'Kinematics, Newton''s laws with friction, work-energy, impulse-momentum, moment of inertia & rolling', 10),
    ('jee-physics', 'jee-phy-electrodynamics', 'Electrostatics, Current, Magnetism & EMI', 2, 'JEE Main & Advanced', 'Gauss''s law, RC circuits, Biot-Savart/Ampere''s law, Lorentz force, Faraday''s law & LCR AC circuits', 20),
    ('jee-physics', 'jee-phy-optics-modern', 'Geometrical/Wave Optics & Modern Physics', 3, 'JEE Main & Advanced', 'Refraction at curved surfaces, YDSE interference, photoelectric effect, Bohr model & nuclear physics', 30),
    ('jee-chemistry', 'jee-chem-physical', 'Physical Chemistry: Equilibrium, Kinetics & Electrochemistry', 1, 'JEE Main & Advanced', 'Ionic/chemical equilibrium, pH buffers, integrated rate laws, Arrhenius equation & Nernst cell potentials', 10),
    ('jee-chemistry', 'jee-chem-organic', 'Organic Chemistry: GOC, Stereochemistry & Reaction Mechanisms', 2, 'JEE Main & Advanced', 'Electronic effects, optical/geometrical isomerism, SN1/SN2/E1/E2, carbonyl condensations & named reactions', 20),
    ('jee-chemistry', 'jee-chem-inorganic', 'Inorganic Chemistry: Chemical Bonding & Coordination Compounds', 3, 'JEE Main & Advanced', 'VSEPR, hybridization, MOT, Crystal Field Theory, isomerism in complexes & d/f-block properties', 30),
    ('jee-mathematics', 'jee-math-calculus', 'Differential & Integral Calculus', 1, 'JEE Main & Advanced', 'Limits, continuity, monotonicity, definite integrals, area under curves & differential equations', 10),
    ('jee-mathematics', 'jee-math-algebra', 'Complex Numbers, Matrices, Permutations & Probability', 2, 'JEE Main & Advanced', 'De Moivre''s theorem, system of linear equations, combinatorics, Bayes'' theorem & binomial theorem', 20),
    ('jee-mathematics', 'jee-math-coord-3d', 'Conic Sections, Vectors & 3D Geometry', 3, 'JEE Main & Advanced', 'Parabola, ellipse, hyperbola, scalar/vector triple products, lines & skew lines in 3D space', 30),

    -- NEET Physics, Chemistry, Biology
    ('neet-physics', 'neet-phy-mechanics-thermo', 'Mechanics, Gravitation & Thermodynamics', 1, 'NEET UG', 'Laws of motion, rotational motion, orbital velocity, kinetic theory of gases & Carnot cycle', 10),
    ('neet-physics', 'neet-phy-electro-optics', 'Electrodynamics, Optics & Modern Physics', 2, 'NEET UG', 'Capacitors, Wheatstone/meter bridge, magnetic effects, ray optics, logic gates & radioactive decay', 20),
    ('neet-chemistry', 'neet-chem-core', 'Mole Concept, Thermodynamics, Equilibrium & Biomolecules', 1, 'NEET UG', 'Stoichiometry, chemical energetics, electrochemistry, hydrocarbons, haloalkanes & biomolecules', 10),
    ('neet-biology', 'neet-bio-physiology', 'Human & Plant Physiology', 1, 'NEET UG', 'Photosynthesis, plant respiration, breathing, body fluids, excretory, neural & endocrine coordination', 10),
    ('neet-biology', 'neet-bio-genetics-biotech', 'Cell Biology, Genetics & Biotechnology', 2, 'NEET UG', 'Cell cycle/meiosis, Mendelian & molecular inheritance, recombinant DNA technology & ecology', 20),

    -- UPSC
    ('upsc-gs1', 'upsc-gs1-modern-history', 'Modern Indian History & Freedom Struggle', 1, 'GS Paper I', '18th-century transition, social reform movements, phases of the Indian National Movement & post-independence consolidation', 10),
    ('upsc-gs1', 'upsc-gs1-geography', 'Physical, Human & Indian Geography', 2, 'GS Paper I', 'Geomorphology, climatology, Indian monsoon, drainage systems, resources & industrial location', 20),
    ('upsc-gs2', 'upsc-gs2-constitution', 'Indian Constitution, Federalism & Parliamentary System', 1, 'GS Paper II', 'Fundamental Rights, DPSPs, Constitutional bodies, separation of powers, judicial review & amendments', 10),
    ('upsc-gs3', 'upsc-gs3-economy-env', 'Indian Economy, Inclusive Growth & Environment', 1, 'GS Paper III', 'Budgeting, monetary/fiscal policy, cropping patterns, climate change conventions & EIA', 10),
    ('upsc-gs4', 'upsc-gs4-ethics-cases', 'Ethics, Public Service Values & Case Studies', 1, 'GS Paper IV', 'Moral thinkers, attitude, foundational civil service values, probity in governance & ethical dilemmas', 10),
    ('upsc-csat', 'upsc-csat-reasoning-quant', 'Reading Comprehension, Logical Reasoning & Numeracy', 1, 'Prelims Paper II', 'Critical inference passages, syllogisms, number systems, permutations & data sufficiency', 10),

    -- College / University
    ('college-eng-math', 'college-math-linear-alg', 'Linear Algebra & Eigenvalue Problems', 1, 'UG Year 1', 'Vector spaces, rank-nullity, eigenvalues/eigenvectors, diagonalization & orthogonal projections', 10),
    ('college-dsa', 'college-dsa-graphs-dp', 'Graphs, Trees & Dynamic Programming', 1, 'UG CS', 'BFS/DFS, Dijkstra, MST, optimal substructure, overlapping subproblems & memoization/tabulation', 10),
    ('college-os-dbms', 'college-dbms-transactions', 'Relational Normalization, Indexing & ACID Transactions', 1, 'UG CS', 'BCNF/3NF, B+ Trees, concurrency control, two-phase locking & MVCC isolation levels', 10),
    ('college-economics', 'college-econ-micro-macro', 'Consumer Theory, Market Equilibrium & Macroeconomic Policy', 1, 'UG Economics', 'Utility maximization, Slutsky equation, Oligopoly/Nash equilibrium, IS-LM & open-economy macroeconomics', 10)
)
INSERT INTO public.topics (
  subject_id, code, name, chapter_number, grade_or_paper, description, is_official, sort_order
)
SELECT
  s.id,
  ts.code,
  ts.name,
  ts.chapter_number,
  ts.grade_or_paper,
  ts.description,
  true,
  ts.sort_order
FROM topic_seed AS ts
INNER JOIN public.subjects AS s ON s.code = ts.subject_code
ON CONFLICT (code) DO NOTHING;

COMMIT;
