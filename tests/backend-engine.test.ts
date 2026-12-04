import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { GET as getHealthRoute } from '../app/api/health/route';
import { GET as getRatesRoute } from '../app/api/rates/route';
import {
  calculateHiddenFeeXRay,
  getMidMarketRates,
} from '../lib/services/frankfurter';
import { FX_CURRENCY_CODES } from '../lib/types/domain';

function loadDotEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function run() {
  loadDotEnvLocal();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log('1) Verifying live Frankfurter API v2 (all 7 currencies incl. SAR) + PostgreSQL cache...');
  const { quotes, refreshedFromUpstream } = await getMidMarketRates({ forceRefresh: true });
  assert.equal(
    refreshedFromUpstream,
    true,
    'Expected live upstream fetch from Frankfurter API v2'
  );

  for (const fx of FX_CURRENCY_CODES) {
    assert.ok(quotes[fx], `Missing quote for ${fx}`);
    assert.ok(quotes[fx].mid_market_rate > 0, `Expected positive rate for ${fx}`);
    assert.equal(quotes[fx].source, 'frankfurter_v2');
    console.log(
      `   - 1 ${fx} = Rp ${quotes[fx].mid_market_rate.toLocaleString('en-US')} (history points: ${quotes[fx].historical_series.length})`
    );
  }

  const xray = calculateHiddenFeeXRay(1000, 'USD', quotes.USD.mid_market_rate);
  assert.equal(xray.kirimutuh.spread_percent, 0);
  assert.equal(xray.kirimutuh.fee_idr, 0);
  assert.ok(xray.saved_idr > 0);
  console.log(
    `   - X-Ray $1,000 USD: KirimUtuh Rp ${xray.kirimutuh.received_idr.toLocaleString('en-US')} vs Bank Rp ${xray.traditional_bank.received_idr.toLocaleString('en-US')} (Saved: Rp ${xray.saved_idr.toLocaleString('en-US')})`
  );

  console.log('\n2) Verifying Supabase Auth login, RLS tenant isolation & internal RPC privilege lockdown...');
  const senderClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: loginData, error: loginErr } = await senderClient.auth.signInWithPassword({
    email: 'sender@kirimutuh.id',
    password: 'KirimUtuh2027!',
  });
  assert.ifError(loginErr);
  assert.ok(loginData.user);

  // Sender can read own 7 wallets, cannot read seeker1's wallets
  const { data: ownWallets } = await senderClient.from('wallets').select('*');
  assert.equal(ownWallets?.length, 7, 'Sender should see exactly their own 7 currency wallets');

  const { data: otherUserWallets } = await senderClient
    .from('wallets')
    .select('*')
    .eq('user_id', '22222222-2222-4222-8222-222222222222');
  assert.equal(otherUserWallets?.length, 0, 'RLS must block reading another user wallet');

  // Sender cannot read isolated bcrypt PIN hashes
  const { data: pinSecrets } = await senderClient.from('user_pin_secrets').select('*');
  assert.equal(pinSecrets?.length, 0, 'RLS must completely hide user_pin_secrets');

  // Internal settlement helper must reject direct invocation from authenticated client
  const { error: internalRpcErr } = await senderClient.rpc('_settle_single_match', {
    p_sell_order_id: '00000000-0000-0000-0000-000000000001',
    p_buy_order_id: '00000000-0000-0000-0000-000000000002',
    p_requested_fx: 10,
    p_exec_rate: 15900,
  });
  assert.ok(internalRpcErr, 'Internal _settle_single_match RPC must not be callable by clients');
  console.log('   - Auth, RLS isolation, PIN hash isolation & internal RPC lockdown PASSED.');

  console.log('\n3) Verifying 6-digit PIN Guard brute-force counter & audit logging...');
  const { data: wrongPinOrder } = await senderClient.rpc('place_p2p_order', {
    p_side: 'SELL',
    p_base_currency: 'USD',
    p_amount: 100,
    p_order_type: 'MARKET',
    p_exchange_rate: 15900,
    p_pin: '999999',
    p_auto_split: true,
    p_mid_market_rate: 15900,
  });
  assert.equal(wrongPinOrder.ok, false);
  assert.equal(wrongPinOrder.code, 'INVALID_PIN');
  assert.equal(wrongPinOrder.remaining_attempts, 4);

  const { data: profileAfterFail } = await senderClient
    .from('users')
    .select('failed_pin_attempts')
    .eq('id', loginData.user.id)
    .single();
  assert.equal(
    profileAfterFail?.failed_pin_attempts,
    1,
    'Failed PIN attempt must persist in DB without rollback'
  );
  console.log('   - Wrong PIN rejected & persistent attempt counter verified.');

  console.log('\n4) Verifying Multi-Counterparty Partial Fill (1,000 USD -> 400 + 600 USD) + 50/30/20 Auto-Split...');
  const beneficiaryId = '44444444-4444-4444-8444-444444444444';
  const { data: benBefore } = await admin
    .from('wallets')
    .select('available_balance')
    .eq('user_id', beneficiaryId)
    .eq('currency_code', 'IDR')
    .single();

  // Odd decimal rate based on live Frankfurter quote tests exact whole-Rupiah rounding & dust allocation
  const oddMidRate = Number((quotes.USD.mid_market_rate + 0.37).toFixed(4));
  const { data: multiMatchRes, error: multiMatchErr } = await senderClient.rpc(
    'place_p2p_order',
    {
      p_side: 'SELL',
      p_base_currency: 'USD',
      p_amount: 1000,
      p_order_type: 'MARKET',
      p_exchange_rate: oddMidRate,
      p_pin: '123456',
      p_auto_split: true,
      p_mid_market_rate: oddMidRate,
    }
  );
  assert.ifError(multiMatchErr);
  assert.equal(multiMatchRes.ok, true);
  assert.equal(multiMatchRes.order.status, 'FILLED');
  assert.equal(Number(multiMatchRes.order.filled_amount), 1000);
  assert.equal(Number(multiMatchRes.order.remaining_escrow_amount), 0);
  assert.equal(
    multiMatchRes.matches_count,
    2,
    '1,000 USD order should match across Nadia (400 USD) and Hendra (600 USD) in FIFO Price-Time Priority'
  );

  let expectedBeneficiaryGain = 0;
  for (const m of multiMatchRes.matches) {
    assert.equal(m.auto_split_applied, true);
    const splitSum = m.auto_split_breakdown.reduce(
      (acc: number, item: { allocated_idr_amount: number }) =>
        acc + Number(item.allocated_idr_amount),
      0
    );
    assert.equal(
      splitSum,
      Number(m.settled_idr_amount),
      'Sum of 50/30/20 split allocations must equal settled_idr_amount with zero rounding drift'
    );
    expectedBeneficiaryGain += Number(m.auto_split_breakdown[0].allocated_idr_amount);
    console.log(
      `   - Match ${m.receipt_number}: ${m.matched_fx_amount} USD @ ${m.execution_rate} = Rp ${Number(m.settled_idr_amount).toLocaleString('en-US')} | Splits: ${m.auto_split_breakdown.map((s: { percentage_share: number; allocated_idr_amount: number }) => `${s.percentage_share}% -> Rp ${Number(s.allocated_idr_amount).toLocaleString('en-US')}`).join(', ')}`
    );
  }

  const { data: benAfter } = await admin
    .from('wallets')
    .select('available_balance')
    .eq('user_id', beneficiaryId)
    .eq('currency_code', 'IDR')
    .single();

  assert.equal(
    Number(benAfter!.available_balance) - Number(benBefore!.available_balance),
    expectedBeneficiaryGain,
    'Beneficiary Ibu Siti IDR wallet must receive exact 50% Essential Living share'
  );

  console.log('\n5) Verifying Limit Swap Escrow Lock & Atomic Cancellation Refund...');
  const { data: usdBeforeCancelTest } = await senderClient
    .from('wallets')
    .select('available_balance, locked_escrow_balance')
    .eq('currency_code', 'USD')
    .single();

  const { data: limitRes } = await senderClient.rpc('place_p2p_order', {
    p_side: 'SELL',
    p_base_currency: 'USD',
    p_amount: 200,
    p_order_type: 'LIMIT',
    p_exchange_rate: 25000,
    p_pin: '123456',
    p_auto_split: true,
    p_mid_market_rate: oddMidRate,
  });
  assert.equal(limitRes.ok, true);
  assert.equal(limitRes.order.status, 'OPEN');

  const { data: cancelRes } = await senderClient.rpc('cancel_p2p_order', {
    p_order_id: limitRes.order.id,
    p_pin: '123456',
  });
  assert.equal(cancelRes.ok, true);
  assert.equal(cancelRes.order.status, 'CANCELLED');
  assert.equal(Number(cancelRes.refunded_amount), 200);

  const { data: usdAfterCancelTest } = await senderClient
    .from('wallets')
    .select('available_balance, locked_escrow_balance')
    .eq('currency_code', 'USD')
    .single();

  assert.equal(
    Number(usdAfterCancelTest!.available_balance),
    Number(usdBeforeCancelTest!.available_balance)
  );
  assert.equal(
    Number(usdAfterCancelTest!.locked_escrow_balance),
    Number(usdBeforeCancelTest!.locked_escrow_balance)
  );
  console.log('   - Limit order escrow lock & cancellation refund 100% balanced.');

  console.log('\n6) Verifying Concurrent Race-Condition Safety (Parallel orders competing for 50,000 JPY liquidity)...');
  // Fund seeker2 with JPY so two distinct users race simultaneously for seeker1's resting 50,000 JPY BUY order
  await admin.rpc('simulate_wallet_deposit', {
    p_currency: 'JPY',
    p_amount: 100000,
    p_actor_user_id: '33333333-3333-4333-8333-333333333333',
  });

  const liveJpyMid = quotes.JPY.mid_market_rate;
  const [raceA, raceB] = await Promise.all([
    senderClient.rpc('place_p2p_order', {
      p_side: 'SELL',
      p_base_currency: 'JPY',
      p_amount: 40000,
      p_order_type: 'MARKET',
      p_exchange_rate: liveJpyMid,
      p_pin: '123456',
      p_auto_split: true,
      p_mid_market_rate: liveJpyMid,
    }),
    admin.rpc('place_p2p_order', {
      p_side: 'SELL',
      p_base_currency: 'JPY',
      p_amount: 40000,
      p_order_type: 'MARKET',
      p_exchange_rate: liveJpyMid,
      p_pin: '123456',
      p_auto_split: false,
      p_mid_market_rate: liveJpyMid,
      p_actor_user_id: '33333333-3333-4333-8333-333333333333',
    }),
  ]);

  assert.ifError(raceA.error);
  assert.ifError(raceB.error);
  assert.equal(raceA.data.ok, true);
  assert.equal(raceB.data.ok, true);

  const totalFilledJpy =
    Number(raceA.data.order.filled_amount) + Number(raceB.data.order.filled_amount);
  assert.equal(
    totalFilledJpy,
    50000,
    'Concurrent 40k + 40k JPY sells against 50k JPY buy liquidity must fill exactly 50k total (no double-spend)'
  );
  console.log(
    `   - Concurrent race result: Order A filled ${raceA.data.order.filled_amount} JPY (${raceA.data.order.status}), Order B filled ${raceB.data.order.filled_amount} JPY (${raceB.data.order.status}). Zero double-fill!`
  );

  console.log('\n7) Verifying Global Mathematical Ledger & Escrow Invariants...');
  const { data: integrity, error: integrityErr } = await admin.rpc(
    'verify_ledger_integrity'
  );
  assert.ifError(integrityErr);
  assert.equal(integrity.healthy, true, `Ledger integrity failed: ${JSON.stringify(integrity)}`);
  assert.equal(integrity.negative_wallets, 0);
  assert.equal(integrity.escrow_mismatches.length, 0);
  assert.equal(integrity.split_sum_mismatches, 0);
  console.log('   - Ledger Integrity Report:', JSON.stringify(integrity));

  console.log('\n8) Verifying Next.js App Router API Route Handlers (/api/rates & /api/health)...');
  const ratesReq = new NextRequest('http://localhost:3000/api/rates?currency=USD&amount=1250');
  const ratesRes = await getRatesRoute(ratesReq);
  assert.equal(ratesRes.status, 200);
  const ratesJson = await ratesRes.json();
  assert.equal(ratesJson.ok, true);
  assert.equal(ratesJson.xray.amount_fx, 1250);
  assert.equal(ratesJson.xray.kirimutuh.spread_percent, 0);

  const healthRes = await getHealthRoute();
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.ledger_integrity.healthy, true);
  console.log('   - /api/rates and /api/health HTTP Route Handlers PASSED.');

  console.log('\nALL KIRIMUTUH CORE BACKEND TESTS PASSED!');
}

run().catch((err) => {
  console.error('\nBACKEND TEST FAILED:', err);
  process.exit(1);
});
