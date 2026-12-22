import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Download, RefreshCw, Upload, XCircle } from "lucide-react";
import { adminAPI } from "@/api/admin";
import { Spinner } from "@/components/common/Spinner";
import { StatusTag } from "@/components/common/StatusTag";
import { Button } from "@/components/ui/button";
import { useNotice } from "@/contexts/NoticeContext";
import type { AndroidReleaseInfo } from "@/types/admin";
import { parseApkFile, type ParsedApkManifest } from "@/utils/apkParser";
import { cn } from "@/utils/cn";
import { formatDateTime, formatMB } from "./adminFormat";

interface SelectedApkState {
  file: File;
  parsing: boolean;
  manifest: ParsedApkManifest | null;
  parseError: string | null;
}

export function AndroidUpdatePanel() {
  const { notify, notifyError } = useNotice();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [release, setRelease] = useState<AndroidReleaseInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selected, setSelected] = useState<SelectedApkState | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const handleManualRefresh = () => {
    setRefreshing(true);
    void adminAPI
      .getAndroidRelease()
      .then((data) => setRelease(data))
      .catch((error) => notifyError(error))
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    void adminAPI
      .getAndroidRelease(controller.signal)
      .then((data) => setRelease(data))
      .catch((error) => {
        if (!controller.signal.aborted) {
          notifyError(error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [notifyError]);

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".apk")) {
      notify("请选择 .apk 格式的安装包文件", "error");
      return;
    }
    setSelected({ file, parsing: true, manifest: null, parseError: null });
    try {
      const manifest = await parseApkFile(file);
      setSelected({ file, parsing: false, manifest, parseError: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : "无法解析 APK 信息";
      setSelected({ file, parsing: false, manifest: null, parseError: message });
    }
  };

  let validationError: string | null = null;
  if (selected && release) {
    if (selected.parseError) {
      validationError = selected.parseError;
    } else if (selected.manifest) {
      if (selected.manifest.packageName !== release.package_name) {
        validationError = `包名不匹配：APK 为 ${selected.manifest.packageName}，要求为 ${release.package_name}`;
      } else if (
        release.version_code > 0 &&
        selected.manifest.versionCode < release.version_code
      ) {
        validationError = `版本号低于当前版本：APK 为 ${selected.manifest.versionCode}，当前为 ${release.version_code}`;
      }
    }
  }

  const canUpload =
    Boolean(selected) && !selected?.parsing && !validationError && !uploading;

  const handleUpload = async () => {
    if (!selected || !canUpload) return;
    setUploading(true);
    setProgress(0);
    try {
      const updated = await adminAPI.uploadAndroidApk(selected.file, setProgress);
      setRelease(updated);
      setSelected(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      notify(`已发布 v${updated.version_name} (${updated.version_code})`, "success");
    } catch (error) {
      notifyError(error);
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  if (loading && !release) {
    return <Spinner label="正在加载版本信息…" />;
  }

  return (
    <div className="space-y-5">
      {release && (
        <section className="surface-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">当前发布版本</h2>
            <div className="flex items-center gap-2">
              {release.available && (
                <Button variant="secondary" size="sm" asChild>
                  <a href={release.download_url} download>
                    <Download className="size-3.5" />
                    下载 APK
                  </a>
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                disabled={refreshing}
                onClick={handleManualRefresh}
              >
                <RefreshCw
                  className={refreshing ? "size-3.5 animate-spin" : "size-3.5"}
                />
                刷新
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-px bg-separator sm:grid-cols-4">
            <div className="bg-surface px-4 py-3">
              <div className="text-xs text-muted">包名</div>
              <div className="mt-1 truncate font-mono text-xs font-medium text-foreground">
                {release.package_name}
              </div>
            </div>
            <div className="bg-surface px-4 py-3">
              <div className="text-xs text-muted">版本号 / 版本名</div>
              <div className="mt-1 text-sm font-medium text-foreground tabular-nums">
                {release.available
                  ? `${release.version_name} (${release.version_code})`
                  : "—"}
              </div>
            </div>
            <div className="bg-surface px-4 py-3">
              <div className="text-xs text-muted">安装包大小</div>
              <div className="mt-1 text-sm font-medium text-foreground tabular-nums">
                {release.available ? formatMB(release.size / 1024 / 1024) : "—"}
              </div>
            </div>
            <div className="bg-surface px-4 py-3">
              <div className="text-xs text-muted">更新时间</div>
              <div className="mt-1 text-sm font-medium text-foreground tabular-nums">
                {release.available ? formatDateTime(release.updated_at) : "—"}
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="surface-card overflow-hidden">
        <div className="border-b border-separator px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">上传新版本 APK</h2>
        </div>

        <div className="space-y-4 p-5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".apk,application/vnd.android.package-archive"
            className="hidden"
            onChange={(e) => void handleFilePicked(e.target.files?.[0])}
          />

          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFilePicked(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-secondary/50 px-6 py-8 text-center transition-colors hover:border-accent/50 hover:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-60",
              dragging && "border-accent bg-accent-soft/30",
            )}
          >
            <Upload className="size-5 text-muted" />
            <div className="text-sm font-medium text-foreground">
              点击选择或拖拽 APK 文件到此处
            </div>
          </button>

          {selected && (
            <div className="space-y-3 rounded-lg border border-separator bg-surface-secondary/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">
                    {selected.file.name}
                  </div>
                  <div className="text-xs text-muted tabular-nums">
                    {formatMB(selected.file.size / 1024 / 1024)}
                  </div>
                </div>
                {selected.parsing ? (
                  <StatusTag tone="neutral" size="sm">
                    正在解析…
                  </StatusTag>
                ) : validationError ? (
                  <StatusTag tone="danger" size="sm">
                    <XCircle className="size-3.5" />
                    校验未通过
                  </StatusTag>
                ) : (
                  <StatusTag tone="success" size="sm">
                    <CheckCircle2 className="size-3.5" />
                    校验通过
                  </StatusTag>
                )}
              </div>

              {selected.manifest && (
                <dl className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-separator pt-3 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-muted">包名</dt>
                    <dd className="mt-0.5 font-mono text-foreground">
                      {selected.manifest.packageName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">版本名 (versionName)</dt>
                    <dd className="mt-0.5 font-mono text-foreground">
                      {selected.manifest.versionName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">版本号 (versionCode)</dt>
                    <dd className="mt-0.5 font-mono text-foreground tabular-nums">
                      {selected.manifest.versionCode}
                    </dd>
                  </div>
                </dl>
              )}

              {validationError && (
                <p className="text-xs text-danger">{validationError}</p>
              )}

              {uploading && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-xs text-muted tabular-nums">
                    <span>正在上传并校验…</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-default">
                    <div
                      className="h-full bg-accent transition-[width] duration-150"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={uploading}
                  onClick={() => {
                    setSelected(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                >
                  清除
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!canUpload}
                  onClick={() => void handleUpload()}
                >
                  <Upload className="size-3.5" />
                  {uploading ? "上传中…" : "上传并覆盖发布"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
