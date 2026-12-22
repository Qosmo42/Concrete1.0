'use strict';

const assert = require('node:assert/strict');
const { copyFileSync, mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const test = require('node:test');

if (process.argv.length !== 3) {
  console.error('用法：node tools/check-upstreams.cjs <三个上游仓库的共同父目录>');
  process.exit(2);
}

const root = resolve(process.argv[2]);
const review = createRequire(join(root, 'mmw-review-system/package.json'));
// 用审核仓库锁定的 tsx 加载其 TypeScript 源码，避免本地另存一套规则。
review('tsx/cjs');
const { strategySchema } = review('./src/content/strategy-schema.ts');
const { validateHtml } = review('./src/word-to-json/validate.ts');
const { convertWord } = review('./src/word-to-json/convert.ts');
const { deliver } = review('./src/word-to-json/cli.ts');
const { makeDocx } = review('./tests/helpers/docx.ts');
const { loadContentPackage, ContentPackageError } = require(
  join(root, 'xivstrat-site/src/modules/guide/content.ts')
);
const { normalizeStructure } = require(join(root, 'xivstrat-platform/packages/content-schema/src/core.ts'));

test('两种 JSON 样本各自可读，直接交叉导入均被拒绝', () => {
  const v1 = review('./docs/examples/strategy.v1.json');
  const draft = require(join(root, 'xivstrat-platform/examples/strategy.json'));
  strategySchema.parse(v1);
  normalizeStructure(draft);
  assert.equal(strategySchema.safeParse(draft).success, false);
  assert.throws(() => normalizeStructure(v1), /schema_version/);
});

test('M11S 原包能被站点加载，审核端只拒绝空引言', () => {
  const dir = join(root, 'xivstrat-site/content/m11s');
  const { classes } = loadContentPackage(dir, { dutyId: 'm11s' });
  const data = JSON.parse(readFileSync(join(dir, 'strategy.json'), 'utf8'));
  assert.equal(data.nodes.m11s.introduction, '');
  const result = strategySchema.safeParse(data);
  assert.equal(result.success, false);
  assert.deepEqual(result.error.issues.map(issue => issue.path), [['nodes', 'm11s', 'introduction']]);
  delete data.nodes.m11s.introduction;
  validateHtml(strategySchema.parse(data), classes);
});

async function convertSample(t, color) {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'mmw-compat-'));
  t.after(() => temp.remove());
  const format = color ? '<w:rPr><w:color w:val="2468AC"/></w:rPr>' : '';
  const document = makeDocx(
    '<w:p><w:r><w:t>兼容性样稿</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>P1</w:t></w:r></w:p>' +
    '<w:p><w:r>' + format + '<w:t>示例说明</w:t></w:r></w:p>'
  );
  const result = await convertWord({
    document,
    submission: { duty: 'sample', name: '示例副本' },
    profile: { title: 'first-text' },
  });
  assert.equal(result.status, 'candidate', JSON.stringify(result.issues));
  const candidate = join(temp.path, 'candidate');
  await deliver(candidate, result);

  // 合成样稿不含图片。只把正式包的三项交给站点，保留候选包与原始清单供对照。
  assert.equal(result.resources.length, 0);
  const dir = join(temp.path, 'sample');
  mkdirSync(join(dir, 'assets'), { recursive: true });
  for (const name of ['strategy.json', 'guide.css']) {
    copyFileSync(join(candidate, name), join(dir, name));
  }
  return dir;
}

test('普通文本 Word 候选包可由站点内容加载器读取', async t => {
  const dir = await convertSample(t, false);
  const pkg = loadContentPackage(dir, { dutyId: 'sample' });
  assert.deepEqual(pkg.phases, ['sample-p1']);
  assert.equal(pkg.strategy.nodes['sample-p1-content01'].content, '<p>示例说明</p>');
});

test('仅增加文字颜色，同一份 Word 样稿生成的 CSS 会被站点拒绝', async t => {
  const dir = await convertSample(t, true);
  assert.throws(() => loadContentPackage(dir, { dutyId: 'sample' }), error => {
    assert.ok(error instanceof ContentPackageError);
    assert.deepEqual(error.issues.map(issue => issue.path), ['guide.css']);
    assert.match(error.issues[0].message, /颜色字面值.*#2468AC/);
    return true;
  });
});

test('只移除合成样稿 CSS 中重复的颜色值，保留 JSON 令牌和类引用后可加载', async t => {
  const dir = await convertSample(t, true);
  const data = JSON.parse(readFileSync(join(dir, 'strategy.json'), 'utf8'));
  const ids = Object.keys(data.tokens.colors);
  assert.equal(ids.length, 1);
  const name = '--guide-color-' + ids[0];
  const path = join(dir, 'guide.css');
  const css = readFileSync(path, 'utf8');
  assert.ok(css.includes('var(' + name + ')'));
  assert.ok(css.includes(name + ':#2468AC'));
  writeFileSync(path, css.replace(name + ':#2468AC', ''));
  const pkg = loadContentPackage(dir, { dutyId: 'sample' });
  assert.deepEqual(pkg.strategy, data);
  validateHtml(strategySchema.parse(data), pkg.classes);
});
