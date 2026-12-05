import { z } from 'zod';
import { CURRENCY_CODES, FX_CURRENCY_CODES } from '@/lib/types/domain';

export const pinSchema = z
  .string()
  .regex(/^[0-9]{6}$/, 'PIN wajib terdiri dari tepat 6 digit angka.');

export const registerSchema = z.object({
  email: z.string().email('Format email tidak valid.'),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter.'),
  fullName: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(100),
  role: z.enum(['sender', 'seeker', 'beneficiary']).default('sender'),
  countryCode: z.string().trim().min(2).max(3).default('ID'),
  pin: pinSchema.optional(),
});

export const loginSchema = z.object({
  email: z.string().email('Format email tidak valid.'),
  password: z.string().min(6, 'Kata sandi wajib diisi.'),
});

export const demoLoginSchema = z.object({
  persona: z.enum(['sender', 'seeker1', 'seeker2', 'beneficiary', 'admin']),
});

export const setPinSchema = z.object({
  newPin: pinSchema,
  currentPin: pinSchema.optional(),
});

export const updateProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Nama lengkap minimal 2 karakter.')
    .max(100, 'Nama lengkap maksimal 100 karakter.'),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,3}$/, 'Kode negara wajib 2 sampai 3 huruf kapital.'),
  role: z.enum(['sender', 'seeker', 'beneficiary']).optional(),
});

export const depositWalletSchema = z.object({
  currency: z.enum(CURRENCY_CODES),
  amount: z.number().positive('Nominal deposit harus lebih dari 0.').max(10_000_000_000),
});

export const splitRuleItemSchema = z.object({
  category: z.enum([
    'ESSENTIAL_LIVING',
    'EDUCATION',
    'BUSINESS_CAPITAL',
    'EMERGENCY',
    'HEALTHCARE',
    'CUSTOM',
  ]),
  title: z.string().trim().min(2).max(80),
  recipient_name: z.string().trim().min(2).max(80),
  bank_or_ewallet_name: z.string().trim().min(2).max(50),
  account_number: z.string().trim().min(5).max(34),
  beneficiary_user_id: z.string().uuid().nullable().optional(),
  percentage_share: z.number().gt(0).lte(100),
});

export const saveSplitRulesSchema = z
  .object({
    pin: pinSchema,
    rules: z.array(splitRuleItemSchema).min(1).max(6),
  })
  .refine(
    (val) => {
      const total = Math.round(
        val.rules.reduce((acc, item) => acc + item.percentage_share, 0) * 100
      ) / 100;
      return total === 100;
    },
    {
      message: 'Total persentase alokasi Smart Purpose Auto-Split wajib tepat 100%.',
      path: ['rules'],
    }
  );

export const placeOrderSchema = z
  .object({
    side: z.enum(['SELL', 'BUY']),
    baseCurrency: z.enum(FX_CURRENCY_CODES),
    amount: z.number().min(1, 'Minimal pertukaran adalah 1 unit valas.').max(1_000_000_000),
    orderType: z.enum(['MARKET', 'LIMIT']),
    targetRate: z.number().positive().optional(),
    autoSplit: z.boolean().default(true),
    pin: pinSchema,
  })
  .refine(
    (val) => val.orderType === 'MARKET' || (typeof val.targetRate === 'number' && val.targetRate > 0),
    {
      message: 'Target nilai tukar (targetRate) wajib diisi untuk Limit Swap.',
      path: ['targetRate'],
    }
  );

export const cancelOrderSchema = z.object({
  pin: pinSchema.optional(),
});
