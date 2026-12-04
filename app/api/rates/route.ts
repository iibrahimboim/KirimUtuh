import { NextRequest, NextResponse } from 'next/server';
import {
  calculateHiddenFeeXRay,
  getMidMarketRates,
} from '@/lib/services/frankfurter';
import { FX_CURRENCY_CODES, FxCurrencyCode } from '@/lib/types/domain';
import { handleRouteException, jsonError } from '@/lib/utils/http';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const forceRefresh = searchParams.get('refresh') === 'true';
    const sweepOrderBook = searchParams.get('sweep') === 'true';
    const xrayCurrencyParam = searchParams.get('currency')?.toUpperCase();
    const xrayAmountParam = searchParams.get('amount');

    const { quotes, refreshedFromUpstream } = await getMidMarketRates({
      forceRefresh,
      sweepOrderBook,
    });

    let xray = null;
    if (xrayCurrencyParam && xrayAmountParam) {
      if (!FX_CURRENCY_CODES.includes(xrayCurrencyParam as FxCurrencyCode)) {
        return jsonError(
          `Koridor mata uang ${xrayCurrencyParam} tidak didukung.`,
          400,
          'UNSUPPORTED_CURRENCY'
        );
      }
      const parsedAmount = Number(xrayAmountParam);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return jsonError('Nominal X-Ray harus lebih besar dari 0.', 400, 'INVALID_AMOUNT');
      }

      const fx = xrayCurrencyParam as FxCurrencyCode;
      xray = calculateHiddenFeeXRay(parsedAmount, fx, quotes[fx].mid_market_rate);
    }

    return NextResponse.json({
      ok: true,
      refreshed_from_upstream: refreshedFromUpstream,
      quotes,
      xray,
    });
  } catch (err) {
    return handleRouteException(err);
  }
}
