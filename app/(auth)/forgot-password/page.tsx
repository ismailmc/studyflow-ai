import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';
import { isSupabaseConfigured } from '@/lib/supabase/env';

export const metadata: Metadata = {
  title: 'Forgot Password · StudyFlow',
  description: 'Request a secure password reset link for your StudyFlow account.',
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm supabaseConfigured={isSupabaseConfigured()} />;
}
