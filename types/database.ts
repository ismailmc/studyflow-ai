export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type EducationLevel = 'school' | 'college' | 'competitive'

export type AgeGroup = 'under_13' | '13_to_17' | '18_plus'

export type ThinkingMode =
  | 'cohesive'
  | 'deep_think_aloud'
  | 'creative_ideation'
  | 'solo_focus'

export type ExplanationStyle =
  | 'simple'
  | 'step_by_step'
  | 'exam_shortcut'
  | 'first_principles'
  | 'option_elimination'
  | 'similar_question'

export type MistakeCategory =
  | 'Conceptual mistake'
  | 'Formula mistake'
  | 'Calculation mistake'
  | 'Misreading the question'
  | 'Incorrect assumption'
  | 'Logical reasoning error'
  | 'Careless mistake'

export type VoiceProvider = 'gemini_live' | 'browser_speech' | 'text_only'

export type VoiceTranscriptProvider =
  | 'gemini_live'
  | 'browser_speech'
  | 'manual_text'

export type DocumentFileType = 'pdf' | 'docx' | 'pptx' | 'image' | 'txt'

export type DocumentProcessingStatus =
  | 'pending'
  | 'processing'
  | 'ready'
  | 'failed'

export type StudySessionStatus =
  | 'active'
  | 'paused'
  | 'completed'
  | 'abandoned'

export type QuestionType =
  | 'mcq'
  | 'numerical'
  | 'subjective'
  | 'derivation'
  | 'case_study'

export type QuestionStatus =
  | 'in_progress'
  | 'completed'
  | 'skipped'
  | 'needs_review'

export type SessionMessageRole = 'user' | 'assistant' | 'system'

export type SessionMessageType =
  | 'reasoning'
  | 'hint'
  | 'formula_correction'
  | 'question'
  | 'explanation'
  | 'bookmark'
  | 'summary'

export type InteractionSignal =
  | 'thinking'
  | 'pause'
  | 'uncertainty'
  | 'misconception'
  | 'repeated_confusion'
  | 'help_request'
  | 'bookmark'

export type FlashcardStatus = 'new' | 'learning' | 'review' | 'mastered'

export type FlashcardResponseMode = 'voice' | 'text' | 'self_rated'

export type FlashcardRating = 'review_again' | 'hard' | 'good' | 'mastered'

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string | null
          full_name: string | null
          avatar_url: string | null
          education_level: EducationLevel | null
          class_or_year: string | null
          board_or_exam: string | null
          state_board_name: string | null
          age_group: AgeGroup | null
          is_minor: boolean
          minor_privacy_consent: boolean
          minor_consent_timestamp: string | null
          onboarding_completed: boolean
          current_streak_days: number
          longest_streak_days: number
          last_study_date: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email?: string | null
          full_name?: string | null
          avatar_url?: string | null
          education_level?: EducationLevel | null
          class_or_year?: string | null
          board_or_exam?: string | null
          state_board_name?: string | null
          age_group?: AgeGroup | null
          is_minor?: boolean
          minor_privacy_consent?: boolean
          minor_consent_timestamp?: string | null
          onboarding_completed?: boolean
          current_streak_days?: number
          longest_streak_days?: number
          last_study_date?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string | null
          full_name?: string | null
          avatar_url?: string | null
          education_level?: EducationLevel | null
          class_or_year?: string | null
          board_or_exam?: string | null
          state_board_name?: string | null
          age_group?: AgeGroup | null
          is_minor?: boolean
          minor_privacy_consent?: boolean
          minor_consent_timestamp?: string | null
          onboarding_completed?: boolean
          current_streak_days?: number
          longest_streak_days?: number
          last_study_date?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_preferences: {
        Row: {
          id: string
          user_id: string
          preferred_subject_ids: string[]
          preferred_subjects: string[]
          thinking_language: string
          default_thinking_mode: ThinkingMode
          default_explanation_style: ExplanationStyle
          default_time_budget_minutes: number
          daily_goal_minutes: number
          voice_provider_preference: VoiceProvider
          voice_auto_play: boolean
          voice_speed: number
          retain_transcripts: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          preferred_subject_ids?: string[]
          preferred_subjects?: string[]
          thinking_language?: string
          default_thinking_mode?: ThinkingMode
          default_explanation_style?: ExplanationStyle
          default_time_budget_minutes?: number
          daily_goal_minutes?: number
          voice_provider_preference?: VoiceProvider
          voice_auto_play?: boolean
          voice_speed?: number
          retain_transcripts?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          preferred_subject_ids?: string[]
          preferred_subjects?: string[]
          thinking_language?: string
          default_thinking_mode?: ThinkingMode
          default_explanation_style?: ExplanationStyle
          default_time_budget_minutes?: number
          daily_goal_minutes?: number
          voice_provider_preference?: VoiceProvider
          voice_auto_play?: boolean
          voice_speed?: number
          retain_transcripts?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'user_preferences_user_id_fkey'
            columns: ['user_id']
            isOneToOne: true
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      subjects: {
        Row: {
          id: string
          code: string
          name: string
          board_or_exam: string
          education_level: EducationLevel
          grade_range: string | null
          description: string | null
          icon_name: string | null
          is_official: boolean
          sort_order: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          code: string
          name: string
          board_or_exam: string
          education_level: EducationLevel
          grade_range?: string | null
          description?: string | null
          icon_name?: string | null
          is_official?: boolean
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          code?: string
          name?: string
          board_or_exam?: string
          education_level?: EducationLevel
          grade_range?: string | null
          description?: string | null
          icon_name?: string | null
          is_official?: boolean
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      topics: {
        Row: {
          id: string
          subject_id: string
          code: string
          name: string
          chapter_number: number | null
          grade_or_paper: string | null
          description: string | null
          is_official: boolean
          sort_order: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          subject_id: string
          code: string
          name: string
          chapter_number?: number | null
          grade_or_paper?: string | null
          description?: string | null
          is_official?: boolean
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          subject_id?: string
          code?: string
          name?: string
          chapter_number?: number | null
          grade_or_paper?: string | null
          description?: string | null
          is_official?: boolean
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'topics_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
        ]
      }
      study_documents: {
        Row: {
          id: string
          user_id: string
          subject_id: string | null
          topic_id: string | null
          title: string
          file_name: string
          file_type: DocumentFileType
          mime_type: string
          file_size_bytes: number
          storage_path: string
          page_count: number | null
          processing_status: DocumentProcessingStatus
          processing_error: string | null
          summary: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          subject_id?: string | null
          topic_id?: string | null
          title: string
          file_name: string
          file_type: DocumentFileType
          mime_type: string
          file_size_bytes: number
          storage_path: string
          page_count?: number | null
          processing_status?: DocumentProcessingStatus
          processing_error?: string | null
          summary?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          subject_id?: string | null
          topic_id?: string | null
          title?: string
          file_name?: string
          file_type?: DocumentFileType
          mime_type?: string
          file_size_bytes?: number
          storage_path?: string
          page_count?: number | null
          processing_status?: DocumentProcessingStatus
          processing_error?: string | null
          summary?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'study_documents_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_documents_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_documents_topic_id_fkey'
            columns: ['topic_id']
            isOneToOne: false
            referencedRelation: 'topics'
            referencedColumns: ['id']
          },
        ]
      }
      document_chunks: {
        Row: {
          id: string
          document_id: string
          user_id: string
          chunk_index: number
          page_number: number | null
          content: string
          token_count: number | null
          embedding: number[] | string | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          document_id: string
          user_id: string
          chunk_index: number
          page_number?: number | null
          content: string
          token_count?: number | null
          embedding?: number[] | string | null
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          document_id?: string
          user_id?: string
          chunk_index?: number
          page_number?: number | null
          content?: string
          token_count?: number | null
          embedding?: number[] | string | null
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'document_chunks_document_id_fkey'
            columns: ['document_id']
            isOneToOne: false
            referencedRelation: 'study_documents'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'document_chunks_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      study_sessions: {
        Row: {
          id: string
          user_id: string
          subject_id: string | null
          topic_id: string | null
          title: string
          education_level: EducationLevel | null
          board_or_exam: string | null
          thinking_mode: ThinkingMode
          explanation_style: ExplanationStyle
          thinking_language: string
          time_budget_minutes: number
          status: StudySessionStatus
          is_assisted: boolean
          duration_seconds: number
          questions_attempted: number
          questions_completed: number
          learning_takeaway: string | null
          started_at: string
          ended_at: string | null
          last_active_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          subject_id?: string | null
          topic_id?: string | null
          title?: string
          education_level?: EducationLevel | null
          board_or_exam?: string | null
          thinking_mode?: ThinkingMode
          explanation_style?: ExplanationStyle
          thinking_language?: string
          time_budget_minutes?: number
          status?: StudySessionStatus
          is_assisted?: boolean
          duration_seconds?: number
          questions_attempted?: number
          questions_completed?: number
          learning_takeaway?: string | null
          started_at?: string
          ended_at?: string | null
          last_active_at?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          subject_id?: string | null
          topic_id?: string | null
          title?: string
          education_level?: EducationLevel | null
          board_or_exam?: string | null
          thinking_mode?: ThinkingMode
          explanation_style?: ExplanationStyle
          thinking_language?: string
          time_budget_minutes?: number
          status?: StudySessionStatus
          is_assisted?: boolean
          duration_seconds?: number
          questions_attempted?: number
          questions_completed?: number
          learning_takeaway?: string | null
          started_at?: string
          ended_at?: string | null
          last_active_at?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'study_sessions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_sessions_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_sessions_topic_id_fkey'
            columns: ['topic_id']
            isOneToOne: false
            referencedRelation: 'topics'
            referencedColumns: ['id']
          },
        ]
      }
      study_questions: {
        Row: {
          id: string
          session_id: string
          user_id: string
          subject_id: string | null
          topic_id: string | null
          question_index: number
          question_text: string
          question_type: QuestionType
          options: Json | null
          correct_answer: string | null
          student_answer: string | null
          source_image_path: string | null
          source_document_id: string | null
          status: QuestionStatus
          is_correct: boolean | null
          used_hints_count: number
          solved_independently: boolean
          time_spent_seconds: number
          time_budget_seconds: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          session_id: string
          user_id: string
          subject_id?: string | null
          topic_id?: string | null
          question_index?: number
          question_text: string
          question_type?: QuestionType
          options?: Json | null
          correct_answer?: string | null
          student_answer?: string | null
          source_image_path?: string | null
          source_document_id?: string | null
          status?: QuestionStatus
          is_correct?: boolean | null
          used_hints_count?: number
          solved_independently?: boolean
          time_spent_seconds?: number
          time_budget_seconds?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          session_id?: string
          user_id?: string
          subject_id?: string | null
          topic_id?: string | null
          question_index?: number
          question_text?: string
          question_type?: QuestionType
          options?: Json | null
          correct_answer?: string | null
          student_answer?: string | null
          source_image_path?: string | null
          source_document_id?: string | null
          status?: QuestionStatus
          is_correct?: boolean | null
          used_hints_count?: number
          solved_independently?: boolean
          time_spent_seconds?: number
          time_budget_seconds?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'study_questions_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'study_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_questions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_questions_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_questions_topic_id_fkey'
            columns: ['topic_id']
            isOneToOne: false
            referencedRelation: 'topics'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_questions_source_document_id_fkey'
            columns: ['source_document_id']
            isOneToOne: false
            referencedRelation: 'study_documents'
            referencedColumns: ['id']
          },
        ]
      }
      study_session_messages: {
        Row: {
          id: string
          session_id: string
          question_id: string | null
          user_id: string
          role: SessionMessageRole
          message_type: SessionMessageType
          content: string
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          session_id: string
          question_id?: string | null
          user_id: string
          role: SessionMessageRole
          message_type?: SessionMessageType
          content: string
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          session_id?: string
          question_id?: string | null
          user_id?: string
          role?: SessionMessageRole
          message_type?: SessionMessageType
          content?: string
          metadata?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'study_session_messages_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'study_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_session_messages_question_id_fkey'
            columns: ['question_id']
            isOneToOne: false
            referencedRelation: 'study_questions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_session_messages_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      voice_transcripts: {
        Row: {
          id: string
          session_id: string
          question_id: string | null
          user_id: string
          speaker: 'student' | 'assistant'
          raw_transcript: string
          normalized_transcript: string | null
          detected_language: string | null
          formula_fixes: Json
          interaction_signal: InteractionSignal | null
          duration_ms: number | null
          provider: VoiceTranscriptProvider
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          session_id: string
          question_id?: string | null
          user_id: string
          speaker: 'student' | 'assistant'
          raw_transcript: string
          normalized_transcript?: string | null
          detected_language?: string | null
          formula_fixes?: Json
          interaction_signal?: InteractionSignal | null
          duration_ms?: number | null
          provider?: VoiceTranscriptProvider
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          session_id?: string
          question_id?: string | null
          user_id?: string
          speaker?: 'student' | 'assistant'
          raw_transcript?: string
          normalized_transcript?: string | null
          detected_language?: string | null
          formula_fixes?: Json
          interaction_signal?: InteractionSignal | null
          duration_ms?: number | null
          provider?: VoiceTranscriptProvider
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'voice_transcripts_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'study_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'voice_transcripts_question_id_fkey'
            columns: ['question_id']
            isOneToOne: false
            referencedRelation: 'study_questions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'voice_transcripts_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      study_notes: {
        Row: {
          id: string
          user_id: string
          session_id: string | null
          question_id: string | null
          subject_id: string | null
          topic_id: string | null
          title: string
          subject_name: string | null
          topic_name: string | null
          original_question: string | null
          my_mistake: string | null
          why_i_made_the_mistake: string | null
          correct_concept: string | null
          important_formula: string | null
          what_to_remember: string | null
          revision_question: string | null
          tags: string[]
          is_auto_drafted: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          session_id?: string | null
          question_id?: string | null
          subject_id?: string | null
          topic_id?: string | null
          title: string
          subject_name?: string | null
          topic_name?: string | null
          original_question?: string | null
          my_mistake?: string | null
          why_i_made_the_mistake?: string | null
          correct_concept?: string | null
          important_formula?: string | null
          what_to_remember?: string | null
          revision_question?: string | null
          tags?: string[]
          is_auto_drafted?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          session_id?: string | null
          question_id?: string | null
          subject_id?: string | null
          topic_id?: string | null
          title?: string
          subject_name?: string | null
          topic_name?: string | null
          original_question?: string | null
          my_mistake?: string | null
          why_i_made_the_mistake?: string | null
          correct_concept?: string | null
          important_formula?: string | null
          what_to_remember?: string | null
          revision_question?: string | null
          tags?: string[]
          is_auto_drafted?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'study_notes_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_notes_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'study_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_notes_question_id_fkey'
            columns: ['question_id']
            isOneToOne: false
            referencedRelation: 'study_questions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_notes_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_notes_topic_id_fkey'
            columns: ['topic_id']
            isOneToOne: false
            referencedRelation: 'topics'
            referencedColumns: ['id']
          },
        ]
      }
      mistake_records: {
        Row: {
          id: string
          user_id: string
          session_id: string | null
          question_id: string | null
          note_id: string | null
          subject_id: string | null
          topic_id: string | null
          mistake_category: MistakeCategory
          question_excerpt: string | null
          what_went_wrong: string
          root_cause: string | null
          correct_approach: string | null
          occurrence_count: number
          is_resolved: boolean
          last_occurred_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          session_id?: string | null
          question_id?: string | null
          note_id?: string | null
          subject_id?: string | null
          topic_id?: string | null
          mistake_category: MistakeCategory
          question_excerpt?: string | null
          what_went_wrong: string
          root_cause?: string | null
          correct_approach?: string | null
          occurrence_count?: number
          is_resolved?: boolean
          last_occurred_at?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          session_id?: string | null
          question_id?: string | null
          note_id?: string | null
          subject_id?: string | null
          topic_id?: string | null
          mistake_category?: MistakeCategory
          question_excerpt?: string | null
          what_went_wrong?: string
          root_cause?: string | null
          correct_approach?: string | null
          occurrence_count?: number
          is_resolved?: boolean
          last_occurred_at?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'mistake_records_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'mistake_records_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'study_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'mistake_records_question_id_fkey'
            columns: ['question_id']
            isOneToOne: false
            referencedRelation: 'study_questions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'mistake_records_note_id_fkey'
            columns: ['note_id']
            isOneToOne: false
            referencedRelation: 'study_notes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'mistake_records_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'mistake_records_topic_id_fkey'
            columns: ['topic_id']
            isOneToOne: false
            referencedRelation: 'topics'
            referencedColumns: ['id']
          },
        ]
      }
      flashcards: {
        Row: {
          id: string
          user_id: string
          subject_id: string | null
          topic_id: string | null
          source_note_id: string | null
          source_document_id: string | null
          front: string
          back: string
          hint: string | null
          explanation: string | null
          ease_factor: number
          interval_days: number
          repetitions: number
          lapses: number
          status: FlashcardStatus
          next_review_at: string
          last_reviewed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          subject_id?: string | null
          topic_id?: string | null
          source_note_id?: string | null
          source_document_id?: string | null
          front: string
          back: string
          hint?: string | null
          explanation?: string | null
          ease_factor?: number
          interval_days?: number
          repetitions?: number
          lapses?: number
          status?: FlashcardStatus
          next_review_at?: string
          last_reviewed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          subject_id?: string | null
          topic_id?: string | null
          source_note_id?: string | null
          source_document_id?: string | null
          front?: string
          back?: string
          hint?: string | null
          explanation?: string | null
          ease_factor?: number
          interval_days?: number
          repetitions?: number
          lapses?: number
          status?: FlashcardStatus
          next_review_at?: string
          last_reviewed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'flashcards_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'flashcards_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'flashcards_topic_id_fkey'
            columns: ['topic_id']
            isOneToOne: false
            referencedRelation: 'topics'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'flashcards_source_note_id_fkey'
            columns: ['source_note_id']
            isOneToOne: false
            referencedRelation: 'study_notes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'flashcards_source_document_id_fkey'
            columns: ['source_document_id']
            isOneToOne: false
            referencedRelation: 'study_documents'
            referencedColumns: ['id']
          },
        ]
      }
      flashcard_reviews: {
        Row: {
          id: string
          flashcard_id: string
          user_id: string
          response_mode: FlashcardResponseMode
          student_answer: string | null
          ai_evaluation: string | null
          rating: FlashcardRating
          quality_score: number
          previous_interval_days: number
          new_interval_days: number
          previous_ease_factor: number
          new_ease_factor: number
          time_taken_seconds: number | null
          reviewed_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          flashcard_id: string
          user_id: string
          response_mode?: FlashcardResponseMode
          student_answer?: string | null
          ai_evaluation?: string | null
          rating: FlashcardRating
          quality_score: number
          previous_interval_days?: number
          new_interval_days?: number
          previous_ease_factor?: number
          new_ease_factor?: number
          time_taken_seconds?: number | null
          reviewed_at?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          flashcard_id?: string
          user_id?: string
          response_mode?: FlashcardResponseMode
          student_answer?: string | null
          ai_evaluation?: string | null
          rating?: FlashcardRating
          quality_score?: number
          previous_interval_days?: number
          new_interval_days?: number
          previous_ease_factor?: number
          new_ease_factor?: number
          time_taken_seconds?: number | null
          reviewed_at?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'flashcard_reviews_flashcard_id_fkey'
            columns: ['flashcard_id']
            isOneToOne: false
            referencedRelation: 'flashcards'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'flashcard_reviews_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      learning_progress: {
        Row: {
          id: string
          user_id: string
          subject_id: string
          topic_id: string | null
          estimated_mastery_score: number
          tested_performance_score: number
          sessions_count: number
          total_study_seconds: number
          questions_attempted: number
          questions_completed: number
          solo_questions_completed: number
          mistakes_count: number
          repeated_mistakes_count: number
          flashcards_total: number
          flashcards_mastered: number
          last_studied_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          subject_id: string
          topic_id?: string | null
          estimated_mastery_score?: number
          tested_performance_score?: number
          sessions_count?: number
          total_study_seconds?: number
          questions_attempted?: number
          questions_completed?: number
          solo_questions_completed?: number
          mistakes_count?: number
          repeated_mistakes_count?: number
          flashcards_total?: number
          flashcards_mastered?: number
          last_studied_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          subject_id?: string
          topic_id?: string | null
          estimated_mastery_score?: number
          tested_performance_score?: number
          sessions_count?: number
          total_study_seconds?: number
          questions_attempted?: number
          questions_completed?: number
          solo_questions_completed?: number
          mistakes_count?: number
          repeated_mistakes_count?: number
          flashcards_total?: number
          flashcards_mastered?: number
          last_studied_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'learning_progress_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'learning_progress_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'learning_progress_topic_id_fkey'
            columns: ['topic_id']
            isOneToOne: false
            referencedRelation: 'topics'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      match_document_chunks: {
        Args: {
          query_embedding: number[] | string
          match_threshold?: number
          match_count?: number
          filter_document_id?: string | null
        }
        Returns: Array<{
          id: string
          document_id: string
          chunk_index: number
          page_number: number | null
          content: string
          metadata: Json
          similarity: number
        }>
      }
    }
    Enums: {
      education_level: EducationLevel
      age_group: AgeGroup
      thinking_mode: ThinkingMode
      explanation_style: ExplanationStyle
      mistake_category: MistakeCategory
      voice_provider: VoiceProvider
      voice_transcript_provider: VoiceTranscriptProvider
      document_file_type: DocumentFileType
      document_processing_status: DocumentProcessingStatus
      study_session_status: StudySessionStatus
      question_type: QuestionType
      question_status: QuestionStatus
      session_message_role: SessionMessageRole
      session_message_type: SessionMessageType
      interaction_signal: InteractionSignal
      flashcard_status: FlashcardStatus
      flashcard_response_mode: FlashcardResponseMode
      flashcard_rating: FlashcardRating
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

export type PublicSchema = Database['public']

export type Tables<T extends keyof PublicSchema['Tables']> =
  PublicSchema['Tables'][T]['Row']

export type TablesInsert<T extends keyof PublicSchema['Tables']> =
  PublicSchema['Tables'][T]['Insert']

export type TablesUpdate<T extends keyof PublicSchema['Tables']> =
  PublicSchema['Tables'][T]['Update']

export type Enums<T extends keyof PublicSchema['Enums']> =
  PublicSchema['Enums'][T]

export type Profile = Tables<'profiles'>
export type UserPreferences = Tables<'user_preferences'>
export type Subject = Tables<'subjects'>
export type Topic = Tables<'topics'>
export type StudyDocument = Tables<'study_documents'>
export type DocumentChunk = Tables<'document_chunks'>
export type StudySession = Tables<'study_sessions'>
export type StudyQuestion = Tables<'study_questions'>
export type StudySessionMessage = Tables<'study_session_messages'>
export type VoiceTranscript = Tables<'voice_transcripts'>
export type StudyNote = Tables<'study_notes'>
export type MistakeRecord = Tables<'mistake_records'>
export type Flashcard = Tables<'flashcards'>
export type FlashcardReview = Tables<'flashcard_reviews'>
export type LearningProgress = Tables<'learning_progress'>
