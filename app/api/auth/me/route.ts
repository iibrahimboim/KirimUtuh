import { NextResponse } from 'next/server';
import { handleRouteException, requireAuthenticatedSession } from '@/lib/utils/http';

export async function GET() {
  try {
    const { supabase, user, errorResponse } = await requireAuthenticatedSession();
    if (errorResponse || !user) {
      return errorResponse;
    }

    const { data: profile } = await supabase
      .from('users')
      .select('*')
      .eq('id', user.id)
      .single();

    return NextResponse.json({
      ok: true,
      user: profile,
    });
  } catch (err) {
    return handleRouteException(err);
  }
}
