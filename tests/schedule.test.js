const test = require('node:test');
const assert = require('node:assert/strict');
require('../data.js');
const D = globalThis.BAOYAN;
const competition = id => D.COMPETITIONS.find(c => c.id === id);
const schedule = (id, day) => D.getSchedule(competition(id), D.parseDate(day));

test('报名结束后继续展示本届交件节点，直到截止日最后一毫秒', () => {
  for (const [id, day, deadline, projected] of [
    ['fpga', '2026-10-03', '2026-11-04', false],
    ['culsc', '2027-01-16', '2027-01-31', false],
    ['soc-apply', '2027-06-01', '2027-07-10', true],
  ]) {
    const view = schedule(id, day);
    assert.equal(view.status, 'submission');
    assert.equal(view.estimated, projected);
    assert.equal(D.dateKey(view.target), deadline);
    assert.equal(view.targetLabel, '材料提交截止');
    const last = D.parseDate(deadline, true);
    assert.equal(D.getSchedule(competition(id), last).daysTo, 0);
    const next = D.getSchedule(competition(id), new Date(+last + 1));
    assert.equal(next.year, view.year + 1);
    assert.equal(next.status, 'upcoming');
  }
});

test('校内纸质材料先于报名截止，节点按实际时间排序', () => {
  const view = schedule('nju-cxcy', '2027-11-12');
  assert.equal(D.dateKey(view.submission), '2027-11-15');
  assert.equal(view.year, 2028);
  assert.equal(view.status, 'open');
  assert.equal(view.daysTo, 3);
  assert.equal(view.targetLabel, '材料提交截止');
  const after = schedule('nju-cxcy', '2027-11-16');
  assert.equal(D.dateKey(after.target), '2027-11-18');
  assert.equal(after.targetLabel, '报名截止');
  assert.equal(after.daysTo, 2);
});

test('跨年交件、届次和双年周期分别对齐', () => {
  const competition = { cycle: 'even', history: [{
    year: 2026, regStart: '2025-10-01', regEnd: '2025-12-20', submission: '2026-01-15',
  }] };
  const view = D.getSchedule(competition, D.parseDate('2028-01-05'));
  assert.equal(view.year, 2028);
  assert.equal(D.dateKey(view.regEnd), '2027-12-20');
  assert.equal(D.dateKey(view.submission), '2028-01-15');
  assert.equal(view.status, 'submission');
  assert.equal(D.getSchedule(competition, D.parseDate('2028-01-16')).year, 2030);
  assert.equal(schedule('lanqiao', '2026-12-19').year, 2028);
  assert.equal(schedule('lanqiao', '2026-12-19').eventText, '');
});

test('同日截止只留一个节点，角标按赛事计数', () => {
  const now = D.parseDate('2026-07-03');
  const view = D.getSchedule(competition('ciscn'), now);
  assert.deepEqual(view.points.map(p => p.key), ['open', 'both']);
  assert.equal(view.targetLabel, '报名及提交截止');
  assert.ok(D.dueWithin(view, now));
  assert.ok(!D.dueWithin(schedule('culsc', '2026-12-15'), D.parseDate('2026-12-15')));
  assert.ok(D.dueWithin(schedule('culsc', '2026-12-16'), D.parseDate('2026-12-16')));
  assert.ok(D.dueWithin(schedule('culsc', '2027-01-16'), D.parseDate('2027-01-16')));
});

test('跨年估计、闰日及没有开始时间的赛事', () => {
  const c = { cycle: 'annual', estimateMD: { regStart: '12-06', regEnd: '02-29' } };
  const view = D.getSchedule(c, D.parseDate('2027-01-03'));
  assert.equal(D.dateKey(view.regStart), '2026-12-06');
  assert.equal(D.dateKey(view.regEnd), '2027-02-28');
  assert.equal(D.dateKey(D.getSchedule(c, D.parseDate('2027-03-01')).regEnd), '2028-02-29');
  assert.equal(schedule('mcm', '2027-02-01').status, 'pending');
  assert.equal(schedule('mcm', '2027-02-01').daysTo, 0);
  assert.equal(D.getSchedule({ history: [] }), null);
});

test('设置兼容旧版，其他学校过滤南大专属项目', () => {
  const nju = D.readSettings();
  assert.equal(nju.major, 'ee');
  assert.equal(nju.leadDays, 14);
  assert.equal(D.competitionsFor(nju).filter(c => c.school === 'nju').length, 2);
  const other = D.readSettings({ school: 'other', disabled: null, major: 'cs' });
  assert.deepEqual(other.disabled, {});
  assert.ok(!D.competitionsFor(other).some(c => c.school === 'nju'));
  assert.ok(D.competitionsFor(other).some(c => c.id === 'icpc'));
});

test('所有赛事在每个日期边界都有有效的下一个节点', () => {
  assert.equal(new Set(D.COMPETITIONS.map(c => c.id)).size, D.COMPETITIONS.length);
  for (const comp of D.COMPETITIONS) {
    assert.ok(/^https?:$/.test(new URL(comp.website).protocol));
    for (const h of comp.history) {
      for (const date of [h.regStart, h.regEnd, h.submission].filter(Boolean)) {
        assert.equal(D.dateKey(D.parseDate(date)), date);
        for (const offset of [-1, 0, 86400000]) {
          const now = new Date(+D.parseDate(date) + offset);
          const view = D.getSchedule(comp, now);
          assert.ok(view.target >= now, comp.id);
          assert.ok(!view.regStart || view.regStart <= view.regEnd, comp.id);
          assert.ok(Number.isInteger(view.daysTo) && view.daysTo >= 0, comp.id);
        }
      }
    }
  }
});
