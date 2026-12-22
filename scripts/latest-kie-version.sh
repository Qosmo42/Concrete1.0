#!/usr/bin/env bash
# Find the latest Apache KIE (Drools, DMN, Kogito) release on Maven Central.
#
# Usage:
#   latest-kie-version.sh              print the latest release, for example 10.2.0
#   latest-kie-version.sh --details    also print the Quarkus and Spring Boot versions that release manages
#   latest-kie-version.sh --all        list every release (newest last)
#   latest-kie-version.sh VERSION --details   the platform versions of a specific release
#
# Exit status: 0 on success, 1 when Maven Central cannot be reached or the version does not exist.
set -eu

CENTRAL="${MAVEN_CENTRAL_URL:-https://repo1.maven.org/maven2}"
DETAILS=0
ALL=0
VERSION=""
for arg in "$@"; do
  case "$arg" in
    --details) DETAILS=1 ;;
    --all) ALL=1 ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) VERSION="$arg" ;;
  esac
done

get() { curl -fsS --max-time 15 "$1"; }

meta="$(get "$CENTRAL/org/drools/drools-bom/maven-metadata.xml")" || { echo "Cannot reach Maven Central ($CENTRAL)" >&2; exit 1; }

if [ "$ALL" = 1 ]; then
  printf '%s\n' "$meta" | sed -n 's#.*<version>\(.*\)</version>.*#\1#p'
  exit 0
fi

if [ -z "$VERSION" ]; then
  VERSION="$(printf '%s\n' "$meta" | sed -n 's#.*<release>\(.*\)</release>.*#\1#p')"
fi
[ -n "$VERSION" ] || { echo "Could not read the release from the Maven metadata" >&2; exit 1; }

if [ "$DETAILS" = 0 ]; then
  echo "$VERSION"
  exit 0
fi

bom="$(get "$CENTRAL/org/kie/kogito/kogito-dependencies-bom/$VERSION/kogito-dependencies-bom-$VERSION.pom")" \
  || { echo "KIE $VERSION has no kogito-dependencies-bom on Maven Central" >&2; exit 1; }
quarkus="$(printf '%s\n' "$bom" | sed -n 's#.*<version.io.quarkus>\(.*\)</version.io.quarkus>.*#\1#p' | head -1)"
spring="$(printf '%s\n' "$bom" | sed -n 's#.*<version.org.springframework.boot>\(.*\)</version.org.springframework.boot>.*#\1#p' | head -1)"
echo "kie=$VERSION"
echo "quarkus=${quarkus:-unknown}"
echo "spring-boot=${spring:-unknown}"
