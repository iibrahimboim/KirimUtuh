import { NextRequest, NextResponse } from 'next/server';
import { cancelOrderSchema } from '@/lib/validation/schemas';
import {
  handleRouteException,
  jsonError,
  requireAuthenticatedSession,
} from '@/lib/utils/http';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user, errorResponse } = await requireAuthenticatedSession();
    if (errorResponse || !user) {
      return errorResponse;
    }

    const { id } = await context.params;
    const rawBody = await request.text();
    const parsedBody = rawBody ? JSON.parse(rawBody) : {};
    const input = cancelOrderSchema.parse(parsedBody);

    const { data, error } = await supabase.rpc('cancel_p2p_order', {
      p_order_id: id,
      p_pin: input.pin ?? null,
    });

    if (error) {
      return jsonError(error.message, 400, 'CANCEL_ORDER_RPC_FAILED');
    }

    if (!data?.ok) {
      return jsonError(
        data?.message ?? 'Gagal membatalkan pesanan.',
        400,
        data?.code ?? 'CANCEL_FAILED'
      );
    }

    return NextResponse.json(data);
  } catch (err) {
    return handleRouteException(err);
  }
}
