/* 南大保研赛事提醒 v1.5 - 网页悬浮窗（content script，Shadow DOM 隔离样式）
 * 显示最临近的两项赛事：名称 + 节点日期 + 倒计时；点击条目打开赛事官网。
 * 动画：入场滑升、条目交错、紧急脉冲、数字跳动、折叠高度过渡。 */
(() => {
  const D = globalThis.BAOYAN;
  if (!D || window.top !== window) return; // 不在 iframe 中重复注入
  const HOST_ID = 'baoyan-reminder-widget-host';
  if (document.getElementById(HOST_ID)) return;

  let host = null, shadow = null, wrapEl = null, listEl = null, collapsed = false, lastKey = '';

  const CSS = `
    :host { all: initial; }
    .wrap {
      position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
      width: 248px; font: 12px/1.5 "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
      background: #fff; color: #12302b; border-radius: 14px; border: 1px solid #dbe9e5;
      box-shadow: 0 12px 30px -12px rgba(15,118,110,.45), 0 2px 6px rgba(18,48,43,.08);
      overflow: hidden; animation: wIn .46s cubic-bezier(.2,.8,.2,1) both;
      transition: box-shadow .22s, border-color .22s;
    }
    .wrap:hover { box-shadow: 0 18px 38px -14px rgba(15,118,110,.6), 0 3px 8px rgba(18,48,43,.1); }
    @keyframes wIn { from { opacity: 0; transform: translateY(20px) scale(.95); } to { opacity: 1; transform: none; } }

    .hd {
      display: flex; align-items: center; gap: 6px; padding: 8px 10px; color: #fff;
      background: linear-gradient(135deg, #0b4f4a, #0f766e 55%, #14b8a6);
      background-size: 180% 180%; animation: wGrad 12s ease-in-out infinite;
      cursor: move; user-select: none;
    }
    @keyframes wGrad { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
    .hd .dot {
      width: 7px; height: 7px; border-radius: 50%; background: #99f6e4; flex-shrink: 0;
      box-shadow: 0 0 0 0 rgba(153,246,228,.7); animation: wPulse 1.8s ease-out infinite;
    }
    @keyframes wPulse { 0% { box-shadow: 0 0 0 0 rgba(153,246,228,.7); } 100% { box-shadow: 0 0 0 8px rgba(153,246,228,0); } }
    .hd .t { flex: 1; font-size: 12px; font-weight: 700; letter-spacing: .3px; }
    .hd button {
      border: none; background: rgba(255,255,255,.18); color: #fff; width: 19px; height: 19px;
      border-radius: 6px; cursor: pointer; font-size: 12px; line-height: 19px; padding: 0;
      transition: background .18s, transform .18s;
    }
    .hd button:hover { background: rgba(255,255,255,.38); transform: translateY(-1px); }
    .hd button:active { transform: scale(.9); }

    .bd {
      padding: 6px 8px 8px; max-height: 420px; overflow: hidden; opacity: 1;
      transition: max-height .3s cubic-bezier(.2,.8,.2,1), opacity .2s, padding .26s;
    }
    .wrap.collapsed .bd { max-height: 0; opacity: 0; padding-top: 0; padding-bottom: 0; }

    .item {
      display: block; padding: 7px 8px; border-radius: 10px; cursor: pointer; position: relative;
      border: 1px solid #e6efec; margin-top: 6px; background: #fff;
      animation: wItem .42s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(var(--i, 0) * 80ms);
      transition: transform .18s cubic-bezier(.2,.8,.2,1), border-color .18s, background .18s, box-shadow .18s;
    }
    .item:hover {
      transform: translateX(-3px); border-color: #0f766e; background: #ecfdf8;
      box-shadow: 0 8px 16px -10px rgba(15,118,110,.6);
    }
    .item:active { transform: scale(.98); }
    @keyframes wItem { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }

    .r1 { display: flex; align-items: baseline; gap: 6px; }
    .nm { font-weight: 800; font-size: 13px; flex: 1; }
    .dd { font-weight: 800; color: #dc2626; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
    .dd.calm { color: #16a34a; }
    .dd.pop { animation: wPop .38s cubic-bezier(.2,.8,.2,1); }
    @keyframes wPop { 0% { transform: scale(.6); opacity: .2; } 60% { transform: scale(1.16); } 100% { transform: scale(1); } }
    .r2 { color: #56706b; margin-top: 1px; }
    .est { color: #d97706; font-weight: 700; }
    .empty { color: #94a3b8; padding: 10px 4px; text-align: center; }
    .tip { color: #9fb3af; font-size: 10px; margin-top: 6px; text-align: right; }

    /* 竖屏 / 窄屏：变为贴底横条，避免遮挡正文 */
    @media (max-width: 640px), (orientation: portrait) and (max-width: 820px) {
      .wrap { left: 8px; right: 8px; bottom: 8px; width: auto; }
      .hd { padding: 6px 9px; }
      .bd { padding: 5px 7px 7px; }
      .item { margin-top: 5px; padding: 6px 7px; }
      .nm { font-size: 12px; }
      .r2 { font-size: 11px; }
      .tip { margin-top: 4px; }
    }
    /* 横屏矮窗口：紧凑角标卡片 */
    @media (orientation: landscape) and (max-height: 520px) {
      .wrap { width: 216px; right: 10px; bottom: 10px; }
      .hd { padding: 5px 8px; }
      .bd { padding: 4px 6px 6px; }
      .item { margin-top: 4px; padding: 4px 6px; }
      .nm { font-size: 12px; }
      .tip { display: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
    }
  `;

  function build() {
    host = document.createElement('div');
    host.id = HOST_ID;
    shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);

    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    wrap.innerHTML = `
      <div class="hd">
        <span class="dot"></span>
        <span class="t">保研赛事提醒</span>
        <button class="min" title="收起/展开">−</button>
        <button class="x" title="关闭（可在插件弹窗中重新开启）">×</button>
      </div>
      <div class="bd">
        <div class="list"></div>
        <div class="tip">点击条目直达赛事官网 · 时间以官方通知为准</div>
      </div>`;
    shadow.appendChild(wrap);
    wrapEl = wrap;
    listEl = wrap.querySelector('.list');

    wrap.querySelector('.x').addEventListener('click', () => {
      chrome.storage.local.get('settings').then(({ settings }) => {
        const s = Object.assign({ school: 'nju', major: 'ee', leadDays: 14, widget: true, disabled: {} }, settings || {});
        s.widget = false;
        chrome.storage.local.set({ settings: s });
      });
    });
    wrap.querySelector('.min').addEventListener('click', () => {
      collapsed = !collapsed;
      wrap.classList.toggle('collapsed', collapsed);
      wrap.querySelector('.min').textContent = collapsed ? '+' : '−';
    });

    // 拖动
    const hd = wrap.querySelector('.hd');
    let drag = null;
    hd.addEventListener('mousedown', e => {
      if (e.target.tagName === 'BUTTON') return;
      const r = wrap.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      e.preventDefault();
    });
    document.addEventListener('mousemove', e => {
      if (!drag) return;
      wrap.style.left = Math.max(0, Math.min(window.innerWidth - 80, e.clientX - drag.dx)) + 'px';
      wrap.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - drag.dy)) + 'px';
      wrap.style.right = 'auto'; wrap.style.bottom = 'auto';
    });
    document.addEventListener('mouseup', () => { drag = null; });

    // 横竖屏切换 / 窗口缩放：窄屏清除拖动定位交给贴底布局，宽屏把卡片夹回可视区
    window.addEventListener('resize', () => {
      const narrow = window.innerWidth <= 640 ||
        (window.innerHeight > window.innerWidth && window.innerWidth <= 820);
      if (narrow) {
        wrap.style.left = wrap.style.top = wrap.style.right = wrap.style.bottom = '';
        return;
      }
      if (wrap.style.left) {
        const r = wrap.getBoundingClientRect();
        wrap.style.left = Math.max(0, Math.min(window.innerWidth - 80, r.left)) + 'px';
        wrap.style.top = Math.max(0, Math.min(window.innerHeight - 40, r.top)) + 'px';
      }
    });

    document.documentElement.appendChild(host);
  }

  function milestoneText(v) {
    if (v.status === 'open') return { label: '报名截止', date: v.regEnd };
    if (v.status === 'upcoming') return { label: '开始报名', date: v.regStart };
    return { label: '报名截止', date: v.regEnd }; // pending
  }

  function render(settings) {
    const s = Object.assign({ school: 'nju', major: 'ee', leadDays: 14, widget: true, disabled: {} }, settings || {});
    if (s.widget === false) { if (host) { host.remove(); host = null; } return; }
    if (!host) build();

    const now = new Date();
    const comps = D.COMPETITIONS.filter(c => c.majors.includes(s.major) && !s.disabled[c.id]);
    const top = D.topUpcoming(comps, now, 2);

    if (!top.length) {
      listEl.innerHTML = '<div class="empty">当前方向暂无临近赛事</div>';
      lastKey = '';
      return;
    }
    const key = top.map(({ c, v }) => c.id + v.target.getTime()).join('|');
    const changed = key !== lastKey;
    lastKey = key;

    listEl.innerHTML = '';
    top.forEach(({ c, v }, i) => {
      const m = milestoneText(v);
      const days = D.daysUntil(m.date, now);
      const item = document.createElement('div');
      item.className = 'item';
      item.style.setProperty('--i', i);
      item.title = '打开 ' + c.name + ' 官网';
      item.innerHTML = `
        <div class="r1">
          <span class="nm">${i === 0 ? '①' : '②'} ${c.short}</span>
          <span class="dd ${days > 14 ? 'calm' : ''}${changed ? ' pop' : ''}">${days === 0 ? '今天' : days + ' 天后'}</span>
        </div>
        <div class="r2">${v.estimated ? '<span class="est">预计 </span>' : ''}${D.fmtDate(m.date)} ${m.label}</div>`;
      item.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'open', url: c.website });
      });
      listEl.appendChild(item);
    });
  }

  chrome.storage.local.get('settings').then(({ settings }) => render(settings));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) render(changes.settings.newValue);
  });
})();