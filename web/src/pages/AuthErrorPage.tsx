import { useEffect } from "react";
import { CircleAlert } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { authAPI } from "@/api/auth";
import { BrandMark } from "@/components/common/BrandMark";
import { EmptyState } from "@/components/common/EmptyState";
import { Inline } from "@/components/common/Layout";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { usePageTitle } from "@/hooks/usePageTitle";
import { paths } from "@/router/routes";
import { clearEntryMode } from "@/utils/entryMode";
import { resolveLoginNext } from "@/utils/login";

export default function AuthErrorPage() {
  usePageTitle("登录未完成");
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const description =
    params.get("error_description")?.trim() || "登录未完成，请重新登录后再试。";
  const next = resolveLoginNext(params.get("next")) || paths.receive;

  useEffect(() => {
    if (!user) return;
    void navigate(next, { replace: true });
  }, [navigate, next, user]);

  if (user) return null;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <div className="mb-4 flex items-center justify-center gap-2.5">
          <BrandMark className="size-7" />
          <span className="text-[15px] font-semibold">慧云快投</span>
        </div>

        <section className="surface-card" role="alert">
          <EmptyState
            icon={<CircleAlert className="size-7 text-muted" />}
            title="登录未完成"
          >
            <p className="break-words">{description}</p>
            <Inline gap="sm" justify="center" className="mt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  clearEntryMode();
                  void navigate(paths.entry, { replace: true });
                }}
              >
                返回首页
              </Button>
              <Button
                type="button"
                onClick={() => {
                  window.location.assign(authAPI.oidcLoginUrl(next));
                }}
              >
                重新登录
              </Button>
            </Inline>
          </EmptyState>
        </section>
      </div>
    </main>
  );
}
