const test = require('node:test');
const assert = require('node:assert/strict');
require('../data.js');
require('../policy.js');
const { extractPolicy, guessSchoolName } = globalThis.BAOYAN_POLICY;

test('政策识别兼容全角字母、空格和短别名', () => {
  const result = extractPolicy('ｉｃｐｃ。全国大学生电子 设计竞赛；蓝桥杯\nFPGA 创新设计');
  assert.deepEqual(result.matches, ['nuedc', 'fpga', 'lanqiao', 'icpc']);
  assert.ok(result.summary.length > 0);
});

test('保留否定条款以供核对，不把被排除的赛事列入匹配', () => {
  const result = extractPolicy('蓝桥杯不予认定；电赛不计加分。挑战杯可加分；不纳入数学竞赛');
  assert.deepEqual(result.matches, ['challenge']);
  assert.match(result.summary.join(' '), /不予认定/);
});

test('国赛与美赛独立匹配', () => {
  assert.deepEqual(extractPolicy('美国大学生数学建模竞赛 MCM/ICM').matches, ['mcm']);
  assert.deepEqual(extractPolicy('CUMCM').matches, ['cumcm']);
  assert.deepEqual(extractPolicy('全国大学生数学建模竞赛、美国大学生数学建模竞赛').matches, ['cumcm', 'mcm']);
});

test('学校名称优先采用标题，提取不到则使用文件名', () => {
  assert.equal(guessSchoolName('东 南 大 学计算机学院推免办法', 'a.pdf'), '东南大学');
  assert.equal(guessSchoolName('研究生推免办法', '测试学校.PDF'), '测试学校');
});
