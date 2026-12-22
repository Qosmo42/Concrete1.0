import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Download,
  Gauge,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useCategories,
  useCategoryColors,
  useDeleteTx,
  useImportTx,
  useTransactions,
} from '@/hooks/queries';
import { useDebounce } from '@/hooks/useDebounce';
import { useUIStore } from '@/stores/uiStore';
import { txApi } from '@/api/endpoints';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';
import { Badge, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { EditTxModal } from '@/components/business/QuickAddModal';
import { TransactionRow } from '@/components/business/TransactionRow';
import { formatCNY, sumCents } from '@/utils/money';
import { csvToTransactions, transactionsToCsv } from '@/utils/csv';
import { downloadFile, readFileText } from '@/utils/download';
import { generateStressData } from '@/utils/stress';
import { today } from '@/utils/date';
import type { Transaction, TxType } from '@/types';

const PAGE_SIZE = 20;

export default function TransactionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const setQuickAddOpen = useUIStore((s) => s.setQuickAddOpen);

  // URL 查询参数双向同步
  const from = searchParams.get('from') || '';
  const to = searchParams.get('to') || '';
  const type = (searchParams.get('type') as TxType | '') || '';
  const category = searchParams.get('category') || '';
  const urlQ = searchParams.get('q') || '';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(urlQ);
  useEffect(() => setSearchInput(urlQ), [urlQ]);
  const debouncedQ = useDebounce(searchInput, 260);
  // 压测大数据搜索时使用 useDeferredValue 保障输入框零卡顿
  const deferredSearch = useDeferredValue(searchInput);

  const updateParams = useCallback(
    (patch: Record<string, string | number | undefined>, resetPage = true) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([k, v]) => {
            if (v === undefined || v === '' || (k === 'page' && Number(v) <= 1)) next.delete(k);
            else next.set(k, String(v));
          });
          if (resetPage && !('page' in patch)) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  useEffect(() => {
    if (debouncedQ !== urlQ) updateParams({ q: debouncedQ });
  }, [debouncedQ, urlQ, updateParams]);

  // 性能压测模式状态
  const [stressMode, setStressMode] = useState(false);
  const [virtualEnabled, setVirtualEnabled] = useState(true);
  const [renderMs, setRenderMs] = useState<number | null>(null);
  const [domNodes, setDomNodes] = useState<number>(0);
  const stressBase = useMemo(() => (stressMode ? generateStressData(5000) : []), [stressMode]);
  const listContainerRef = useRef<HTMLDivElement>(null);
  const measureStartRef = useRef<number>(0);

  const [editing, setEditing] = useState<Transaction | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);

  const { data: categories = [] } = useCategories();
  const colors = useCategoryColors();
  const deleteTx = useDeleteTx();
  const importTx = useImportTx();

  const query = useMemo(
    () => ({
      from: from || undefined,
      to: to || undefined,
      type: (type || undefined) as TxType | undefined,
      category: category || undefined,
      q: urlQ || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [from, to, type, category, urlQ, page],
  );

  const { data, isLoading, isFetching } = useTransactions(query, !stressMode);

  // 压测模式下在前端本地实时过滤 5,000 条数据
  const stressFiltered = useMemo(() => {
    if (!stressMode) return [];
    const kw = deferredSearch.trim().toLowerCase();
    return stressBase.filter((t) => {
      if (type && t.type !== type) return false;
      if (category && t.category !== category) return false;
      if (from && t.occurred_at < from) return false;
      if (to && t.occurred_at > to) return false;
      if (kw && !t.note.toLowerCase().includes(kw) && !t.category.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [stressMode, stressBase, type, category, from, to, deferredSearch]);

  const stressSums = useMemo(() => {
    if (!stressMode) return { income: 0, expense: 0 };
    return {
      income: sumCents(stressFiltered.filter((t) => t.type === 'income').map((t) => t.amount_cents)),
      expense: sumCents(stressFiltered.filter((t) => t.type === 'expense').map((t) => t.amount_cents)),
    };
  }, [stressMode, stressFiltered]);

  // 虚拟列表配置
  const virtualizer = useVirtualizer({
    count: stressMode && virtualEnabled ? stressFiltered.length : 0,
    getScrollElement: () => listContainerRef.current,
    estimateSize: () => 58,
    overscan: 8,
  });

  // 测量压测模式切换渲染耗时与 DOM 节点数
  useLayoutEffect(() => {
    if (!stressMode) return;
    if (measureStartRef.current > 0) {
      const elapsed = performance.now() - measureStartRef.current;
      setRenderMs(Math.round(elapsed * 10) / 10);
      measureStartRef.current = 0;
    }
    const count = listContainerRef.current?.querySelectorAll('[data-tx-row]').length ?? 0;
    setDomNodes(count);
  }, [stressMode, virtualEnabled, stressFiltered.length]);

  const toggleStress = () => {
    measureStartRef.current = performance.now();
    setStressMode((v) => {
      const next = !v;
      if (next) toast.info('已生成 5,000 条虚拟流水（仅本地内存，不影响真实账本）');
      return next;
    });
  };

  const toggleVirtual = (enable: boolean) => {
    measureStartRef.current = performance.now();
    setVirtualEnabled(enable);
  };

  const handleEdit = useCallback((tx: Transaction) => setEditing(tx), []);
  const handleDelete = useCallback(
    (tx: Transaction) => {
      if (tx.id < 0) return toast.info('压测虚拟流水不支持删除');
      deleteTx.mutate(tx.id);
    },
    [deleteTx],
  );

  // 安全导出 CSV（含公式注入防护）
  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const list = stressMode
        ? stressFiltered
        : (await txApi.list({ ...query, page: 1, pageSize: 10000 })).items;
      if (!list.length) return toast.info('当前筛选条件下暂无可导出流水');
      const csv = transactionsToCsv(list);
      downloadFile(csv, `finflow-transactions-${today()}.csv`, 'text/csv;charset=utf-8');
      toast.success(`已安全导出 ${list.length} 条流水（已启用公式注入转义）`);
    } catch {
      toast.error('导出失败');
    } finally {
      setExporting(false);
    }
  };

  // 导入 CSV
  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readFileText(file);
      const { items, errors } = csvToTransactions(text);
      if (errors.length) {
        toast.error(`CSV 格式有误：${errors[0]}（共 ${errors.length} 处）`);
        return;
      }
      if (!items.length) return toast.info('文件中未找到有效流水记录');
      importTx.mutate(items);
    } catch {
      toast.error('文件读取失败');
    }
  };

  const hasFilters = !!(from || to || type || category || searchInput);
  const resetFilters = () => {
    setSearchInput('');
    setSearchParams({}, { replace: true });
  };

  const total = stressMode ? stressFiltered.length : data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const incomeSum = stressMode ? stressSums.income : data?.sum.income ?? 0;
  const expenseSum = stressMode ? stressSums.expense : data?.sum.expense ?? 0;
  const uniqueCategoryNames = useMemo(() => Array.from(new Set(categories.map((c) => c.name))), [categories]);

  return (
    <div className="space-y-4 animate-fade-up">
      {/* 顶部工具栏 & 筛选面板 */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setQuickAddOpen(true)} size="sm">
              <Plus className="h-4 w-4" /> 记一笔
            </Button>
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} loading={importTx.isPending}>
              <Upload className="h-3.5 w-3.5" /> 导入 CSV
            </Button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleImportCsv} />
            <Button variant="outline" size="sm" onClick={handleExportCsv} loading={exporting}>
              <Download className="h-3.5 w-3.5" /> 导出 CSV
            </Button>
          </div>

          {/* 性能压测演示开关 */}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={stressMode ? 'primary' : 'secondary'} size="sm" onClick={toggleStress}>
              <Zap className="h-3.5 w-3.5" />
              {stressMode ? '退出 5,000 条压测' : '性能压测（5,000 条）'}
            </Button>
          </div>
        </div>

        {/* 压测控制条 */}
        {stressMode && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-inner border border-primary/25 bg-primary/10 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                <Gauge className="h-4 w-4" /> 渲染性能对比模式
              </span>
              <span className="num text-muted">
                总数据：<strong className="text-fg">{stressFiltered.length.toLocaleString()}</strong> 条
              </span>
              <span className="num text-muted">
                挂载 DOM 节点：<strong className="text-fg">{virtualEnabled ? virtualizer.getVirtualItems().length : domNodes}</strong> 个
              </span>
              {renderMs !== null && (
                <span className="num text-muted">
                  本次切换耗时：
                  <strong className={virtualEnabled ? 'text-income' : 'text-expense'}>{renderMs} ms</strong>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant={virtualEnabled ? 'primary' : 'outline'}
                onClick={() => toggleVirtual(true)}
              >
                <Sparkles className="h-3.5 w-3.5" /> 虚拟滚动（优化后）
              </Button>
              <Button
                size="sm"
                variant={!virtualEnabled ? 'danger' : 'outline'}
                onClick={() => toggleVirtual(false)}
              >
                普通渲染（5,000 节点）
              </Button>
            </div>
          </div>
        )}

        {/* 多条件筛选区（URL 参数同步） */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input
              aria-label="搜索备注或分类"
              placeholder="搜索备注或分类（URL 同步）..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9"
            />
          </div>

          <Select aria-label="按类型筛选" value={type} onChange={(e) => updateParams({ type: e.target.value })}>
            <option value="">全部类型</option>
            <option value="expense">支出</option>
            <option value="income">收入</option>
          </Select>

          <Select aria-label="按分类筛选" value={category} onChange={(e) => updateParams({ category: e.target.value })}>
            <option value="">全部分类</option>
            {uniqueCategoryNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>

          <Input
            type="date"
            aria-label="开始日期"
            value={from}
            onChange={(e) => updateParams({ from: e.target.value })}
          />
          <Input
            type="date"
            aria-label="结束日期"
            value={to}
            onChange={(e) => updateParams({ to: e.target.value })}
          />
        </div>

        {/* 筛选汇总栏 */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t hairline pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-muted">
              共 <strong className="num text-fg">{total.toLocaleString()}</strong> 条记录
              {isFetching && !stressMode && <span className="ml-1.5 text-primary">更新中…</span>}
            </span>
            <span className="num text-muted">
              收入 <strong className="text-income">+{formatCNY(incomeSum)}</strong>
            </span>
            <span className="num text-muted">
              支出 <strong className="text-expense">-{formatCNY(expenseSum)}</strong>
            </span>
            <span className="num text-muted">
              净额 <strong className="text-fg">{formatCNY(incomeSum - expenseSum, { sign: true })}</strong>
            </span>
          </div>
          {hasFilters && (
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" /> 清空筛选
            </button>
          )}
        </div>
      </Card>

      {/* 列表主体 */}
      <Card className="p-3 sm:p-5">
        {stressMode ? (
          virtualEnabled ? (
            /* 虚拟滚动列表：仅挂载可视区约 12~16 个 DOM 节点 */
            <div ref={listContainerRef} className="scrollbar-thin h-[540px] overflow-y-auto pr-1">
              <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative', width: '100%' }}>
                {virtualizer.getVirtualItems().map((vRow) => {
                  const tx = stressFiltered[vRow.index];
                  return (
                    <div
                      key={tx.id}
                      data-tx-row
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: `${vRow.size}px`,
                        transform: `translateY(${vRow.start}px)`,
                      }}
                    >
                      <TransactionRow tx={tx} color={colors.get(tx.category)} compact />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* 普通渲染：一次性挂载全部 5,000 个节点用于对比 */
            <div ref={listContainerRef} className="scrollbar-thin h-[540px] divide-y hairline overflow-y-auto pr-1">
              {stressFiltered.map((tx) => (
                <div key={tx.id} data-tx-row>
                  <TransactionRow tx={tx} color={colors.get(tx.category)} compact />
                </div>
              ))}
            </div>
          )
        ) : isLoading ? (
          <div className="space-y-2.5 p-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : data?.items.length ? (
          <>
            <div className="divide-y hairline">
              {data.items.map((tx) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  color={colors.get(tx.category)}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                />
              ))}
            </div>

            {/* 分页器 */}
            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t hairline pt-4 text-xs">
                <Badge>
                  第 {page} / {totalPages} 页
                </Badge>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => updateParams({ page: page - 1 }, false)}
                  >
                    上一页
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => updateParams({ page: page + 1 }, false)}
                  >
                    下一页
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            title="没有符合条件的流水"
            desc={hasFilters ? '可以尝试放宽日期区间或清空筛选条件' : '点击上方「记一笔」添加首笔账单'}
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  清空筛选
                </Button>
              ) : (
                <Button size="sm" onClick={() => setQuickAddOpen(true)}>
                  记一笔
                </Button>
              )
            }
          />
        )}
      </Card>

      <EditTxModal tx={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
