/* 网页只读取两条提醒摘要。赛事库、日程计算和学校政策留在扩展中。 */
(() => {
  const HOST_ID = 'baoyan-reminder-widget-host';
  if (window.top !== window || document.getElementById(HOST_ID)) return;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    button { border: none; color: inherit; padding: 0; background: transparent; cursor: pointer; font: inherit; }
    button:focus-visible { outline: 2px solid #5843ca; outline-offset: -3px; }
    svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.9; width: 16px; height: 16px; }
    .wrap {
      position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 264px;
      max-height: calc(100vh - 16px); overflow: auto; border: 1px solid #dfe1ef;
      background: white; color: #1c223b; border-radius: 16px;
      font: 12px/1.5 "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
      box-shadow: 0 10px 32px -10px #21214b38, 0 2px 6px #2024510b;
    }
    .hd {
      display: flex; align-items: center; gap: 6px; padding: 9px 10px 9px 14px;
      background: linear-gradient(110deg, #f4f3ff, #edebff); color: #312b60;
      cursor: move; user-select: none; touch-action: none;
    }
    .hd svg { color: #5843ca; width: 18px; height: 18px; }
    .hd b { flex: 1; font-size: 13px; }
    .hd button { width: 24px; height: 24px; color: #5b5c81; font-size: 18px; border-radius: 7px; line-height: 1; }
    .hd button:hover { color: #4335a3; background: #dedaff; }
    .item {
      --tone: #5843ca; --tint: #f0eeff;
      width: 100%; padding: 10px 13px; text-align: left; display: flex; gap: 11px; align-items: center;
    }
    .item.end { --tone: #885416; --tint: #fff3dc; }
    .item.urgent { --tone: #b93e22; --tint: #ffede8; }
    .item + .item { border-top: 1px solid #edf0f5; }
    .item:hover { background: #f7f8fe; }
    .date {
      display: grid; place-items: center; flex-shrink: 0; width: 39px; height: 43px; color: var(--tone);
      line-height: 1; border-radius: 10px; background: var(--tint); padding: 5px; font-size: 11px;
    }
    .date strong { font-size: 17px; }
    .info { flex: 1; }
    .nm { display: block; font-size: 14px; font-weight: 650; }
    .desc { color: #525b73; font-size: 12px; }
    .dd { font-weight: 650; white-space: nowrap; color: var(--tone); font-size: 13px; }
    @media (max-width: 640px), (orientation: portrait) and (max-width: 820px) {
      .wrap { left: 8px; right: 8px; bottom: 8px; width: auto; }
      .hd { cursor: default; touch-action: auto; padding-block: 5px; }
      .item { padding-block: 7px; }
    }
    @media (prefers-reduced-motion: no-preference) {
      .wrap { animation: appear .2s ease-out; }
      @keyframes appear { from { opacity: 0; transform: translateY(6px); } }
    }
  `;

  function build() {
    const host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const wrap = document.createElement('aside');
    wrap.className = 'wrap';
    wrap.setAttribute('aria-label', '保研赛事提醒');
    wrap.innerHTML = `
      <div class="hd">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"/></svg>
        <b>保研赛事提醒</b>
        <button class="min" aria-expanded="true" aria-label="收起赛事" title="收起赛事">−</button>
        <button class="x" aria-label="关闭所有网页上的悬浮窗" title="关闭所有网页上的悬浮窗，可在插件中重新开启">×</button>
      </div>
      <div class="list"></div>`;
    shadow.append(style, wrap);
    document.documentElement.appendChild(host);

    const list = wrap.querySelector('.list');
    const toggle = wrap.querySelector('.min');
    const close = wrap.querySelector('.x');
    close.addEventListener('click', async () => {
      try {
        const result = await chrome.runtime.sendMessage({ type: 'hideWidget' });
        if (!result?.ok) close.title = '关闭失败，请重试';
      } catch {
        // 扩展重载后，旧标签页的脚本无法再通信。
        unmount();
      }
    });
    toggle.addEventListener('click', () => {
      list.hidden = !list.hidden;
      toggle.textContent = list.hidden ? '+' : '−';
      toggle.title = list.hidden ? '展开赛事' : '收起赛事';
      toggle.setAttribute('aria-label', toggle.title);
      toggle.setAttribute('aria-expanded', String(!list.hidden));
      reposition();
    });

    const handle = wrap.querySelector('.hd');
    const narrow = matchMedia('(max-width: 640px), (orientation: portrait) and (max-width: 820px)');
    let drag = null;
    function place(x, y) {
      wrap.style.left = Math.max(0, Math.min(innerWidth - wrap.offsetWidth, x)) + 'px';
      wrap.style.top = Math.max(0, Math.min(innerHeight - wrap.offsetHeight, y)) + 'px';
      wrap.style.right = wrap.style.bottom = 'auto';
    }
    function reposition() {
      if (narrow.matches) {
        drag = null;
        wrap.style.left = wrap.style.top = wrap.style.right = wrap.style.bottom = '';
      } else if (wrap.style.left) {
        place(wrap.offsetLeft, wrap.offsetTop);
      }
    }
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary || narrow.matches || e.target.closest('button')) return;
      const rect = wrap.getBoundingClientRect();
      drag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', e => {
      if (drag && handle.hasPointerCapture(e.pointerId)) place(e.clientX - drag.dx, e.clientY - drag.dy);
    });
    handle.addEventListener('lostpointercapture', () => { drag = null; });
    window.addEventListener('resize', reposition);
    return {
      list, reposition,
      destroy() {
        window.removeEventListener('resize', reposition);
        host.remove();
      },
    };
  }

  let widget = null;
  function unmount() {
    widget?.destroy();
    widget = null;
  }

  function render(items) {
    if (!items?.length) return unmount();
    widget ??= build();
    const buttons = items.map(entry => {
      const item = document.createElement('button');
      item.className = 'item';
      const [year, month, day] = entry.day ? entry.day.split('-').map(Number) : [];
      const label = entry.label === '报名开始' ? '开始报名' : entry.label;
      const action = (entry.estimated ? '预计' : '') + label;
      const when = entry.days === 0 ? '今天' : entry.days === 1 ? '明天' : entry.days + ' 天后';
      item.title = '打开' + entry.name + '官网';
      item.setAttribute('aria-label', [entry.name, entry.date, action, when, '打开官网'].join('，'));
      if (label !== '开始报名') item.classList.add(entry.days <= 7 ? 'urgent' : 'end');
      item.innerHTML = `
        <span class="date"><span></span><strong></strong></span>
        <span class="info"><span class="nm"></span><span class="desc"></span></span>
        <span class="dd"></span>`;
      const stamp = item.querySelector('.date');
      if (day) {
        stamp.querySelector('span').textContent = month + '月';
        stamp.querySelector('strong').textContent = day;
      } else {
        stamp.remove(); // 首次更新时兼容上一版缓存
      }
      const prefix = !day ? entry.date + ' ' : year === new Date().getFullYear() ? '' : year + '年 · ';
      item.querySelector('.nm').textContent = entry.name;
      item.querySelector('.desc').textContent = prefix + action;
      item.querySelector('.dd').textContent = when;
      item.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'open', id: entry.id }));
      return item;
    });
    widget.list.replaceChildren(...buttons);
    widget.reposition();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.widgetState) render(changes.widgetState.newValue);
  });
  chrome.storage.local.get('widgetState').then(({ widgetState }) => render(widgetState));
})();
