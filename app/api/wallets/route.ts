import { NextRequest, NextResponse } from 'next/server';
import { getMidMarketRates } from '@/lib/services/frankfurter';
import { CurrencyCode, FxCurrencyCode } from '@/lib/types/domain';
import { depositWalletSchema } from '@/lib/validation/schemas';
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

    const [{ data: wallets, error }, { quotes }] = await Promise.all([
      supabase
        .from('wallets')
        .select('*')
        .eq('user_id', user.id)
        .order('currency_code', { ascending: true }),
      getMidMarketRates(),
    ]);

    if (error) {
      return jsonError(error.message, 400, 'WALLETS_QUERY_FAILED');
    }

    let totalAvailableValuationIdr = 0;
    let totalLockedValuationIdr = 0;

    const enrichedWallets = (wallets ?? []).map((w) => {
      const currency = w.currency_code as CurrencyCode;
      const available = Number(w.available_balance);
      const locked = Number(w.locked_escrow_balance);
      const rateToIdr =
        currency === 'IDR' ? 1 : quotes[currency as FxCurrencyCode]?.mid_market_rate ?? 0;

      const availableIdr = Math.round(available * rateToIdr);
      const lockedIdr = Math.round(locked * rateToIdr);
      totalAvailableValuationIdr += availableIdr;
      totalLockedValuationIdr += lockedIdr;

      return {
        ...w,
        available_balance: available,
        locked_escrow_balance: locked,
        mid_market_rate_idr: rateToIdr,
        valuation_idr: availableIdr + lockedIdr,
      };
    });

    return NextResponse.json({
      ok: true,
      wallets: enrichedWallets,
      summary: {
        available_valuation_idr: totalAvailableValuationIdr,
        locked_escrow_valuation_idr: totalLockedValuationIdr,
        total_portfolio_valuation_idr: totalAvailableValuationIdr + totalLockedValuationIdr,
      },
    });
  } catch (err) {
    return handleRouteException(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user, errorResponse } = await requireAuthenticatedSession();
    if (errorResponse || !user) {
      return errorResponse;
    }

    const body = await request.json();
    const input = depositWalletSchema.parse(body);

    const { data, error } = await supabase.rpc('simulate_wallet_deposit', {
      p_currency: input.currency,
      p_amount: input.amount,
    });

    if (error) {
      return jsonError(error.message, 400, 'DEPOSIT_RPC_FAILED');
    }

    if (!data?.ok) {
      return jsonError(
        data?.message ?? 'Deposit simulasi gagal.',
        400,
        data?.code ?? 'DEPOSIT_FAILED'
      );
    }

    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return handleRouteException(err);
  }
}
