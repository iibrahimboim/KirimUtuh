import { NextResponse } from 'next/server';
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

    const { data: entries, error } = await supabase
      .from('transactions_ledger')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return jsonError(error.message, 400, 'LEDGER_QUERY_FAILED');
    }

    let cumulativeSavedIdr = 0;
    let completedSettlementCount = 0;

    const formatted = (entries ?? []).map((e) => {
      const saved = Number(e.bank_fee_saved_idr ?? 0);
      cumulativeSavedIdr += saved;
      if (
        e.entry_type === 'AUTO_SPLIT_DISTRIBUTION' ||
        e.entry_type === 'SWAP_SETTLEMENT_CREDIT'
      ) {
        completedSettlementCount += 1;
      }

      return {
        ...e,
        amount: Number(e.amount),
        available_balance_after: Number(e.available_balance_after),
        locked_escrow_after: Number(e.locked_escrow_after),
        exchange_rate: e.exchange_rate !== null ? Number(e.exchange_rate) : null,
        bank_fee_saved_idr: saved,
      };
    });

    return NextResponse.json({
      ok: true,
      analytics: {
        cumulative_bank_fees_saved_idr: cumulativeSavedIdr,
        completed_settlements: completedSettlementCount,
      },
      entries: formatted,
    });
  } catch (err) {
    return handleRouteException(err);
  }
}
