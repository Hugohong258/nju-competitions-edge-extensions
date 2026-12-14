const test = require('node:test');
const assert = require('node:assert/strict');
require('../data.js');
require('../agenda.js');
const D = globalThis.BAOYAN;
const A = globalThis.BAOYAN_AGENDA;
const build = (day, major = 'ee', school = 'nju') =>
  A.build(D.readSettings({ major, school }), D.parseDate(day));
const ids = result => result.shown.map(item => item.entry.c.id);

test('列表按最近节点排序，置顶优先显示近期截止并尊重提醒开关', () => {
  const entries = build('2026-12-15');
  assert.equal(entries[0].c.id, 'neccs');
  assert.equal(A.highlight(entries, {}).c.id, 'lanqiao');
  assert.equal(A.highlight(entries, { lanqiao: true }).c.id, 'neccs');
  const disabled = Object.fromEntries(entries.map(e => [e.c.id, true]));
  assert.equal(A.highlight(entries, disabled), undefined);
  assert.equal(A.filterEntries(entries, disabled, {}).shown.length, entries.length);
});

test('搜索兼容别名、全角、大小写和空格，计数随关键词更新', () => {
  const entries = build('2026-12-15');
  const search = query => A.filterEntries(entries, {}, { query });
  assert.deepEqual(ids(search('  fp ＧＡ ')), ['fpga']);
  assert.deepEqual(ids(search('电赛')), ['nuedc']);
  assert.deepEqual(ids(search('大学生电子 设计竞赛')), ['nuedc']);
  const result = A.filterEntries(entries, { lanqiao: true }, { query: '蓝桥', filter: 'enabled' });
  assert.deepEqual(result.shown, []);
  assert.equal(result.counts.disabled, 1);
  assert.equal(result.counts.due, 1);
  assert.equal(result.counts.open, 1);
  assert.equal(result.counts.all, 1);
  assert.equal(search('不存在的赛事').counts.all, 0);
});

test('点月历展示该日对应节点，保留今天开始报名的赛事并排除过去日期', () => {
  const entries = build('2026-12-15');
  const calendar = A.calendar(entries);
  assert.match(calendar.get('2026-12-17')[0].label, /大英赛 预计开始报名/);
  assert.match(calendar.get('2027-03-13')[0].label, /大英赛 预计报名截止/);
  const result = A.filterEntries(entries, {}, { day: '2027-03-13' });
  assert.deepEqual(ids(result), ['neccs']);
  assert.equal(result.shown[0].point.key, 'deadline');
  assert.equal(result.shown[0].entry.next.key, 'open');
  const today = build('2026-12-17');
  assert.equal(today.find(e => e.c.id === 'neccs').next.key, 'deadline');
  assert.equal(A.filterEntries(today, {}, { day: '2026-12-17' }).shown[0].point.days, 0);
  assert.ok(!A.calendar(build('2026-12-18')).has('2026-12-17'));
});

test('即将报名、30 天内截止可分别定位到同一赛事的不同节点，同日截止不重复', () => {
  const entries = build('2026-08-27', 'mathphy');
  const select = filter => A.filterEntries(entries, {}, { query: 'cupet', filter }).shown;
  assert.equal(select('soon')[0].point.day, '2026-09-01');
  assert.equal(select('due')[0].point.day, '2026-09-24');
  assert.equal(select('due')[0].point.key, 'both');
  assert.equal(A.calendar(entries).get('2026-09-24').filter(p => p.key === 'both').length, 1);
});

test('跨年报名和提交分别可见，截止当天仍可筛选，次日切换状态', () => {
  const entries = build('2026-12-15', 'chembio');
  const events = A.calendar(entries);
  assert.ok(events.get('2027-01-15').some(p => p.key === 'deadline'));
  assert.ok(events.get('2027-01-31').some(p => p.key === 'submit'));
  const select = (day, filter) => ids(A.filterEntries(build(day, 'chembio'), {}, { query: 'culsc', filter }));
  assert.deepEqual(select('2026-12-15', 'due'), []);
  assert.deepEqual(select('2026-12-16', 'due'), ['culsc']);
  assert.deepEqual(select('2027-01-15', 'open'), ['culsc']);
  assert.deepEqual(select('2027-01-16', 'submission'), ['culsc']);
  assert.deepEqual(select('2027-01-31', 'submission'), ['culsc']);
  assert.deepEqual(select('2027-02-01', 'submission'), []);
});

test('所有专业与学校的筛选计数、日程顺序及月历一致', () => {
  for (const { id } of D.MAJORS) {
    for (const school of ['nju', 'other']) {
      const entries = build('2026-12-15', id, school);
      const disabled = { mcm: true };
      const { counts } = A.filterEntries(entries, disabled, {});
      assert.equal(counts.open + counts.upcoming + counts.submission, counts.all);
      assert.equal(counts.enabled + counts.disabled, counts.all);
      assert.ok(entries.every(e => e.next && (!e.c.school || e.c.school === school)));
      for (const [filter, count] of Object.entries(counts)) {
        const { shown } = A.filterEntries(entries, disabled, { filter });
        assert.equal(shown.length, count);
        assert.ok(shown.every((x, i) => !i || shown[i - 1].point.date <= x.point.date));
      }
      for (const [day, markers] of A.calendar(entries)) {
        const { shown } = A.filterEntries(entries, disabled, { day });
        assert.equal(shown.length, markers.length);
        assert.ok(shown.every(item => item.point.day === day));
      }
    }
  }
});
