import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { demoLoginSchema } from '@/lib/validation/schemas';
import { handleRouteException, jsonError } from '@/lib/utils/http';

const DEMO_PERSONAS: Record<string, string> = {
  sender: 'sender@kirimutuh.id',
  seeker1: 'seeker1@kirimutuh.id',
  seeker2: 'seeker2@kirimutuh.id',
  beneficiary: 'beneficiary@kirimutuh.id',
  admin: 'admin@kirimutuh.id',
};

export async function POST(request: NextRequest) {
  try {
    if (process.env.ALLOW_DEMO_LOGIN !== 'true') {
      return jsonError('Mode login demo dinonaktifkan.', 403, 'DEMO_DISABLED');
    }

    const body = await request.json();
    const { persona } = demoLoginSchema.parse(body);
    const email = DEMO_PERSONAS[persona];

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password: 'KirimUtuh2027!',
    });

    if (error || !data.user) {
      return jsonError(
        error?.message ?? 'Gagal masuk ke akun demo. Pastikan seed.sql sudah dijalankan.',
        401,
        'DEMO_LOGIN_FAILED'
      );
    }

    const { data: profile } = await supabase
      .from('users')
      .select('*')
      .eq('id', data.user.id)
      .single();

    return NextResponse.json({
      ok: true,
      persona,
      demo_pin_hint: '123456',
      user: profile,
    });
  } catch (err) {
    return handleRouteException(err);
  }
}
