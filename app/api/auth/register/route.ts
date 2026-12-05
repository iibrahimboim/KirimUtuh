import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { registerSchema } from '@/lib/validation/schemas';
import { handleRouteException, jsonError } from '@/lib/utils/http';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const input = registerSchema.parse(body);

    const admin = createSupabaseAdminClient();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      user_metadata: {
        full_name: input.fullName,
        role: input.role,
        country_code: input.countryCode.toUpperCase(),
      },
    });

    if (createErr || !created.user) {
      const msg = createErr?.message ?? '';
      const isDuplicate =
        /already|registered|exists/i.test(msg);
      return jsonError(
        isDuplicate
          ? 'Email ini sudah terdaftar. Silakan masuk melalui halaman Login.'
          : msg || 'Pendaftaran akun gagal.',
        isDuplicate ? 409 : 400,
        isDuplicate ? 'EMAIL_EXISTS' : 'SIGNUP_FAILED'
      );
    }

    const supabase = await createSupabaseServerClient();
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (signInErr) {
      return jsonError(
        'Akun berhasil dibuat, silakan masuk menggunakan email dan kata sandi Anda.',
        201,
        'SIGNIN_AFTER_SIGNUP_REQUIRED'
      );
    }

    if (input.pin) {
      await supabase.rpc('set_transaction_pin', {
        p_new_pin: input.pin,
        p_current_pin: null,
      });
    }

    await admin.from('security_audit_logs').insert({
      user_id: created.user.id,
      event_type: 'ACCOUNT_REGISTERED',
      severity: 'INFO',
      details: {
        role: input.role,
        country_code: input.countryCode.toUpperCase(),
        pin_configured_on_signup: Boolean(input.pin),
      },
    });

    const { data: profile } = await supabase
      .from('users')
      .select('*')
      .eq('id', created.user.id)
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
