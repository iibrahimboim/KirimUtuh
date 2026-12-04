import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export function jsonError(
  message: string,
  status = 400,
  code = 'BAD_REQUEST',
  extra?: Record<string, unknown>
) {
  return NextResponse.json(
    {
      ok: false,
      code,
      message,
      ...(extra ?? {}),
    },
    { status }
  );
}

export function handleRouteException(err: unknown) {
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    return jsonError(
      firstIssue?.message ?? 'Data permintaan tidak valid.',
      422,
      'VALIDATION_ERROR',
      { issues: err.issues }
    );
  }

  const msg = err instanceof Error ? err.message : 'Terjadi kesalahan internal server.';
  return jsonError(msg, 500, 'INTERNAL_ERROR');
}

export async function requireAuthenticatedSession() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, user: null, errorResponse: jsonError('Sesi login diperlukan.', 401, 'UNAUTHENTICATED') };
  }

  return { supabase, user, errorResponse: null };
}
