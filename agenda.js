/* 时间线、筛选和月历共用的视图数据。此处只读日程，不改提醒设置。 */
(() => {
  const D = globalThis.BAOYAN;
  const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

  function build(settings, now) {
    const today = D.dateKey(now);
    const comps = D.competitionsFor(settings);
    return D.topUpcoming(comps, now, comps.length).map(({ c, v }) => {
      const points = v.points.filter(p => D.dateKey(p.date) >= today).map(p => ({
        ...p, day: D.dateKey(p.date), days: D.daysUntil(p.date, now),
      }));
      const next = points.find(p => +p.date === +v.target);
      const deadline = points.find(p => p.key !== 'open' && p.days <= 30);
      const keywords = [c.short, c.name, c.id, ...(D.ALIASES[c.id] || [])].map(normalize);
      return { c, v, points, next, deadline, keywords };
    });
  }

  function highlight(entries, disabled) {
    const active = entries.filter(e => !disabled[e.c.id]);
    // 有可办理的近期截止时优先展示，尚未开放报名的赛事先显示开始日。
    return active.find(e => e.next.key !== 'open' && e.deadline) || active[0];
  }

  function filterEntries(entries, disabled, { query = '', filter = 'all', day = '' }) {
    const text = normalize(query);
    const counts = { all: 0, open: 0, upcoming: 0, submission: 0, due: 0, soon: 0, enabled: 0, disabled: 0 };
    const shown = [];
    for (const entry of entries) {
      const { c, v, points, next, deadline, keywords } = entry;
      if (text && !keywords.some(k => k.includes(text))) continue;
      const on = !disabled[c.id];
      const flags = {
        all: true, open: v.status === 'open',
        upcoming: v.status === 'upcoming' || v.status === 'pending',
        submission: v.status === 'submission', due: !!deadline,
        soon: next.key === 'open' && next.days <= 60, enabled: on, disabled: !on,
      };
      for (const key in flags) if (flags[key]) counts[key]++;
      if (!flags[filter]) continue;
      // 查截止日或点月历时，要显示选中的节点，即使它前面还有报名开始日。
      const point = day ? points.find(p => p.day === day) : filter === 'due' ? deadline : next;
      if (point) shown.push({ entry, point });
    }
    shown.sort((a, b) => a.point.date - b.point.date);
    return { shown, counts };
  }

  function calendar(entries) {
    const days = new Map();
    for (const { c, v, points } of entries) {
      for (const p of points) {
        if (!days.has(p.day)) days.set(p.day, []);
        const label = p.key === 'open' ? '开始报名' : p.label;
        days.get(p.day).push({ key: p.key, label: c.short + ' ' + (v.estimated ? '预计' : '') + label });
      }
    }
    return days;
  }

  globalThis.BAOYAN_AGENDA = { build, highlight, filterEntries, calendar };
})();
