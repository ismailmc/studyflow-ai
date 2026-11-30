import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';
import { isSupabaseConfigured } from '@/lib/supabase/env';

export const metadata: Metadata = {
  title: 'Set New Password · StudyFlow',
  description: 'Choose a new password for your StudyFlow account.',
};

export default function ResetPasswordPage() {
  return <ResetPasswordForm supabaseConfigured={isSupabaseConfigured()} />;
}
