import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { handleRouteException } from '@/lib/utils/http';

export async function GET() {
  try {
    const admin = createSupabaseAdminClient();
    const { data: integrity, error: integrityError } = await admin.rpc(
      'verify_ledger_integrity'
    );

    if (integrityError) {
      throw new Error(integrityError.message);
    }

    const { data: rateMeta } = await admin
      .from('exchange_rates_cache')
      .select('base_currency, mid_market_rate, rate_date, source, fetched_at')
      .order('base_currency', { ascending: true });

    // Include security audit logs only if caller is an authenticated admin
    let securityLogs = null;
    try {
      const serverClient = await createSupabaseServerClient();
      const {
        data: { user },
      } = await serverClient.auth.getUser();

      if (user) {
        const { data: profile } = await serverClient
          .from('users')
          .select('role')
          .eq('id', user.id)
          .single();

        if (profile?.role === 'admin') {
          const { data: logs } = await admin
            .from('security_audit_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(50);
          securityLogs = logs ?? [];
        }
      }
    } catch {
      // Non-blocking if called outside request cookie context
    }

    return NextResponse.json({
      ok: true,
      service: 'kirimutuh-core-engine',
      database_engine: 'Supabase PostgreSQL 17 (ACID Row-Level Locking)',
      ledger_integrity: integrity,
      exchange_rate_cache: rateMeta ?? [],
      security_audit_logs: securityLogs,
    });
  } catch (err) {
    return handleRouteException(err);
  }
}
