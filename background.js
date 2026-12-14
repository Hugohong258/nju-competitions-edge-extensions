/* 南大保研赛事提醒 - 后台服务：定时检查 + 系统通知 + 角标 */
importScripts('data.js');

const ALARM_NAME = 'baoyan-daily-check';
const DEFAULT_SETTINGS = { school: 'nju', major: 'ee', leadDays: 14, widget: true, disabled: {} };

async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return Object.assign({}, DEFAULT_SETTINGS, settings || {});
}

function enabledCompetitions(settings) {
  return BAOYAN.COMPETITIONS.filter(c =>
    c.majors.includes(settings.major) && !settings.disabled[c.id]
  );
}

/* 生成某赛事当前需要检查的提醒点 */
function milestones(view, leadDays) {
  const list = [];
  const { comp, regStart, regEnd, submission, year } = view;
  if (regStart) list.push({ key: 'open', date: regStart, leads: [leadDays], label: '报名即将开始' });
  if (regEnd)   list.push({ key: 'deadline', date: regEnd, leads: [leadDays, 3, 1], label: '报名即将截止' });
  if (submission) list.push({ key: 'submit', date: submission, leads: [leadDays, 3, 1], label: '材料/作品提交即将截止' });
  return list.map(m => Object.assign(m, { comp, year }));
}

async function check() {
  const settings = await getSettings();
  const now = new Date();
  const comps = enabledCompetitions(settings);
  const { fired = {} } = await chrome.storage.local.get('fired');
  let urgent = 0;

  for (const comp of comps) {
    const view = BAOYAN.getSchedule(comp, now);
    if (!view) continue;

    // 角标：报名进行中，或 30 天内有报名截止
    if (view.status === 'open' ||
        (view.regEnd && view.regEnd >= now && BAOYAN.daysUntil(view.regEnd, now) <= 30)) {
      urgent++;
    }

    for (const m of milestones(view, settings.leadDays)) {
      for (const lead of m.leads) {
        const days = BAOYAN.daysUntil(m.date, now);
        const due = m.date >= now && days <= lead;
        if (!due) continue;
        const id = `${comp.id}|${m.key}|${m.date.getFullYear()}|${lead}`;
        if (fired[id]) continue;
        fired[id] = Date.now();
        const when = days === 0 ? '今天' : `还剩 ${days} 天`;
        const est = view.estimated ? '（按往年时间预计）' : '';
        chrome.notifications.create('baoyan:' + id, {
          type: 'basic',
          iconUrl: 'icons/icon128.png',
          title: `${comp.short} · ${m.label}${est}`,
          message: `${BAOYAN.fmtDate(m.date)} 截止/开始，${when}。点击打开官网核实。`,
          priority: 2,
          requireInteraction: lead <= 3,
        });
      }
    }
  }

  // 清理一年以上的已提醒记录
  const cutoff = Date.now() - 365 * 86400000;
  for (const k of Object.keys(fired)) if (fired[k] < cutoff) delete fired[k];
  await chrome.storage.local.set({ fired });

  chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
  chrome.action.setBadgeText({ text: urgent > 0 ? String(urgent) : '' });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 720 }); // 每12小时
  check();
});
chrome.runtime.onStartup.addListener(check);
chrome.alarms.onAlarm.addListener(a => { if (a.name === ALARM_NAME) check(); });

chrome.notifications.onClicked.addListener(async (nid) => {
  if (!nid.startsWith('baoyan:')) return;
  const compId = nid.split(':')[1].split('|')[0];
  const comp = BAOYAN.COMPETITIONS.find(c => c.id === compId);
  if (comp) chrome.tabs.create({ url: comp.website });
  chrome.notifications.clear(nid);
});

// popup 修改设置后可主动触发一次检查；悬浮窗请求打开官网
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'recheck') { check().then(() => sendResponse({ ok: true })); return true; }
  if (msg && msg.type === 'open' && msg.url) { chrome.tabs.create({ url: msg.url }); }
});