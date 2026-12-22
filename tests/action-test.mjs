import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const projectRoot = '..';
const projectModule = (...segments) => new URL([projectRoot, ...segments].join('/'), import.meta.url);
const cli = decodeURIComponent(projectModule('scripts', 'analyze.mjs').pathname).replace(/^\/([A-Za-z]:)/u, '$1');

const run = (args, input) => spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8' });
const PASS_TEXT = 'It runs locally. Eight lexical packs ship. The browser playground keeps analysis on the client, and the command line reads text from files or standard input.';
const FAIL_TEXT = 'It is important to note that it runs locally. In conclusion, delve into the tapestry of robust seamless leveraging.';

test('action.yml declares a composite action with the three inputs', async () => {
  const yml = (await readFile(projectModule('action.yml'), 'utf8')).replace(/\r\n/gu, '\n');
  assert.match(yml, /^name: humanizer-lint$/mu);
  assert.match(yml, /^description: .+/mu);
  for (const input of ['path', 'lang', 'min-score']) assert.match(yml, new RegExp(`^  ${input}:$`, 'mu'), `missing input ${input}`);
  assert.match(yml, /^runs:\n  using: composite$/mu);
  assert.doesNotMatch(yml, /using: (?:docker|javascript)/u);
  assert.match(yml, /uses: actions\/setup-node@[0-9a-f]{40} # v/u);
  assert.match(yml, /shell: bash/u);
  assert.match(yml, /\$GITHUB_ACTION_PATH\/scripts\/analyze\.mjs/u);
  assert.match(yml, /--format github/u);
  assert.match(yml, /--min-score "\$LINT_MIN_SCORE"/u);
});

test('action run block ignores repository config and keeps the min-score conditional', async () => {
  const yml = (await readFile(projectModule('action.yml'), 'utf8')).replace(/\r\n/gu, '\n');
  const runBlock = yml.match(/run: \|\n([\s\S]*)$/u)?.[1] ?? '';
  assert.match(runBlock, /args=\( .*--format github --no-config \)/u, 'the run block must pass --no-config after --format github');
  assert.match(runBlock, /if \[ -n "\$LINT_MIN_SCORE" \]; then args\+=\( --min-score "\$LINT_MIN_SCORE" \); fi/u, 'min-score must stay conditional');
});

test('action maps analyzer exit codes to check results', () => {
  assert.equal(run(['--stdin', '--lang', 'en'], PASS_TEXT).status, 0, 'passing prose must not fail the check');
  assert.equal(run(['--stdin', '--lang', 'en'], FAIL_TEXT).status, 1, 'findings must fail the check');
  assert.equal(run(['--stdin', '--lang', 'en', '--min-score', '100'], PASS_TEXT).status, 0, 'a score equal to the threshold passes');
  assert.equal(run(['--stdin', '--lang', 'en', '--min-score', '101'], PASS_TEXT).status, 2, 'an invalid threshold is a usage error');
  assert.equal(run(['does-not-exist.md'], '').status, 2, 'a missing path is a usage error');
});

test('github format keeps annotations injection-safe for a stdin filename', () => {
  const name = 'docs/a,b:c%25.md';
  const output = run(['--stdin', '--stdin-filename', name, '--lang', 'en', '--format', 'github'], FAIL_TEXT).stdout;
  assert.match(output, /^::(?:error|warning) file=/mu);
  assert.match(output, /line=\d+,col=\d+,endLine=\d+,endColumn=\d+,title=/u);
  assert.ok(output.includes('docs/a%2Cb%3Ac%2525.md'), output);
  for (const line of output.trim().split('\n')) assert.match(line, /^::(?:error|warning) /u, 'one workflow command per line');
});
