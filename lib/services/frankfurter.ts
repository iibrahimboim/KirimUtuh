import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import {
  ExchangeRateQuote,
  FX_CURRENCY_CODES,
  FxCurrencyCode,
  HiddenFeeXRayResult,
  HistoricalRatePoint,
} from '@/lib/types/domain';

interface FrankfurterV2RateRow {
  date: string;
  base: string;
  quote: string;
  rate: number;
}

const DEFAULT_BASE_URL = 'https://api.frankfurter.dev';
const DEFAULT_TTL_SECONDS = 600; // 10 minutes

// World Bank Remittance Prices Worldwide benchmark components (~6.0% total loss)
const TRADITIONAL_BANK_SPREAD_PERCENT = 4.5;
const TRADITIONAL_CORRESPONDENT_FEE_PERCENT = 1.5;

function getCacheTtlMs(): number {
  const parsed = Number(process.env.EXCHANGE_RATE_CACHE_TTL_SECONDS);
  if (Number.isFinite(parsed) && parsed >= 30) {
    return parsed * 1000;
  }
  return DEFAULT_TTL_SECONDS * 1000;
}

function getFrankfurterBaseUrl(): string {
  return (process.env.FRANKFURTER_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Fetches latest mid-market rates (and 14-day history) for all 6 FX corridors against IDR
 * using Frankfurter API v2 (which supports SAR alongside USD, JPY, SGD, MYR, EUR, IDR).
 */
async function fetchFromFrankfurterV2(includeHistory: boolean): Promise<{
  rateDate: string;
  ratesToIdr: Record<FxCurrencyCode, number>;
  historyByCurrency: Record<FxCurrencyCode, HistoricalRatePoint[]>;
}> {
  const baseUrl = getFrankfurterBaseUrl();
  const quotesParam = 'IDR,JPY,SGD,MYR,EUR,SAR';

  const latestRes = await fetch(
    `${baseUrl}/v2/rates?base=USD&quotes=${quotesParam}`,
    {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    }
  );

  if (!latestRes.ok) {
    throw new Error(`Frankfurter v2 latest failed with HTTP ${latestRes.status}`);
  }

  const latestRows = (await latestRes.json()) as FrankfurterV2RateRow[];
  const usdQuoteMap = new Map<string, number>();
  let latestDate = new Date().toISOString().slice(0, 10);

  for (const row of latestRows) {
    if (row && typeof row.quote === 'string' && typeof row.rate === 'number' && row.rate > 0) {
      usdQuoteMap.set(row.quote.toUpperCase(), row.rate);
      if (row.date) {
        latestDate = row.date;
      }
    }
  }

  const usdToIdr = usdQuoteMap.get('IDR');
  if (!usdToIdr || usdToIdr <= 0) {
    throw new Error('Frankfurter v2 payload missing USD->IDR rate');
  }

  const ratesToIdr = {} as Record<FxCurrencyCode, number>;
  ratesToIdr.USD = Number(usdToIdr.toFixed(6));

  for (const fx of FX_CURRENCY_CODES) {
    if (fx === 'USD') continue;
    const usdToFx = usdQuoteMap.get(fx);
    if (!usdToFx || usdToFx <= 0) {
      throw new Error(`Frankfurter v2 payload missing USD->${fx} rate`);
    }
    ratesToIdr[fx] = Number((usdToIdr / usdToFx).toFixed(6));
  }

  const historyByCurrency: Record<FxCurrencyCode, HistoricalRatePoint[]> = {
    USD: [],
    JPY: [],
    SGD: [],
    MYR: [],
    EUR: [],
    SAR: [],
  };

  if (includeHistory) {
    try {
      const fromDate = shiftIsoDateDays(latestDate, -14);
      const histRes = await fetch(
        `${baseUrl}/v2/rates?from=${fromDate}&to=${latestDate}&base=USD&quotes=${quotesParam}`,
        {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        }
      );

      if (histRes.ok) {
        const histRows = (await histRes.json()) as FrankfurterV2RateRow[];
        const byDate = new Map<string, Map<string, number>>();

        for (const row of histRows) {
          if (!row?.date || typeof row.rate !== 'number' || row.rate <= 0) continue;
          if (!byDate.has(row.date)) {
            byDate.set(row.date, new Map<string, number>());
          }
          byDate.get(row.date)!.set(row.quote.toUpperCase(), row.rate);
        }

        const sortedDates = Array.from(byDate.keys()).sort();
        for (const date of sortedDates) {
          const dayMap = byDate.get(date)!;
          const dayUsdIdr = dayMap.get('IDR');
          if (!dayUsdIdr) continue;

          historyByCurrency.USD.push({ date, rate: Number(dayUsdIdr.toFixed(4)) });
          for (const fx of FX_CURRENCY_CODES) {
            if (fx === 'USD') continue;
            const dayUsdFx = dayMap.get(fx);
            if (dayUsdFx && dayUsdFx > 0) {
              historyByCurrency[fx].push({
                date,
                rate: Number((dayUsdIdr / dayUsdFx).toFixed(4)),
              });
            }
          }
        }
      }
    } catch {
      // Historical chart series is non-critical; latest rates still succeed
    }
  }

  return { rateDate: latestDate, ratesToIdr, historyByCurrency };
}

/**
 * Retrieves mid-market FX->IDR quotes with PostgreSQL cache layer + offline fallback.
 * Optionally sweeps resting P2P orders when live rates refresh.
 */
export async function getMidMarketRates(options?: {
  forceRefresh?: boolean;
  sweepOrderBook?: boolean;
}): Promise<{
  quotes: Record<FxCurrencyCode, ExchangeRateQuote>;
  refreshedFromUpstream: boolean;
}> {
  const admin = createSupabaseAdminClient();
  const ttlMs = getCacheTtlMs();
  const nowMs = Date.now();

  const { data: cachedRows } = await admin
    .from('exchange_rates_cache')
    .select('*')
    .eq('quote_currency', 'IDR');

  const cacheMap = new Map<FxCurrencyCode, ExchangeRateQuote>();
  let allFresh = cachedRows?.length === FX_CURRENCY_CODES.length;

  for (const row of cachedRows ?? []) {
    const fx = row.base_currency as FxCurrencyCode;
    if (!FX_CURRENCY_CODES.includes(fx)) continue;

    const ageMs = nowMs - new Date(row.fetched_at).getTime();
    const isStale = ageMs > ttlMs || row.source === 'frankfurter_v2_seed';
    if (isStale) {
      allFresh = false;
    }

    cacheMap.set(fx, {
      base_currency: fx,
      quote_currency: 'IDR',
      mid_market_rate: Number(row.mid_market_rate),
      rate_date: row.rate_date,
      source: row.source,
      fetched_at: row.fetched_at,
      stale: isStale,
      historical_series: Array.isArray(row.historical_series) ? row.historical_series : [],
    });
  }

  if (allFresh && !options?.forceRefresh) {
    return {
      quotes: Object.fromEntries(cacheMap.entries()) as Record<FxCurrencyCode, ExchangeRateQuote>,
      refreshedFromUpstream: false,
    };
  }

  try {
    const upstream = await fetchFromFrankfurterV2(true);
    const fetchedAtIso = new Date().toISOString();

    const upsertPayload = FX_CURRENCY_CODES.map((fx) => {
      const existingHistory = cacheMap.get(fx)?.historical_series ?? [];
      const history =
        upstream.historyByCurrency[fx].length > 0
          ? upstream.historyByCurrency[fx]
          : existingHistory;

      return {
        base_currency: fx,
        quote_currency: 'IDR' as const,
        mid_market_rate: upstream.ratesToIdr[fx],
        rate_date: upstream.rateDate,
        source: 'frankfurter_v2',
        fetched_at: fetchedAtIso,
        historical_series: history,
      };
    });

    await admin
      .from('exchange_rates_cache')
      .upsert(upsertPayload, { onConflict: 'base_currency,quote_currency' });

    if (options?.sweepOrderBook) {
      for (const fx of FX_CURRENCY_CODES) {
        await admin.rpc('sweep_corridor_order_book', {
          p_base_currency: fx,
          p_mid_market_rate: upstream.ratesToIdr[fx],
        });
      }
    }

    const freshQuotes = {} as Record<FxCurrencyCode, ExchangeRateQuote>;
    for (const item of upsertPayload) {
      freshQuotes[item.base_currency] = {
        base_currency: item.base_currency,
        quote_currency: 'IDR',
        mid_market_rate: item.mid_market_rate,
        rate_date: item.rate_date,
        source: item.source,
        fetched_at: item.fetched_at,
        stale: false,
        historical_series: item.historical_series,
      };
    }

    return {
      quotes: freshQuotes,
      refreshedFromUpstream: true,
    };
  } catch {
    // Resilient fallback to PostgreSQL cached rates when offline or upstream unavailable
    if (cacheMap.size === FX_CURRENCY_CODES.length) {
      return {
        quotes: Object.fromEntries(cacheMap.entries()) as Record<FxCurrencyCode, ExchangeRateQuote>,
        refreshedFromUpstream: false,
      };
    }
    throw new Error(
      'Unable to fetch exchange rates from Frankfurter v2 and local cache is incomplete.'
    );
  }
}

export async function getSingleCorridorRate(fx: FxCurrencyCode): Promise<ExchangeRateQuote> {
  const { quotes } = await getMidMarketRates();
  return quotes[fx];
}

/**
 * Computes transparent Hidden Fee X-Ray breakdown comparing KirimUtuh (0% spread)
 * against traditional remittance banks (~4.5% FX spread + ~1.5% correspondent fee).
 */
export function calculateHiddenFeeXRay(
  amountFx: number,
  baseCurrency: FxCurrencyCode,
  midMarketRate: number
): HiddenFeeXRayResult {
  const grossMidMarketIdr = Math.floor(amountFx * midMarketRate);

  const spreadLossIdr = Math.round(
    grossMidMarketIdr * (TRADITIONAL_BANK_SPREAD_PERCENT / 100)
  );
  const correspondentFeeIdr = Math.round(
    grossMidMarketIdr * (TRADITIONAL_CORRESPONDENT_FEE_PERCENT / 100)
  );
  const totalBankLossIdr = spreadLossIdr + correspondentFeeIdr;
  const bankReceivedIdr = Math.max(0, grossMidMarketIdr - totalBankLossIdr);
  const bankEffectiveRate = Number(
    (midMarketRate * (1 - (TRADITIONAL_BANK_SPREAD_PERCENT + TRADITIONAL_CORRESPONDENT_FEE_PERCENT) / 100)).toFixed(4)
  );

  return {
    base_currency: baseCurrency,
    amount_fx: amountFx,
    mid_market_rate: midMarketRate,
    kirimutuh: {
      spread_percent: 0,
      fee_idr: 0,
      effective_rate: midMarketRate,
      received_idr: grossMidMarketIdr,
    },
    traditional_bank: {
      spread_percent: TRADITIONAL_BANK_SPREAD_PERCENT,
      correspondent_fee_percent: TRADITIONAL_CORRESPONDENT_FEE_PERCENT,
      total_hidden_loss_percent:
        TRADITIONAL_BANK_SPREAD_PERCENT + TRADITIONAL_CORRESPONDENT_FEE_PERCENT,
      effective_rate: bankEffectiveRate,
      hidden_spread_loss_idr: spreadLossIdr,
      correspondent_fee_idr: correspondentFeeIdr,
      total_fee_loss_idr: totalBankLossIdr,
      received_idr: bankReceivedIdr,
    },
    saved_idr: grossMidMarketIdr - bankReceivedIdr,
  };
}
