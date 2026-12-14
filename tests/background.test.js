// 在隔离上下文执行真实 service worker，模拟浏览器时钟和 chrome.* 边界。
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
const path = require('node:path');

function event() {
  let handler;
  return {
    addListener(fn) { handler = fn; },
    fire(...args) { return handler(...args); },
  };
}

function worker(day, ids = ['lanqiao']) {
  const now = new Date(day + 'T10:00:00');
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [+now])); }
    static now() { return +now; }
  }
  const state = { settings: { disabled: {} } };
  const sent = [], tabs = [], cleared = [], warnings = [], errors = [], writes = [];
  const chrome = {
    runtime: { onInstalled: event(), onStartup: event(), onMessage: event() },
    storage: {
      local: {
        async get(keys) {
          return structuredClone(Object.fromEntries([keys].flat().map(k => [k, state[k]])));
        },
        async set(values) {
          writes.push(Object.keys(values));
          Object.assign(state, structuredClone(values));
        },
      },
      onChanged: event(),
    },
    alarms: {
      async get() { return this.alarm; },
      async create(name, options) { this.alarm = { name, scheduledTime: options.when, ...options }; },
      onAlarm: event(),
    },
    action: {
      async setBadgeBackgroundColor() {},
      async setBadgeText({ text }) { this.badge = text; },
    },
    notifications: {
      async getPermissionLevel() { return this.permission || 'granted'; },
      async create(id, options) {
        if (this.fail) throw Error('暂时无法发送通知');
        sent.push({ id, ...options });
        return id;
      },
      async clear(id) { cleared.push(id); },
      onClicked: event(),
    },
    tabs: { async create({ url }) { tabs.push(url); } },
  };
  const queues = new Map();
  function request(name, fn) {
    const result = (queues.get(name) || Promise.resolve()).then(fn);
    queues.set(name, result.catch(() => {}));
    return result;
  }
  const context = vm.createContext({
    chrome, Date: Clock, importScripts: run,
    navigator: { locks: { request } },
    console: { warn: (...args) => warnings.push(args), error: (...args) => errors.push(args) },
  });
  function run(file) {
    const source = readFileSync(path.resolve(__dirname, '..', file), 'utf8');
    vm.runInContext(source, context, { filename: file });
  }
  run('background.js');
  for (const c of context.BAOYAN.COMPETITIONS) if (!ids.includes(c.id)) state.settings.disabled[c.id] = true;
  return {
    chrome, state, sent, tabs, cleared, warnings, writes, now, update: context.BAOYAN.updateSettings,
    async check() {
      await chrome.runtime.onStartup.fire();
      assert.deepEqual(errors, []);
    },
  };
}

test('最后一天首次启动仅提醒一次，再次检查不补发其余两档', async () => {
  const w = worker('2026-12-17');
  await Promise.all([
    w.check(), w.chrome.runtime.onInstalled.fire(), w.chrome.storage.onChanged.fire({ settings: {} }, 'local'),
  ]);
  assert.equal(w.sent.length, 1);
  assert.match(w.sent[0].title, /1 天后报名截止/);
  assert.equal(w.chrome.action.badge, '1');
  assert.equal(w.chrome.alarms.alarm.periodInMinutes, 720);
  assert.equal(new Date(w.chrome.alarms.alarm.scheduledTime).getHours(), 12);
  const writes = w.writes.length;
  await w.check();
  assert.equal(w.writes.length, writes);
  await w.chrome.notifications.onClicked.fire(w.sent[0].id);
  assert.deepEqual(w.tabs, ['https://dasai.lanqiao.cn']);
  assert.deepEqual(w.cleared, [w.sent[0].id]);
});

test('提前提醒天数改变不重复通知，3 天与 1 天各发一次', async () => {
  const w = worker('2026-12-04');
  await w.check();
  w.state.settings.leadDays = 30;
  await w.check();
  assert.equal(w.sent.length, 1);
  w.now.setDate(15);
  await w.chrome.alarms.onAlarm.fire({ name: 'unrelated' });
  assert.equal(w.sent.length, 1);
  await w.chrome.alarms.onAlarm.fire({ name: 'baoyan-daily-check' });
  w.now.setDate(17);
  await w.check();
  assert.equal(w.sent.length, 3);
  assert.equal(w.sent[0].id, w.sent[2].id);
  assert.deepEqual(w.sent.map(x => x.requireInteraction), [false, true, true]);
});

test('当天上午检查仍可提醒报名开始，已过日期不会补发', async () => {
  const w = worker('2026-12-17', ['neccs']);
  await w.check();
  assert.equal(w.sent.length, 1);
  assert.match(w.sent[0].title, /今天报名开始/);
  assert.equal(w.chrome.action.badge, '');
  const after = worker('2026-12-18', ['neccs']);
  await after.check();
  assert.equal(after.sent.length, 0);
});

test('同日报名和交件合并，旧版记录可以防重，过期记录会清理', async () => {
  const w = worker('2026-07-04', ['ciscn']);
  await w.check();
  assert.equal(w.sent.length, 1);
  assert.match(w.sent[0].title, /报名及提交截止/);
  const upgraded = worker('2026-07-04', ['ciscn']);
  upgraded.state.fired = { 'ciscn|submit|2026|1': +w.now, expired: 1 };
  await upgraded.check();
  assert.equal(upgraded.sent.length, 0);
  assert.ok(!('expired' in upgraded.state.fired));
});

test('拒绝权限、发送失败时不记为已发送，下次检查可重试', async () => {
  const w = worker('2026-12-17');
  w.chrome.notifications.permission = 'denied';
  await w.check();
  assert.equal(w.sent.length, 0);
  assert.equal(w.state.fired, undefined);
  w.chrome.notifications.permission = 'granted';
  w.chrome.notifications.fail = true;
  await w.check();
  assert.equal(w.warnings.length, 1);
  assert.equal(w.state.fired, undefined);
  w.chrome.notifications.fail = false;
  await w.check();
  assert.equal(w.sent.length, 1);
});

test('截止日调整后仍能按新日期提醒', async () => {
  const w = worker('2026-12-15');
  w.state.fired = { 'lanqiao|deadline|2026-12-17|3': +w.now };
  await w.check();
  assert.equal(w.sent.length, 1);
  assert.match(w.sent[0].id, /2026-12-18/);
});

test('待提交状态独立触发提醒，网页摘要限两条且不带学校与政策正文', async () => {
  const w = worker('2026-11-03', ['fpga', 'neccs', 'mcm']);
  w.state.settings.schools = [{ id: 'test', text: '政策正文' }];
  await w.check();
  assert.equal(w.sent.length, 1);
  assert.match(w.sent[0].title, /材料提交截止/);
  assert.equal(w.state.widgetState.length, 2);
  assert.equal(w.state.widgetState[0].id, 'fpga');
  assert.equal(w.state.widgetState[0].day, '2026-11-04');
  assert.equal(w.state.widgetState[0].days, 1);
  assert.doesNotMatch(JSON.stringify(w.state.widgetState), /政策正文/);
  w.chrome.runtime.onMessage.fire({ type: 'open', url: 'https://example.com' });
  w.chrome.runtime.onMessage.fire({ type: 'open', id: 'fpga' });
  assert.deepEqual(w.tabs, ['http://www.fpgachina.cn']);
  const result = await new Promise(resolve => w.chrome.runtime.onMessage.fire({ type: 'hideWidget' }, {}, resolve));
  assert.ok(result.ok);
  await w.check();
  assert.equal(w.state.widgetState, null);
  assert.equal(w.state.settings.schools[0].text, '政策正文');
});

test('关闭赛事后角标、悬浮窗和通知同步排除该项', async () => {
  const w = worker('2026-12-17', []);
  await w.check();
  assert.equal(w.sent.length, 0);
  assert.deepEqual(w.state.widgetState, []);
  assert.equal(w.chrome.action.badge, '');
});

test('同时修改两项赛事并关闭网页悬浮窗，保留所有修改和政策', async () => {
  const w = worker('2026-12-17', ['lanqiao', 'neccs']);
  w.state.settings.schools = [{ id: 'test', text: '学校政策' }];
  await Promise.all([
    w.update(s => { s.disabled.lanqiao = true; }),
    new Promise(resolve => w.chrome.runtime.onMessage.fire({ type: 'hideWidget' }, {}, resolve)),
    w.update(s => { s.disabled.neccs = true; }),
  ]);
  assert.equal(w.state.settings.widget, false);
  assert.equal(w.state.settings.disabled.neccs, true);
  assert.equal(w.state.settings.disabled.lanqiao, true);
  assert.equal(w.state.settings.schools[0].text, '学校政策');
});

test('一次存储失败不会阻塞后续修改', async () => {
  const w = worker('2026-12-17');
  const storage = w.chrome.storage.local;
  const set = storage.set;
  storage.set = async () => { throw Error('quota'); };
  await assert.rejects(w.update(s => { s.disabled.lanqiao = true; }), /quota/);
  storage.set = set;
  await w.update(s => { s.leadDays = 7; });
  assert.equal(w.state.settings.leadDays, 7);
  assert.equal(w.state.settings.disabled.lanqiao, undefined);
});
