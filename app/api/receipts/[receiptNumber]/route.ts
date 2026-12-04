import { NextRequest, NextResponse } from 'next/server';
import {
  handleRouteException,
  jsonError,
  requireAuthenticatedSession,
} from '@/lib/utils/http';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ receiptNumber: string }> }
) {
  try {
    const { supabase, user, errorResponse } = await requireAuthenticatedSession();
    if (errorResponse || !user) {
      return errorResponse;
    }

    const { receiptNumber } = await context.params;

    const { data: match, error: matchErr } = await supabase
      .from('order_matches')
      .select('*')
      .eq('receipt_number', receiptNumber)
      .single();

    if (matchErr || !match) {
      return jsonError('Smart e-Receipt tidak ditemukan.', 404, 'RECEIPT_NOT_FOUND');
    }

    // Verify caller is a participant (seller, buyer, linked beneficiary) or admin
    const { data: profile } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    const { data: splitDistributions } = await supabase
      .from('split_distributions')
      .select('*')
      .eq('match_id', match.id)
      .order('created_at', { ascending: true });

    const isBeneficiaryParticipant = (splitDistributions ?? []).some(
      (d) => d.beneficiary_user_id === user.id
    );

    if (
      profile?.role !== 'admin' &&
      match.seller_user_id !== user.id &&
      match.buyer_user_id !== user.id &&
      !isBeneficiaryParticipant
    ) {
      return jsonError(
        'Anda tidak memiliki akses ke bukti transaksi ini.',
        403,
        'FORBIDDEN_RECEIPT'
      );
    }

    return NextResponse.json({
      ok: true,
      receipt: {
        receipt_number: match.receipt_number,
        match_id: match.id,
        executed_at: match.created_at,
        base_currency: match.base_currency,
        matched_fx_amount: Number(match.matched_fx_amount),
        mid_market_execution_rate: Number(match.execution_rate),
        settled_idr_amount: Number(match.settled_idr_amount),
        spread_percent: 0,
        bank_fee_saved_idr: Number(match.bank_fee_saved_idr),
        auto_split_applied: match.auto_split_applied,
        auto_split_breakdown: (splitDistributions ?? []).map((d) => ({
          category: d.category,
          title: d.title,
          recipient_name: d.recipient_name,
          bank_or_ewallet_name: d.bank_or_ewallet_name,
          account_number: d.account_number,
          percentage_share: Number(d.percentage_share),
          allocated_idr_amount: Number(d.allocated_idr_amount),
        })),
      },
    });
  } catch (err) {
    return handleRouteException(err);
  }
}
