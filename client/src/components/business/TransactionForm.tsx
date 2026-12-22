import { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Primitives';
import { useCategories } from '@/hooks/queries';
import { centsToYuan, yuanToCents } from '@/utils/money';
import { today } from '@/utils/date';
import type { Transaction, TransactionInput } from '@/types';

/** 与后端 Zod 规则保持一致的表单校验 */
const schema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z
    .string()
    .trim()
    .min(1, '请输入金额')
    .regex(/^\d+(\.\d{1,2})?$/, '金额最多两位小数')
    .refine((v) => yuanToCents(v) > 0, '金额必须大于 0')
    .refine((v) => yuanToCents(v) <= 10_000_000_000, '金额过大'),
  category: z.string().min(1, '请选择分类'),
  occurred_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '请选择日期'),
  note: z.string().max(200, '备注最多 200 个字符'),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  initial?: Transaction | null;
  submitting?: boolean;
  onSubmit: (data: TransactionInput) => void;
  onCancel?: () => void;
}

export function TransactionForm({ initial, submitting, onSubmit, onCancel }: Props) {
  const { data: categories = [] } = useCategories();
  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: initial?.type ?? 'expense',
      amount: initial ? centsToYuan(initial.amount_cents) : '',
      category: initial?.category ?? '',
      occurred_at: initial?.occurred_at ?? today(),
      note: initial?.note ?? '',
    },
  });

  const type = watch('type');
  const options = useMemo(() => categories.filter((c) => c.type === type), [categories, type]);

  // 切换收支类型或分类加载完成时，自动选择第一个可用分类
  useEffect(() => {
    const current = getValues('category');
    if (options.length && !options.some((o) => o.name === current)) setValue('category', options[0].name);
  }, [options, getValues, setValue]);

  const submit = handleSubmit((v) =>
    onSubmit({
      type: v.type,
      amount_cents: yuanToCents(v.amount),
      category: v.category,
      occurred_at: v.occurred_at,
      note: v.note.trim(),
    }),
  );

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Controller
        control={control}
        name="type"
        render={({ field }) => (
          <Segmented
            ariaLabel="收支类型"
            value={field.value}
            onChange={field.onChange}
            className="w-full [&>button]:flex-1"
            options={[
              { value: 'expense', label: '支出' },
              { value: 'income', label: '收入' },
            ]}
          />
        )}
      />

      <Field label="金额（元）" htmlFor="tx-amount" error={errors.amount?.message}>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">¥</span>
          <Input
            id="tx-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            autoFocus
            invalid={!!errors.amount}
            aria-describedby={errors.amount ? 'tx-amount-error' : undefined}
            className={`num pl-7 text-lg font-semibold ${type === 'income' ? 'text-income' : 'text-expense'}`}
            {...register('amount')}
          />
        </div>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="分类" htmlFor="tx-category" error={errors.category?.message}>
          <Select id="tx-category" {...register('category')}>
            {options.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="日期" htmlFor="tx-date" error={errors.occurred_at?.message}>
          <Input id="tx-date" type="date" max={today()} {...register('occurred_at')} />
        </Field>
      </div>

      <Field label="备注" htmlFor="tx-note" error={errors.note?.message} hint="可选，最多 200 字">
        <Input id="tx-note" placeholder="例如：和同门聚餐" maxLength={200} {...register('note')} />
      </Field>

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            取消
          </Button>
        )}
        <Button type="submit" loading={submitting}>
          {initial ? '保存修改' : '记一笔'}
        </Button>
      </div>
    </form>
  );
}
