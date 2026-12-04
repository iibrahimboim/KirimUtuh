import { NextRequest, NextResponse } from 'next/server';
import { setPinSchema } from '@/lib/validation/schemas';
import {
  handleRouteException,
  jsonError,
  requireAuthenticatedSession,
} from '@/lib/utils/http';

export async function POST(request: NextRequest) {
  try {
    const { supabase, user, errorResponse } = await requireAuthenticatedSession();
    if (errorResponse || !user) {
      return errorResponse;
    }

    const body = await request.json();
    const input = setPinSchema.parse(body);

    const { data, error } = await supabase.rpc('set_transaction_pin', {
      p_new_pin: input.newPin,
      p_current_pin: input.currentPin ?? null,
    });

    if (error) {
      return jsonError(error.message, 400, 'RPC_ERROR');
    }

    if (!data?.ok) {
      const status = data?.code === 'PIN_LOCKED' ? 429 : 400;
      return jsonError(data?.message ?? 'Gagal menyimpan PIN.', status, data?.code ?? 'PIN_ERROR', {
        remaining_attempts: data?.remaining_attempts,
        locked_until: data?.locked_until,
      });
    }

    return NextResponse.json(data);
  } catch (err) {
    return handleRouteException(err);
  }
}
