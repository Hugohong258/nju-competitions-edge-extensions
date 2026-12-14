/* 定时检查、系统通知、角标和网页悬浮窗共享的两条摘要。 */
importScripts('data.js');

const D = globalThis.BAOYAN;
const ALARM_NAME = 'baoyan-daily-check';

// 浏览器更新、重启或休眠后校准闹钟。按本地时间在零点和中午更新倒计时。
async function ensureAlarm() {
  const alarm = await chrome.alarms.get(ALARM_NAME);
  const next = new Date();
  next.setHours(next.getHours() < 12 ? 12 : 24, 0, 0, 0);
  if (!alarm || alarm.periodInMinutes !== 720 || Math.abs(alarm.scheduledTime - next) > 60000) {
    await chrome.alarms.create(ALARM_NAME, { when: +next, periodInMinutes: 720 });
  }
}

function dueReminder(view, point, leadDays, now, fired) {
  const { date, key, label } = point;
  const day = D.dateKey(date);
  // 开始日期按日计算，早上第一次开启浏览器仍可收到当天的提醒。
  if (date < now && day !== D.dateKey(now)) return null;
  const days = D.daysUntil(date, now);
  const leads = key === 'open' ? [leadDays] : [1, 3, leadDays];
  // 错过多档时只发最近的一档，后续检查也不补发过早的档位。
  const lead = leads.find(n => days <= n);
  if (lead == null) return null;

  const { id, short } = view.comp;
  const event = `${id}|${key}|${day}`;
  const record = `${event}|${lead === leadDays ? 'early' : lead}`;
  if (fired[record]) return null;
  // v1.5.x 记录只含年份，同日的报名、作品截止曾分开记录。
  const oldKeys = key === 'both' ? ['deadline', 'submit'] : [key];
  const oldLeads = lead === leadDays ? [7, 14, 30] : [lead];
  if (oldKeys.some(k => oldLeads.some(n => fired[`${id}|${k}|${date.getFullYear()}|${n}`]))) return null;

  const when = days === 0 ? '今天' : `${days} 天后`;
  return {
    record,
    notificationId: 'baoyan:' + event,
    options: {
      type: 'basic', iconUrl: 'icons/icon128.png',
      title: `${short} · ${view.estimated ? '预计' : ''}${when}${label}`,
      message: `${D.fmtDate(date)}${label}，点击打开官网核实。`,
      priority: 2, requireInteraction: days <= 3,
    },
  };
}

function widgetSummary(views) {
  return views.slice(0, 2).map(({ c, v }) => ({
    id: c.id, name: c.short, days: v.daysTo, estimated: v.estimated,
    date: D.fmtDate(v.target), day: D.dateKey(v.target), label: v.targetLabel,
  }));
}

async function check() {
  const { settings: raw, fired = {}, widgetState } = await chrome.storage.local.get(['settings', 'fired', 'widgetState']);
  const settings = D.readSettings(raw);
  const now = new Date();
  const enabled = D.competitionsFor(settings).filter(c => !settings.disabled[c.id]);
  const views = D.topUpcoming(enabled, now, enabled.length);
  const urgent = views.filter(({ v }) => D.dueWithin(v, now)).length;
  const summary = settings.widget ? widgetSummary(views) : null;
  if (JSON.stringify(summary) !== JSON.stringify(widgetState)) {
    await chrome.storage.local.set({ widgetState: summary });
  }
  await Promise.all([
    chrome.action.setBadgeBackgroundColor({ color: '#b42318' }),
    chrome.action.setBadgeText({ text: urgent ? String(urgent) : '' }),
  ]);

  let changed = false;
  const cutoff = +now - 365 * 86400000;
  for (const key of Object.keys(fired)) {
    if (fired[key] < cutoff) {
      delete fired[key];
      changed = true;
    }
  }

  const due = views.flatMap(({ v }) => v.points.map(point =>
    dueReminder(v, point, settings.leadDays, now, fired)
  )).filter(Boolean);
  if (due.length && await chrome.notifications.getPermissionLevel() === 'granted') {
    for (const { notificationId, record, options } of due) {
      try {
        await chrome.notifications.create(notificationId, options);
        fired[record] = +now;
        changed = true;
      } catch (error) {
        // 发送失败时保留下一轮重试机会，继续处理其他赛事。
        console.warn('赛事通知发送失败', notificationId, error);
      }
    }
  }
  if (changed) await chrome.storage.local.set({ fired });
}

// 同时到达的请求合并为下一轮检查，避免并发读写 fired 或重复扫描旧设置。
let checking = null;
let requested = false;
async function runChecks() {
  while (requested) {
    requested = false;
    try {
      await check();
    } catch (error) {
      console.error('赛事提醒检查失败', error);
    }
  }
  checking = null;
}

function recheck() {
  requested = true;
  checking ??= runChecks();
  return checking;
}

function updateAlarm() {
  ensureAlarm().catch(error => console.error('设置赛事闹钟失败', error));
}
updateAlarm();
chrome.runtime.onInstalled.addListener(recheck);
chrome.runtime.onStartup.addListener(recheck);
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name !== ALARM_NAME) return;
  updateAlarm();
  return recheck();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) return recheck();
});

function openCompetition(id) {
  const comp = D.COMPETITIONS.find(c => c.id === id);
  if (comp) return chrome.tabs.create({ url: comp.website });
}

chrome.notifications.onClicked.addListener(async nid => {
  if (!nid.startsWith('baoyan:')) return;
  await openCompetition(nid.slice('baoyan:'.length).split('|')[0]);
  await chrome.notifications.clear(nid);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'open') {
    // 网页脚本只传赛事 ID，网址始终来自内置数据。
    openCompetition(msg.id);
  } else if (msg?.type === 'hideWidget') {
    D.updateSettings(settings => { settings.widget = false; })
      .then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
});
