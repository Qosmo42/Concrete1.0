#!/usr/bin/env bash
set -euo pipefail

TAG="${1:-v1.0.0}"
MSG="${2:-release: ${TAG}}"

echo "==> 1. 运行测试并编译 Linux 双架构二进制..."
./build.sh
(cd dist && shasum -a 256 \
  quickshare-linux-amd64 \
  quickshare-linux-arm64 > checksums.txt)

echo "==> 2. 提交并推送代码到 main..."
git add .
if ! git diff --cached --quiet; then
  git commit -m "$MSG"
fi
git push origin main

echo "==> 3. 清理旧的 ${TAG}（如存在）..."
gh release delete "$TAG" -y --cleanup-tag 2>/dev/null || true
git tag -d "$TAG" 2>/dev/null || true
git push origin ":refs/tags/$TAG" 2>/dev/null || true

echo "==> 4. 创建新标签并直接上传 Release 附件..."
git tag "$TAG"
git push origin "$TAG"
gh release create "$TAG" \
  dist/quickshare-linux-amd64 \
  dist/quickshare-linux-arm64 \
  dist/checksums.txt \
  --title "$TAG" \
  --generate-notes

echo "==> 5. 校验已上传的 Release 附件列表:"
gh release view "$TAG"
