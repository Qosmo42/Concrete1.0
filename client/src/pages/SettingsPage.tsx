import { useState } from 'react';
import { Download, KeyRound, Monitor, Moon, Palette, Plus, Sun, Tag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTheme } from '@/hooks/useTheme';
import { useCategories, useCreateCategory, useDeleteCategory } from '@/hooks/queries';
import { useAuthStore } from '@/stores/authStore';
import { authApi, exportApi } from '@/api/endpoints';
import { getErrorMessage } from '@/api/client';
import { Card, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Primitives';
import { downloadFile } from '@/utils/download';
import { today } from '@/utils/date';
import type { ThemeMode } from '@/stores/uiStore';
import type { TxType } from '@/types';
import { cn } from '@/utils/cn';

const SWATCHES = ['#4F46E5', '#F97316', '#0EA5E9', '#EC4899', '#8B5CF6', '#10B981', '#F43F5E', '#14B8A6', '#F59E0B', '#64748B'];

export default function SettingsPage() {
  const { mode, setTheme } = useTheme();
  const user = useAuthStore((s) => s.user);
  const { data: categories = [] } = useCategories();
  const createCat = useCreateCategory();
  const deleteCat = useDeleteCategory();

  const [catType, setCatType] = useState<TxType>('expense');
  const [catName, setCatName] = useState('');
  const [catColor, setCatColor] = useState(SWATCHES[0]);
  const [exporting, setExporting] = useState(false);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);

  const filteredCats = categories.filter((c) => c.type === catType);

  const handleAddCat = (e: React.FormEvent) => {
    e.preventDefault();
    const name = catName.trim();
    if (!name) return toast.error('请输入分类名称');
    createCat.mutate(
      { type: catType, name, color: catColor },
      { onSuccess: () => setCatName('') },
    );
  };

  const handleExportJson = async () => {
    setExporting(true);
    try {
      const data = await exportApi.all();
      downloadFile(JSON.stringify(data, null, 2), `finflow-backup-${today()}.json`, 'application/json;charset=utf-8');
      toast.success('已导出全量 JSON 数据备份');
    } catch (e) {
      toast.error(getErrorMessage(e, '导出失败'));
    } finally {
      setExporting(false);
    }
  };

  const handleChangePwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) return toast.error('新密码至少 6 位');
    setChangingPwd(true);
    try {
      await authApi.changePassword({ oldPassword, newPassword });
      toast.success('密码修改成功');
      setOldPassword('');
      setNewPassword('');
    } catch (e) {
      toast.error(getErrorMessage(e, '修改密码失败'));
    } finally {
      setChangingPwd(false);
    }
  };

  const themes: { value: ThemeMode; label: string; desc: string; icon: typeof Sun }[] = [
    { value: 'light', label: '浅色模式', desc: '高亮清爽画布', icon: Sun },
    { value: 'dark', label: '深色模式', desc: '护眼暗夜界面', icon: Moon },
    { value: 'system', label: '跟随系统', desc: '自动同步 OS 外观', icon: Monitor },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 animate-fade-up">
      {/* 1. 外观主题设置 */}
      <Card className="lg:col-span-6">
        <CardHeader icon={<Palette className="h-4 w-4" />} title="主题与外观" subtitle="基于 CSS 变量零刷新切换，图表自动同步配色" />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {themes.map(({ value, label, desc, icon: Icon }) => {
            const active = mode === value;
            return (
              <button
                key={value}
                onClick={() => setTheme(value)}
                className={cn(
                  'rounded-inner border p-3.5 text-left transition',
                  active ? 'border-primary bg-primary/10' : 'hairline bg-subtle/60 hover:bg-subtle',
                )}
              >
                <Icon className={cn('h-4 w-4', active ? 'text-primary' : 'text-muted')} aria-hidden />
                <p className="mt-2.5 text-xs font-semibold text-fg">{label}</p>
                <p className="mt-0.5 text-[11px] text-muted">{desc}</p>
              </button>
            );
          })}
        </div>
      </Card>

      {/* 2. 数据备份导出 */}
      <Card className="flex flex-col justify-between lg:col-span-6">
        <CardHeader
          icon={<Download className="h-4 w-4" />}
          title="全量数据导出"
          subtitle="包含所有收支流水、月度预算与自定义分类，格式为标准 JSON"
        />
        <div className="inner flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="text-xs">
            <p className="font-medium text-fg">当前登录账号：@{user?.username}</p>
            <p className="mt-0.5 text-muted">所有金额均以整数“分”无损保存，便于迁移与二次分析</p>
          </div>
          <Button onClick={handleExportJson} loading={exporting} size="sm">
            <Download className="h-4 w-4" /> 导出 JSON 备份
          </Button>
        </div>
      </Card>

      {/* 3. 自定义分类管理 */}
      <Card className="lg:col-span-7">
        <CardHeader
          icon={<Tag className="h-4 w-4" />}
          title="收支分类管理"
          subtitle="自定义你的高频消费或收入类目"
          action={
            <Segmented<TxType>
              ariaLabel="分类收支类型"
              value={catType}
              onChange={setCatType}
              options={[
                { value: 'expense', label: '支出' },
                { value: 'income', label: '收入' },
              ]}
            />
          }
        />

        <div className="mb-4 flex flex-wrap gap-2">
          {filteredCats.map((c) => (
            <span
              key={c.id}
              className="inline-flex items-center gap-2 rounded-full border hairline bg-subtle/70 py-1 pl-2.5 pr-1.5 text-xs"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
              <span className="font-medium text-fg">{c.name}</span>
              <button
                onClick={() => deleteCat.mutate(c.id)}
                aria-label={`删除分类 ${c.name}`}
                className="grid h-5 w-5 place-items-center rounded-full text-muted transition hover:bg-card hover:text-expense"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>

        <form onSubmit={handleAddCat} className="space-y-3 border-t hairline pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="新分类名称"
              placeholder="输入新分类名称（如：宠物、咖啡）"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              maxLength={20}
              className="flex-1 min-w-[180px]"
            />
            <Button type="submit" loading={createCat.isPending}>
              <Plus className="h-4 w-4" /> 添加分类
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">标签色：</span>
            {SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setCatColor(hex)}
                aria-label={`选择颜色 ${hex}`}
                className={cn('h-5 w-5 rounded-full transition', catColor === hex && 'ring-2 ring-primary ring-offset-2 ring-offset-card')}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </form>
      </Card>

      {/* 4. 账号安全 */}
      <Card className="lg:col-span-5">
        <CardHeader
          icon={<KeyRound className="h-4 w-4" />}
          title="账号安全"
          subtitle={user?.username === 'demo' ? '演示账号处于只读密码保护状态' : '定期更新密码保障账本安全'}
        />
        <form onSubmit={handleChangePwd} className="space-y-3.5">
          <Field label="原密码" htmlFor="pwd-old">
            <Input
              id="pwd-old"
              type="password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              disabled={user?.username === 'demo'}
              autoComplete="current-password"
            />
          </Field>
          <Field label="新密码（至少 6 位）" htmlFor="pwd-new">
            <Input
              id="pwd-new"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={user?.username === 'demo'}
              autoComplete="new-password"
            />
          </Field>
          <Button type="submit" loading={changingPwd} disabled={user?.username === 'demo'}>
            更新密码
          </Button>
        </form>
      </Card>
    </div>
  );
}
