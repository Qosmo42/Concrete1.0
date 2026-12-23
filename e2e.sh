#!/usr/bin/env bash
# End-to-end scenarios through the real CLIs. Prints each step; exits 1 on the first unexpected outcome.
set -u
cd "$(dirname "$0")"
REPO=$PWD
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
FAILED=0
SKILL=$PWD/skills/discovery/scripts

expect() {  # expect ok|refused|blocked DESCRIPTION -- COMMAND...
  local want=$1 what=$2; shift 3
  local out; out=$("$@" 2>&1); local code=$?
  local got=ok; [ $code -eq 1 ] && got=refused; [ $code -eq 2 ] && got=blocked
  if [ "$got" = "$want" ]; then echo "ok   $what: $out" | head -c 300; echo
  else echo "FAIL $what: wanted $want, got $got (exit $code): $out"; FAILED=1; fi
}
board() { python3 "$SKILL/board.py" "$@"; }
gate() { printf '%s' "$1" | python3 "$SKILL/gate.py"; }

echo "== skills: every SKILL.md names its folder and describes itself"
for f in skills/*/SKILL.md; do
  expect ok "$f header" -- grep -q "^name: $(basename "$(dirname "$f")")$" "$f"
  expect ok "$f description" -- grep -q "^description: ." "$f"
done

echo "== challenges: a counterexample passes only if it breaks the flawed implementation"
for spec in 'schedule [3,3,2,2,2] ok' 'schedule [1,1,1,1,1] refused' 'reads [3,1,2] ok' 'reads [1,2,3] refused' \
            'events [[2,false],[1,true]] ok' 'events [[1,true],[2,false]] refused'; do
  set -- $spec; printf '%s\n' "$2" > "$WORK/answer.json"
  expect "$3" "challenge $1 $2" -- python3 challenges.py "$1" "$WORK/answer.json"
done

echo "== frontier: six items, 64 trials enumerate every subset"
expect ok "frontier exhaustive" -- sh -c "python3 '$SKILL/frontier.py' demo/projects.json --trials 64 | grep -q '\"exhaustive\": true'"

echo "== board: one discovery round from the project folder"
PROJECT=$WORK/project; mkdir -p "$PROJECT/sub"; cd "$PROJECT"
unset DISCOVERY_DIR
expect refused "init with an empty axis" -- board init p --axis source
expect ok "init" -- board init "call the side earlier" --axis source=feed,book,chain --axis moment=before,during --min-ideas 3
cd sub  # commands from a subfolder find the same board
expect ok "taboo" -- board write TABOO "mechanism=Trees on candles | origin=verdict 11-14 | cell=source:feed,moment:before"
expect refused "idea repeating a taboo" -- board write IDEA "mechanism=trees on candles | cell=source:feed | kill_test=k" --by remove
expect refused "cell value off the axis" -- board write IDEA "mechanism=m | cell=source:nonsense | kill_test=k" --by remove
expect refused "idea without kill test" -- board write IDEA "mechanism=m | cell=source:book" --by remove
expect refused "fail before test" -- board write FAIL "idea=I1 | evidence=ran x"
for i in $(seq 1 20); do board write IDEA "mechanism=parallel $i | cell=source:chain | kill_test=k$i" --by remove >/dev/null & done; wait
expect ok "20 parallel writers get 20 labels" -- sh -c "test \$(cut -d'\"' -f4 ../runs/discovery/board.jsonl | grep -c '^I') -eq 20 && test \$(cut -d'\"' -f4 ../runs/discovery/board.jsonl | sort -u | wc -l) -eq 21"
expect refused "classify from one lens" -- board phase classify
expect blocked "gate: web search" -- gate "{\"tool_name\":\"WebSearch\",\"tool_input\":{},\"cwd\":\"$PROJECT/sub\"}"
expect blocked "gate: curl" -- gate "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"cd x && curl https://a\"},\"cwd\":\"$PROJECT\"}"
expect blocked "gate: worked examples" -- gate "{\"tool_name\":\"Read\",\"tool_input\":{\"file_path\":\"/s/references/cases.md\"},\"cwd\":\"$PROJECT\"}"
expect ok "gate: an idea that mentions curl" -- gate "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"board.py write IDEA \\\"mechanism=curl the oracle\\\"\"},\"cwd\":\"$PROJECT\"}"
expect ok "gate: local grep" -- gate "{\"tool_name\":\"Grep\",\"tool_input\":{\"pattern\":\"x\"},\"cwd\":\"$PROJECT\"}"
expect ok "idea from a second lens" -- board write IDEA "mechanism=book refill | cell=source:book,moment:during | kill_test=refill vs side" --by Invert
expect ok "classify" -- board phase classify
expect ok "gate: open in classify" -- gate "{\"tool_name\":\"WebSearch\",\"tool_input\":{},\"cwd\":\"$PROJECT\"}"
expect refused "idea after ideate" -- board write IDEA "mechanism=late | cell=source:feed | kill_test=k" --by invert
expect refused "verdict repeating itself" -- board write VERDICT "idea=I1 | overlap=large | with=I1"
expect refused "repeat naming nothing" -- board write VERDICT "idea=I1 | overlap=large"
expect ok "repeat of outside work" -- board write VERDICT "idea=I1 | overlap=large | known=https://example.org/paper"
expect ok "second verdict on the same idea" -- board write VERDICT "idea=I1 | overlap=complete | with=T1"
for i in $(seq 2 20); do board write VERDICT "idea=I$i | overlap=complete | with=I1" >/dev/null; done
expect ok "verdict on the new idea" -- board write VERDICT "idea=I21 | overlap=none"
expect ok "test" -- board phase test
expect refused "placeholder evidence" -- board write FAIL "idea=I21 | evidence=TBD."
expect ok "evidence with a pipe and a leading 'pending'" -- board write RESULT "idea=I21 | evidence=pending orders: grep x | wc -l printed 4 | metric=4 of 4"
expect ok "pipe kept inside evidence" -- sh -c "python3 '$SKILL/board.py' read | grep -q 'wc -l printed 4 | metric=4 of 4'"
expect ok "decide" -- board phase decide
expect ok "remove is retired" -- sh -c "python3 '$SKILL/board.py' read | grep -q 'RETIRED LENSES remove'"
expect ok "reopen ideate" -- board phase ideate
expect refused "retired lens, any case" -- board write IDEA "mechanism=again | cell=source:feed | kill_test=k" --by REMOVE
expect refused "classify again without new ideas" -- board phase classify
expect ok "events log one run id" -- sh -c "test \$(grep -o '\"run\": \"[0-9a-f]*\"' ../runs/discovery/events.jsonl | sort -u | wc -l) -eq 1"
cd "$REPO"

echo "== study outputs reproduce"
expect ok "bench" -- python3 bench.py packing examples/control.json examples/discovery.json

[ $FAILED -eq 0 ] && echo "E2E PASS" || echo "E2E FAIL"
exit $FAILED
