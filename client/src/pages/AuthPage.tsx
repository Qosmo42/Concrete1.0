import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, BarChart3, ShieldCheck, Sparkles, Wallet, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { authApi } from '@/api/endpoints';
import { getErrorMessage } from '@/api/client';
import { useAuthStore } from '@/stores/authStore';
import { useTheme } from '@/hooks/useTheme';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';

const loginSchema = z.object({
  username: z.string().trim().min(3, '用户名至少 3 位').max(20, '用户名最多 20 位'),
  password: z.string().min(6, '密码至少 6 位').max(64),
});

const registerSchema = loginSchema.extend({
  username: z
    .string()
    .trim()
    .min(3, '用户名至少 3 位')
    .max(20, '用户名最多 20 位')
    .regex(/^[a-zA-Z0-9_]+$/, '仅允许字母、数字与下划线'),
  nickname: z.string().trim().max(20, '昵称最多 20 字').optional(),
});

type Values = z.infer<typeof registerSchema>;

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  useTheme();
  const token = useAuthStore((s) => s.token);
  const setAuth = useAuthStore((s) => s.setAuth);
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';
  const [demoLoading, setDemoLoading] = useState(false);

  const isLogin = mode === 'login';
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(isLogin ? loginSchema : registerSchema),
    defaultValues: { username: '', password: '', nickname: '' },
  });

  if (token) return <Navigate to={from} replace />;

  const onSubmit = handleSubmit(async (v) => {
    try {
      const res = isLogin
        ? await authApi.login({ username: v.username, password: v.password })
        : await authApi.register({ username: v.username, password: v.password, nickname: v.nickname || undefined });
      setAuth(res.token, res.user);
      toast.success(isLogin ? `欢迎回来，${res.user.nickname || res.user.username}` : '注册成功');
      navigate(from, { replace: true });
    } catch (e) {
      toast.error(getErrorMessage(e, isLogin ? '登录失败' : '注册失败'));
    }
  });

  const handleDemo = async () => {
    setDemoLoading(true);
    try {
      const res = await authApi.login({ username: 'demo', password: 'demo123456' });
      setAuth(res.token, res.user);
      toast.success('已进入演示账号，内置 6 个月财务数据');
      navigate(from, { replace: true });
    } catch (e) {
      toast.error(getErrorMessage(e, '演示登录失败'));
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-canvas p-4 md:p-8">
      <div className="grid w-full max-w-5xl grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左侧 Bento 品牌展示区 */}
        <section className="bento relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-700 p-7 text-white lg:col-span-7 lg:p-9">
          <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-24 left-12 h-56 w-56 rounded-full bg-emerald-400/20 blur-3xl" aria-hidden />

          <div className="relative">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur-sm">
              <Wallet className="h-3.5 w-3.5" />
              <span>FinFlow · 个人财务可视化看板</span>
            </div>
            <h1 className="mt-6 text-2xl font-bold leading-snug tracking-tight sm:text-3xl">
              每一笔收支清晰可见，
              <br />
              掌控你的月度现金流。
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-indigo-100/90">
              基于 React 18、TypeScript、Bento Grid 与 ECharts 打造的现代化个人记账应用，支持多维报表、智能预算预警与万级流水虚拟滚动。
            </p>
          </div>

          <div className="relative mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { icon: BarChart3, title: '多维图表联动', desc: '趋势、环形与年度热力图' },
              { icon: Zap, title: '5,000+ 流畅滚动', desc: '虚拟列表零卡顿压测' },
              { icon: ShieldCheck, title: '全链路安全防护', desc: 'JWT、参数化 SQL、防注入' },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="rounded-inner bg-white/10 p-3.5 backdrop-blur-sm">
                <Icon className="h-4 w-4 text-indigo-200" aria-hidden />
                <p className="mt-2 text-xs font-semibold">{title}</p>
                <p className="mt-0.5 text-[11px] text-indigo-100/80">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 右侧认证卡片 */}
        <section className="bento flex flex-col justify-center p-7 lg:col-span-5 lg:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-fg">{isLogin ? '登录账号' : '创建新账号'}</h2>
            <p className="mt-1 text-xs text-muted">
              {isLogin ? '登录后同步你的流水、预算与自定义分类' : '只需几秒即可开启个人财务管理'}
            </p>
          </div>

          {/* 显眼的一键体验演示账号入口 */}
          <button
            type="button"
            onClick={handleDemo}
            disabled={demoLoading}
            className="mb-5 flex w-full items-center justify-between rounded-inner border border-primary/25 bg-primary/10 px-4 py-3 text-left transition hover:bg-primary/15 disabled:opacity-60"
          >
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <div>
                <p className="text-xs font-semibold text-primary">一键体验演示账号</p>
                <p className="text-[11px] text-muted">预置近 6 个月约 150 条流水与预算数据</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          </button>

          <div className="relative mb-5 flex items-center gap-3">
            <div className="flex-1 border-t hairline" />
            <span className="shrink-0 whitespace-nowrap text-[11px] text-muted">或使用账号{isLogin ? '登录' : '注册'}</span>
            <div className="flex-1 border-t hairline" />
          </div>

          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <Field label="用户名" htmlFor="auth-username" error={errors.username?.message}>
              <Input
                id="auth-username"
                autoComplete="username"
                placeholder="请输入用户名（如 demo）"
                invalid={!!errors.username}
                {...register('username')}
              />
            </Field>

            {!isLogin && (
              <Field label="昵称（可选）" htmlFor="auth-nickname" error={errors.nickname?.message}>
                <Input id="auth-nickname" placeholder="显示在侧边栏的称呼" {...register('nickname')} />
              </Field>
            )}

            <Field label="密码" htmlFor="auth-password" error={errors.password?.message}>
              <Input
                id="auth-password"
                type="password"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                placeholder="至少 6 位字符"
                invalid={!!errors.password}
                {...register('password')}
              />
            </Field>

            <Button type="submit" loading={isSubmitting} className="w-full" size="lg">
              {isLogin ? '立即登录' : '注册并登录'}
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-muted">
            {isLogin ? '还没有账号？' : '已有账号？'}{' '}
            <Link to={isLogin ? '/register' : '/login'} className="font-medium text-primary hover:underline">
              {isLogin ? '立即注册' : '返回登录'}
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
