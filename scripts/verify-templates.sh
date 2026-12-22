#!/usr/bin/env bash
# Generate every project kind and runtime into a temporary directory and run its tests.
#
# Usage: verify-templates.sh [settings.xml] [--only kind/runtime] [--keep]
#   settings.xml        a Maven settings file that uses Maven Central only (passed to mvn with -s)
#   --only kind/runtime test one combination, for example rules/kogito-quarkus
#   --keep              keep the generated projects and print where they are
#
# Exit status: 0 when every combination builds and passes its tests, 1 otherwise.
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
SETTINGS=""
ONLY=""
KEEP=0
while [ $# -gt 0 ]; do
  case "$1" in
    --only) ONLY="$2"; shift 2 ;;
    --keep) KEEP=1; shift ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) SETTINGS="$1"; shift ;;
  esac
done

MVN=(mvn -B -q)
if [ -n "$SETTINGS" ]; then
  [ -f "$SETTINGS" ] || { echo "settings file not found: $SETTINGS" >&2; exit 2; }
  MVN+=(-s "$SETTINGS")
fi

WORK="$(mktemp -d "${TMPDIR:-/tmp}/kie-templates.XXXXXX")"
cleanup() { [ "$KEEP" = 1 ] && echo "Generated projects kept in $WORK" || rm -rf "$WORK"; }
trap cleanup EXIT

COMBOS=("fact-model/jar")
for kind in rules decision-model ruleflow; do
  for rt in embedded kogito-quarkus kogito-spring-boot; do COMBOS+=("$kind/$rt"); done
done

failed=0
results=()
for combo in "${COMBOS[@]}"; do
  kind="${combo%%/*}"; rt="${combo##*/}"
  if [ -n "$ONLY" ] && [ "$ONLY" != "$combo" ] && [ "$ONLY" != "$kind/$rt" ]; then continue; fi
  name="verify-${kind}-${rt}"
  dir="$WORK/$name"
  log="$WORK/$name.log"
  printf '%-34s ' "$combo"
  if [ "$kind" = fact-model ]; then runtime_arg=(); else runtime_arg=(--runtime "$rt"); fi
  if ! python3 "$HERE/scaffold.py" --kind "$kind" "${runtime_arg[@]}" --name "$name" --out "$dir" --quiet >"$log" 2>&1; then
    echo "FAIL (scaffold)"; tail -5 "$log"; failed=1; results+=("FAIL $combo"); continue
  fi
  # A generated project must not contain an unresolved placeholder
  if grep -rIlE '\{\{[A-Za-z]+\}\}' "$dir" >/dev/null 2>&1; then
    echo "FAIL (unresolved placeholder)"; grep -rIlE '\{\{[A-Za-z]+\}\}' "$dir"; failed=1; results+=("FAIL $combo"); continue
  fi
  if (cd "$dir" && "${MVN[@]}" test >>"$log" 2>&1); then
    tests="$(cat "$dir"/target/surefire-reports/*.txt 2>/dev/null | grep -h 'Tests run' | awk -F'[:,]' '{s+=$2} END {print s+0}')"
    # Embedded projects must not carry a logging binding outside test scope
    if [ "$rt" = embedded ]; then
      bad="$(cd "$dir" && "${MVN[@]}" dependency:tree -DoutputFile="$dir/tree.txt" -Dincludes='org.slf4j:slf4j-simple,org.slf4j:slf4j-reload4j,org.slf4j:slf4j-jdk14,ch.qos.logback,org.apache.logging.log4j:log4j-slf4j2-impl' >>"$log" 2>&1; grep -E ':(compile|runtime|provided)' "$dir/tree.txt" 2>/dev/null)"
      if [ -n "$bad" ]; then echo "FAIL (logging binding outside test scope: $bad)"; failed=1; results+=("FAIL $combo"); continue; fi
    fi
    echo "ok   ($tests tests)"; results+=("ok   $combo")
  else
    echo "FAIL (mvn test)"; grep -E 'ERROR|FAIL|Tests run' "$log" | head -15
    if [ "$rt" = embedded ]; then echo "     hint: embedded projects need rules-engine-adaptors in your local Maven repository (mvn install in its project)"; fi
    failed=1; results+=("FAIL $combo")
  fi
done

echo
printf '%s\n' "${results[@]}"
if [ "$failed" = 0 ]; then echo "All combinations passed."; else echo "Some combinations FAILED."; fi
exit "$failed"
