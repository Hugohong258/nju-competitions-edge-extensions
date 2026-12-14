// 日程推算逻辑自测：node test.js
require('./data.js');
const D = globalThis.BAOYAN;
const now = new Date(2026, 10, 29, 23, 0); // 2026-11-29

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra ?? ''); }
}

const get = id => D.COMPETITIONS.find(c => c.id === id);
const v = id => D.getSchedule(get(id), now);

// 蓝桥杯第十八届：官方窗口 2026-10-08 ~ 2026-12-18，当前应为 open
let s = v('lanqiao');
check('蓝桥杯 open', s.status === 'open' && !s.estimated, JSON.stringify({status:s.status, est:s.estimated}));
check('蓝桥杯截止日', s.regEnd.getFullYear() === 2026 && s.regEnd.getMonth() === 11 && s.regEnd.getDate() === 18);
check('蓝桥杯剩余约19天', s.daysTo === 19, s.daysTo);

// 电赛：奇数年，下一届 2027，预计 5/31 截止
s = v('nuedc');
check('电赛 2027', s.regEnd.getFullYear() === 2027 && s.estimated, s.regEnd);
check('电赛 pending（开始日期未知）', s.status === 'pending', s.status);

// 嵌赛应用：2025-04-25 已过 → 预计 2027-04-25（2026届已过）
s = v('soc-apply');
check('嵌赛应用滚到2027', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 3, s.regEnd);
check('嵌赛报名开始 2027-03-07', s.regStart.getMonth() === 2 && s.regStart.getDate() === 7, s.regStart);
check('嵌赛提交 2027-07-10', s.submission.getFullYear() === 2027 && s.submission.getMonth() === 6, s.submission);

// FPGA：2026届报名已截止 → 预计 2027-09-22
s = v('fpga');
check('FPGA 2027-09-22', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 8 && s.regEnd.getDate() === 22, s.regEnd);

// 集创赛：2026-03-31 已过 → 2027-03-31
s = v('ciciec');
check('集创赛 2027-03-31', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 2, s.regEnd);

// 数模：2026-09-07 已过 → 2027 年 9 月
s = v('cumcm');
check('数模 2027-09', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 8, s.regEnd);

// 南大创新训练：2025-11-18 已过 → 预计 2026-11-18 也已过 → 2027-11-18
s = v('nju-cxcy');
check('创新训练 2027-11-18', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 10 && s.regEnd.getDate() === 18, s.regEnd);
check('创新训练纸质材料 2027-11-15', s.submission.getDate() === 15 && s.submission.getMonth() === 10, s.submission);

// 南大创业训练：2025-03-23 已过 → 2027-03-23
s = v('nju-cycy');
check('创业训练 2027-03-23', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 2, s.regEnd);

// 美赛：无 history，estimateMD 02-01 → 2027-02-01
s = v('mcm');
check('美赛 2027-02-01', s && s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 1, s && s.regEnd);

// 挑战杯：estimateMD 03-01~04-15 → 2027 春
s = v('challenge');
check('挑战杯 2027 春', s.regStart.getFullYear() === 2027 && s.regStart.getMonth() === 2 && s.regEnd.getMonth() === 3, s.regEnd);

// 全部赛事均能产出日程
for (const c of D.COMPETITIONS) {
  const x = D.getSchedule(c, now);
  check('可推算: ' + c.id, !!x && !!x.regEnd);
}

// 专业过滤
const ee = D.COMPETITIONS.filter(c => c.majors.includes('ee')).map(c => c.id);
check('电子方向含电赛/嵌赛/FPGA', ['nuedc','soc-apply','fpga'].every(id => ee.includes(id)));
const cs = D.COMPETITIONS.filter(c => c.majors.includes('cs')).map(c => c.id);
check('计算机方向不含电赛国赛', !cs.includes('nuedc') && cs.includes('lanqiao'));

// ---- 全专业扩展 ----
// 大英赛：2026届已截止 → 下一届报名 2026-12-17 开始（upcoming）
s = v('neccs');
check('大英赛 2026-12-17 开始', s.status === 'upcoming' && s.regStart.getFullYear() === 2026 && s.regStart.getMonth() === 11 && s.regStart.getDate() === 17, JSON.stringify({st:s.status, rs:s.regStart}));
check('大英赛截止 2027-03-13', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 2 && s.regEnd.getDate() === 13, s.regEnd);

// 三创赛：第十七届窗口 2026-10-20 ~ 2026-12-31 应为 open
s = v('sanchuang');
check('三创赛 open', s.status === 'open' && s.regEnd.getFullYear() === 2026 && s.regEnd.getMonth() === 11, JSON.stringify({st:s.status, re:s.regEnd}));

// 生命科学竞赛：官方跨年窗口 2026-08-01 ~ 2027-01-15，open 且非推算
s = v('culsc');
check('生科竞赛 open 官方', s.status === 'open' && !s.estimated && s.regEnd.getFullYear() === 2027, JSON.stringify({st:s.status, est:s.estimated}));

// 理律杯：2026届已截止 → 预计 2027-05-18 开始
s = v('lilv');
check('理律杯 2027-05-18', s.regStart.getFullYear() === 2027 && s.regStart.getMonth() === 4 && s.regStart.getDate() === 18, s.regStart);

// 化学实验大赛：奇数年周期，官方 2027 届窗口未截止直接采用
s = v('chemlab');
check('化学实验 2027 官方', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 5, s.regEnd);

// 市调大赛：第十七届(2026-10-31)已截止 → 预计 2027-10-31
s = v('cssc');
check('市调 2027-10-31', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 9, s.regEnd);

// 大广赛：2026-06-12 已截止 → 预计 2027-05-10 ~ 2027-06-12
s = v('dgs');
check('大广赛 2027-06-12', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 5 && s.regEnd.getDate() === 12, s.regEnd);

// 数学竞赛：2026-10-19 已截止 → 预计 2027 年 9–10 月
s = v('cmc');
check('数学竞赛 2027-10-19', s.regEnd.getFullYear() === 2027 && s.regEnd.getMonth() === 9, s.regEnd);

// 每个专业方向都有专属赛事 + 通用赛事
for (const m of D.MAJORS) {
  const list = D.COMPETITIONS.filter(c => c.majors.includes(m.id));
  check('专业覆盖: ' + m.id + ' ≥6项', list.length >= 6, list.length);
}
check('专业方向共8个', D.MAJORS.length === 8);

// ---- 悬浮窗：最临近两项 ----
const enabled = D.COMPETITIONS.filter(c => c.majors.includes('ee'));
const top2 = D.topUpcoming(enabled, now, 2);
check('top2 返回两项', top2.length === 2);
check('top2 第一项为最近的大英赛(12-17开始)', top2[0].c.id === 'neccs', top2[0].c.id);
check('top2 第二项为蓝桥杯(12-18截止)', top2[1].c.id === 'lanqiao', top2[1].c.id);
check('top2 按时间升序', top2[0].v.target <= top2[1].v.target);
const top2econ = D.topUpcoming(D.COMPETITIONS.filter(c => c.majors.includes('econ')), now, 2);
check('经管方向 top2 含三创赛', top2econ.some(x => x.c.id === 'sanchuang'), top2econ.map(x=>x.c.id).join(','));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);