import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { analyticsApi, budgetApi, categoryApi, txApi } from '@/api/endpoints';
import { getErrorMessage } from '@/api/client';
import type { Category, Period, TransactionInput, TxListResponse, TxQuery } from '@/types';

export const qk = {
  summary: (month: string) => ['summary', month] as const,
  report: (period: Period, anchor?: string) => ['report', period, anchor] as const,
  transactions: (q: TxQuery) => ['transactions', q] as const,
  budgets: (month: string) => ['budgets', month] as const,
  categories: ['categories'] as const,
};

/** 记账类变更会影响多处统计：统一失效相关缓存，图表自动刷新 */
const DATA_KEYS = [['transactions'], ['summary'], ['budgets'], ['report']];

function useInvalidateData() {
  const qc = useQueryClient();
  return () => Promise.all(DATA_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })));
}

export const useSummary = (month: string) =>
  useQuery({ queryKey: qk.summary(month), queryFn: () => analyticsApi.summary(month), placeholderData: keepPreviousData });

export const useReport = (period: Period, anchor?: string) =>
  useQuery({ queryKey: qk.report(period, anchor), queryFn: () => analyticsApi.report(period, anchor), placeholderData: keepPreviousData });

export const useTransactions = (q: TxQuery, enabled = true) =>
  useQuery({ queryKey: qk.transactions(q), queryFn: () => txApi.list(q), placeholderData: keepPreviousData, enabled });

export const useBudgets = (month: string) =>
  useQuery({ queryKey: qk.budgets(month), queryFn: () => budgetApi.list(month) });

export const useCategories = () =>
  useQuery({ queryKey: qk.categories, queryFn: categoryApi.list, staleTime: 5 * 60 * 1000 });

/** 分类名 → 颜色映射 */
export function useCategoryColors() {
  const { data } = useCategories();
  const map = new Map<string, string>();
  data?.forEach((c: Category) => map.set(c.name, c.color));
  return map;
}

export function useCreateTx() {
  const invalidate = useInvalidateData();
  return useMutation({
    mutationFn: (body: TransactionInput) => txApi.create(body),
    onSuccess: () => {
      toast.success('记账成功');
      return invalidate();
    },
    onError: (e) => toast.error(getErrorMessage(e, '记账失败')),
  });
}

export function useUpdateTx() {
  const invalidate = useInvalidateData();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: TransactionInput }) => txApi.update(id, body),
    onSuccess: () => {
      toast.success('已保存修改');
      return invalidate();
    },
    onError: (e) => toast.error(getErrorMessage(e, '保存失败')),
  });
}

/** 删除采用乐观更新：先从缓存中移除，失败时回滚 */
export function useDeleteTx() {
  const qc = useQueryClient();
  const invalidate = useInvalidateData();
  return useMutation({
    mutationFn: (id: number) => txApi.remove(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ['transactions'] });
      const snapshot = qc.getQueriesData<TxListResponse>({ queryKey: ['transactions'] });
      qc.setQueriesData<TxListResponse>({ queryKey: ['transactions'] }, (old) => {
        if (!old) return old;
        const target = old.items.find((t) => t.id === id);
        if (!target) return old;
        return {
          ...old,
          items: old.items.filter((t) => t.id !== id),
          total: old.total - 1,
          sum: {
            ...old.sum,
            [target.type]: old.sum[target.type] - target.amount_cents,
          },
        };
      });
      return { snapshot };
    },
    onError: (e, _id, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data));
      toast.error(getErrorMessage(e, '删除失败，已回滚'));
    },
    onSuccess: () => toast.success('已删除'),
    onSettled: () => invalidate(),
  });
}

export function useImportTx() {
  const invalidate = useInvalidateData();
  return useMutation({
    mutationFn: (items: TransactionInput[]) => txApi.import(items),
    onSuccess: (n) => {
      toast.success(`成功导入 ${n} 条流水`);
      return invalidate();
    },
    onError: (e) => toast.error(getErrorMessage(e, '导入失败')),
  });
}

export function useUpsertBudget() {
  const invalidate = useInvalidateData();
  return useMutation({
    mutationFn: budgetApi.upsert,
    onSuccess: () => {
      toast.success('预算已更新');
      return invalidate();
    },
    onError: (e) => toast.error(getErrorMessage(e, '预算保存失败')),
  });
}

export function useDeleteBudget() {
  const invalidate = useInvalidateData();
  return useMutation({
    mutationFn: budgetApi.remove,
    onSuccess: () => invalidate(),
    onError: (e) => toast.error(getErrorMessage(e, '删除失败')),
  });
}

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: categoryApi.create,
    onSuccess: () => {
      toast.success('分类已添加');
      return qc.invalidateQueries({ queryKey: qk.categories });
    },
    onError: (e) => toast.error(getErrorMessage(e, '添加失败')),
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: categoryApi.remove,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.categories }),
    onError: (e) => toast.error(getErrorMessage(e, '删除失败')),
  });
}
