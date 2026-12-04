import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { registerSchema } from '@/lib/validation/schemas';
import { handleRouteException, jsonError } from '@/lib/utils/http';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const input = registerSchema.parse(body);
    const supabase = await createSupabaseServerClient();

    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          full_name: input.fullName,
          role: input.role,
          country_code: input.countryCode,
        },
      },
    });

    if (error || !data.user) {
      return jsonError(
        error?.message ?? 'Pendaftaran akun gagal.',
        400,
        'SIGNUP_FAILED'
      );
    }

    if (input.pin && data.session) {
      await supabase.rpc('set_transaction_pin', {
        p_new_pin: input.pin,
        p_current_pin: null,
      });
    }

    const { data: profile } = await supabase
      .from('users')
      .select('*')
      .eq('id', data.user.id)
      .single();

    return NextResponse.json(
      {
        ok: true,
        user: profile,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleRouteException(err);
  }
}
