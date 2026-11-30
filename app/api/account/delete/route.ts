import { NextResponse, type NextRequest } from 'next/server';
import { createClient as createSupabaseAdminClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import type { Database } from '@/types/database';

const STUDY_DOCUMENTS_BUCKET = 'study-documents';

const DeleteAccountSchema = z.object({
  confirmation: z
    .string()
    .trim()
    .refine((val) => val === 'DELETE MY ACCOUNT', {
      message: 'Please type DELETE MY ACCOUNT exactly to confirm.',
    }),
});

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase is not configured in this environment.' },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = DeleteAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          'Confirmation text must be DELETE MY ACCOUNT.',
      },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Authentication required to delete your account.' },
      { status: 401 }
    );
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const adminClient =
    serviceRoleKey && supabaseUrl
      ? createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, {
          auth: {
            autoRefreshToken: false,
            persistSession: false,
          },
        })
      : null;

  const dbClient = adminClient ?? supabase;
  const storageWarnings: string[] = [];

  try {
    // 1. Collect all storage object paths belonging to this user
    const storagePaths = new Set<string>();

    const { data: userDocs } = await dbClient
      .from('study_documents')
      .select('storage_path')
      .eq('user_id', user.id);

    if (userDocs) {
      for (const doc of userDocs) {
        if (doc.storage_path) {
          storagePaths.add(doc.storage_path);
        }
      }
    }

    const { data: listedFiles } = await dbClient.storage
      .from(STUDY_DOCUMENTS_BUCKET)
      .list(user.id, { limit: 1000 });

    if (listedFiles) {
      for (const file of listedFiles) {
        if (file.name) {
          storagePaths.add(`${user.id}/${file.name}`);
        }
      }
    }

    if (storagePaths.size > 0) {
      const { error: removeError } = await dbClient.storage
        .from(STUDY_DOCUMENTS_BUCKET)
        .remove(Array.from(storagePaths));

      if (removeError) {
        storageWarnings.push(removeError.message);
      }
    }

    // 2. Delete the user's profile row (cascades across all 12 user tables)
    const { error: profileDeleteError } = await dbClient
      .from('profiles')
      .delete()
      .eq('id', user.id);

    if (profileDeleteError) {
      return NextResponse.json(
        {
          error: `Failed to delete profile data: ${profileDeleteError.message}`,
        },
        { status: 500 }
      );
    }

    // 3. Delete the auth user if SUPABASE_SERVICE_ROLE_KEY is configured
    let authDeleted = false;
    let authMessage =
      'All study data, profile records, and uploaded files were deleted. Auth user removal requires SUPABASE_SERVICE_ROLE_KEY to be configured.';

    if (adminClient) {
      const { error: deleteUserError } = await adminClient.auth.admin.deleteUser(
        user.id
      );

      if (deleteUserError) {
        return NextResponse.json(
          {
            error: `Profile and study data were deleted, but deleting the auth account failed: ${deleteUserError.message}`,
          },
          { status: 500 }
        );
      }

      authDeleted = true;
      authMessage =
        'Your StudyFlow account, profile, study history, and uploaded files have been permanently deleted.';
    }

    // 4. Sign out the current session cleanly
    await supabase.auth.signOut();

    return NextResponse.json({
      success: true,
      authDeleted,
      storageObjectsRemoved: storagePaths.size,
      storageWarnings: storageWarnings.length > 0 ? storageWarnings : undefined,
      message: authMessage,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected account deletion error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
