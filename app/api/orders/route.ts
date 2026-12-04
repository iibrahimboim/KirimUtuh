import { NextRequest, NextResponse } from 'next/server';
import { getSingleCorridorRate } from '@/lib/services/frankfurter';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { FX_CURRENCY_CODES, FxCurrencyCode } from '@/lib/types/domain';
import { placeOrderSchema } from '@/lib/validation/schemas';
import {
  handleRouteException,
  jsonError,
  requireAuthenticatedSession,
} from '@/lib/utils/http';

export async function GET(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const currencyFilter = request.nextUrl.searchParams.get('currency')?.toUpperCase();

    let bookQuery = supabase
      .from('p2p_orders')
      .select(
        'id, side, base_currency, target_currency, amount, filled_amount, exchange_rate, order_type, status, created_at'
      )
      .in('status', ['OPEN', 'PARTIAL'])
      .order('created_at', { ascending: true })
      .limit(100);

    let matchesQuery = supabase
      .from('order_matches')
      .select(
        'id, base_currency, matched_fx_amount, execution_rate, settled_idr_amount, bank_fee_saved_idr, auto_split_applied, receipt_number, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(20);

    if (currencyFilter && FX_CURRENCY_CODES.includes(currencyFilter as FxCurrencyCode)) {
      bookQuery = bookQuery.eq('base_currency', currencyFilter);
      matchesQuery = matchesQuery.eq('base_currency', currencyFilter);
    }

    const [{ data: orderBook, error: bookErr }, { data: recentMatches }] = await Promise.all([
      bookQuery,
      matchesQuery,
    ]);

    if (bookErr) {
      return jsonError(bookErr.message, 400, 'ORDER_BOOK_QUERY_FAILED');
    }

    // Include authenticated user's own full order history if logged in
    let myOrders = null;
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data } = await supabase
        .from('p2p_orders')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      myOrders = (data ?? []).map((o) => ({
        ...o,
        amount: Number(o.amount),
        filled_amount: Number(o.filled_amount),
        exchange_rate: Number(o.exchange_rate),
        locked_escrow_amount: Number(o.locked_escrow_amount),
        remaining_escrow_amount: Number(o.remaining_escrow_amount),
      }));
    }

    return NextResponse.json({
      ok: true,
      order_book: (orderBook ?? []).map((o) => ({
        ...o,
        amount: Number(o.amount),
        filled_amount: Number(o.filled_amount),
        open_amount: Number((Number(o.amount) - Number(o.filled_amount)).toFixed(4)),
        exchange_rate: Number(o.exchange_rate),
      })),
      recent_matches: (recentMatches ?? []).map((m) => ({
        ...m,
        matched_fx_amount: Number(m.matched_fx_amount),
        execution_rate: Number(m.execution_rate),
        settled_idr_amount: Number(m.settled_idr_amount),
        bank_fee_saved_idr: Number(m.bank_fee_saved_idr),
      })),
      my_orders: myOrders,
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
    const input = placeOrderSchema.parse(body);

    // Server resolves authoritative mid-market rate from Frankfurter v2 cache so client cannot spoof
    const corridorQuote = await getSingleCorridorRate(input.baseCurrency);
    const authoritativeMidRate = corridorQuote.mid_market_rate;
    const orderExchangeRate =
      input.orderType === 'MARKET'
        ? authoritativeMidRate
        : Number(input.targetRate);

    const { data, error } = await supabase.rpc('place_p2p_order', {
      p_side: input.side,
      p_base_currency: input.baseCurrency,
      p_amount: input.amount,
      p_order_type: input.orderType,
      p_exchange_rate: orderExchangeRate,
      p_pin: input.pin,
      p_auto_split: input.autoSplit,
      p_mid_market_rate: authoritativeMidRate,
    });

    if (error) {
      return jsonError(error.message, 400, 'PLACE_ORDER_RPC_FAILED');
    }

    if (!data?.ok) {
      const status =
        data?.code === 'PIN_LOCKED'
          ? 429
          : data?.code === 'INVALID_PIN'
            ? 403
            : 400;
      return jsonError(
        data?.message ?? 'Gagal mengeksekusi pesanan P2P.',
        status,
        data?.code ?? 'ORDER_FAILED',
        {
          remaining_attempts: data?.remaining_attempts,
          locked_until: data?.locked_until,
        }
      );
    }

    return NextResponse.json(
      {
        ...data,
        reference_mid_market_rate: authoritativeMidRate,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleRouteException(err);
  }
}
