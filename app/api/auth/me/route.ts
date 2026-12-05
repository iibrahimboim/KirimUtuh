import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { updateProfileSchema } from '@/lib/validation/schemas';
import {
  handleRouteException,
  jsonError,
  requireAuthenticatedSession,
} from '@/lib/utils/http';

export async function GET() {
  try {
    const { supabase, user, errorResponse } = await requireAuthenticatedSession();
    if (errorResponse || !user) {
      return errorResponse;
    }

    const [{ data: profile }, { data: securityLogs }] = await Promise.all([
      supabase.from('users').select('*').eq('id', user.id).single(),
      supabase
        .from('security_audit_logs')
        .select('id, event_type, severity, details, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(15),
    ]);

    return NextResponse.json({
      ok: true,
      user: profile,
      security_logs: securityLogs ?? [],
    });
  } catch (err) {
    return handleRouteException(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { supabase, user, errorResponse } = await requireAuthenticatedSession();
    if (errorResponse || !user) {
      return errorResponse;
    }

    const body = await request.json();
    const input = updateProfileSchema.parse(body);

    const { data: existingProfile } = await supabase
      .from('users')
      .select('*')
      .eq('id', user.id)
      .single();

    if (!existingProfile) {
      return jsonError('Profil pengguna tidak ditemukan.', 404, 'PROFILE_NOT_FOUND');
    }

    const updateFields: {
      full_name: string;
      country_code: string;
      role?: 'sender' | 'seeker' | 'beneficiary';
    } = {
      full_name: input.fullName,
      country_code: input.countryCode,
    };

    if (input.role && existingProfile.role !== 'admin') {
      updateFields.role = input.role;
    }

    const admin = createSupabaseAdminClient();
    const { data: updatedProfile, error: updateErr } = await admin
      .from('users')
      .update(updateFields)
      .eq('id', user.id)
      .select('*')
      .single();

    if (updateErr || !updatedProfile) {
      return jsonError(
        updateErr?.message ?? 'Gagal memperbarui profil pengguna.',
        400,
        'PROFILE_UPDATE_FAILED'
      );
    }

    await admin.from('security_audit_logs').insert({
      user_id: user.id,
      event_type: 'PROFILE_UPDATED',
      severity: 'INFO',
      details: {
        full_name: updatedProfile.full_name,
        country_code: updatedProfile.country_code,
        role: updatedProfile.role,
      },
    });

    const { data: securityLogs } = await supabase
      .from('security_audit_logs')
      .select('id, event_type, severity, details, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(15);

    return NextResponse.json({
      ok: true,
      message: 'Profil akun berhasil diperbarui.',
      user: updatedProfile,
      security_logs: securityLogs ?? [],
    });
  } catch (err) {
    return handleRouteException(err);
  }
}
