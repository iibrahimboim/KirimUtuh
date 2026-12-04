import { NextRequest, NextResponse } from 'next/server';
import { saveSplitRulesSchema } from '@/lib/validation/schemas';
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

    const [{ data: rules, error: rulesErr }, { data: distributions }] = await Promise.all([
      supabase
        .from('split_rules')
        .select('*')
        .eq('is_active', true)
        .or(`user_id.eq.${user.id},beneficiary_user_id.eq.${user.id}`)
        .order('sort_order', { ascending: true }),
      supabase
        .from('split_distributions')
        .select('*')
        .or(`sender_user_id.eq.${user.id},beneficiary_user_id.eq.${user.id}`)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    if (rulesErr) {
      return jsonError(rulesErr.message, 400, 'SPLIT_RULES_QUERY_FAILED');
    }

    return NextResponse.json({
      ok: true,
      rules: (rules ?? []).map((r) => ({
        ...r,
        percentage_share: Number(r.percentage_share),
        allocated_balance_idr: Number(r.allocated_balance_idr),
      })),
      recent_distributions: (distributions ?? []).map((d) => ({
        ...d,
        percentage_share: Number(d.percentage_share),
        allocated_idr_amount: Number(d.allocated_idr_amount),
      })),
    });
  } catch (err) {
    return handleRouteException(err);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { supabase, user, errorResponse } = await requireAuthenticatedSession();
    if (errorResponse || !user) {
      return errorResponse;
    }

    const body = await request.json();
    const input = saveSplitRulesSchema.parse(body);

    const { data, error } = await supabase.rpc('save_split_rules', {
      p_pin: input.pin,
      p_rules: input.rules,
    });

    if (error) {
      return jsonError(error.message, 400, 'SAVE_SPLITS_RPC_FAILED');
    }

    if (!data?.ok) {
      const status =
        data?.code === 'PIN_LOCKED'
          ? 429
          : data?.code === 'INVALID_PIN'
            ? 403
            : 400;
      return jsonError(
        data?.message ?? 'Gagal memperbarui aturan Auto-Split.',
        status,
        data?.code ?? 'SPLIT_SAVE_ERROR',
        {
          remaining_attempts: data?.remaining_attempts,
          locked_until: data?.locked_until,
        }
      );
    }

    return NextResponse.json(data);
  } catch (err) {
    return handleRouteException(err);
  }
}
