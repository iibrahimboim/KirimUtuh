import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loginSchema } from '@/lib/validation/schemas';
import { handleRouteException, jsonError } from '@/lib/utils/http';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const input = loginSchema.parse(body);
    const supabase = await createSupabaseServerClient();

    const { data, error } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error || !data.user) {
      return jsonError(
        'Email atau kata sandi tidak sesuai.',
        401,
        'INVALID_CREDENTIALS'
      );
    }

    const { data: profile } = await supabase
      .from('users')
      .select('*')
      .eq('id', data.user.id)
      .single();

    return NextResponse.json({
      ok: true,
      user: profile,
    });
  } catch (err) {
    return handleRouteException(err);
  }
}
