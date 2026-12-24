#!/bin/sh
# 改版時（commit 之前）執行一次：新功能 `sh scripts/bump-version.sh`、修正 `sh scripts/bump-version.sh patch`、大改版 `... major`
# 會更新 VERSION（版本號＋台北日期）和 sw.js 的快取名稱，再重新產生 index.html、functions/api.js、functions/ics.js
# src/app.js 的 CHANGELOG 要自己在最上面加一筆
set -e
cd "$(dirname "$0")/.."
KIND=${1:-minor}
CUR=$(sed -n 1p VERSION | tr -d 'v ')
MA=$(echo "$CUR" | cut -d. -f1); MI=$(echo "$CUR" | cut -d. -f2); PA=$(echo "$CUR" | cut -d. -f3)
case "$KIND" in
  major) MA=$((MA + 1)); MI=0; PA=0 ;;
  patch) PA=$((PA + 1)) ;;
  *) MI=$((MI + 1)); PA=0 ;;
esac
NEW="$MA.$MI.$PA"
D=$(TZ=Asia/Taipei date +%Y/%m/%d)
printf 'v%s\n%s\n' "$NEW" "$D" > VERSION
sed -i -E "s/^const CACHE = '([a-z]+)-v[^']*'/const CACHE = '\1-v$NEW'/" sw.js
sh build.sh
echo "v$NEW（$D）"
