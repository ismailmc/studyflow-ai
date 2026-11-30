import type { Metadata } from 'next';
import { SignupForm } from '@/components/auth/signup-form';
import { isSupabaseConfigured } from '@/lib/supabase/env';

export const metadata: Metadata = {
  title: 'Create Account · StudyFlow',
  description:
    'Create your StudyFlow student account personalised to your board, exam, and thinking language.',
};

export default function SignupPage() {
  return <SignupForm supabaseConfigured={isSupabaseConfigured()} />;
}
