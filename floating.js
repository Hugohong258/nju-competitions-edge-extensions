/* 网页只读取两条提醒摘要。赛事库、日程计算和学校政策留在扩展中。 */
(() => {
  const HOST_ID = 'baoyan-reminder-widget-host';
  if (window.top !== window || document.getElementById(HOST_ID)) return;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    button { font: inherit; color: inherit; border: 0; background: none; cursor: pointer; }
    button:focus-visible { outline: 2px solid currentColor; outline-offset: -3px; }
    .wrap {
      position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
      width: 256px; max-height: calc(100vh - 16px); overflow: auto;
      font: 12px/1.5 "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
      background: #fff; color: #12302b; border-radius: 14px; border: 1px solid #cbdedb;
      box-shadow: 0 10px 32px -10px rgba(12,70,66,.34), 0 2px 6px rgba(18,48,43,.08);
    }
    .hd {
      display: flex; align-items: center; gap: 6px; padding: 7px 10px 7px 14px; color: #fff;
      background: linear-gradient(115deg, #0b4f4a, #0f766e);
      cursor: move; user-select: none; touch-action: none;
    }
    .hd b { flex: 1; letter-spacing: .4px; font-size: 13px; }
    .hd button {
      background: rgba(255,255,255,.13); width: 22px; height: 22px;
      border-radius: 6px; font-size: 15px; line-height: 20px; padding: 0;
    }
    .hd button:hover { background: rgba(255,255,255,.28); }
    .item { display: block; width: 100%; padding: 9px 13px; text-align: left; }
    .item + .item { border-top: 1px solid #e6efec; }
    .item:hover { background: #eef9f6; }
    .r1 { display: flex; align-items: baseline; gap: 6px; }
    .nm { font-weight: 700; font-size: 13px; flex: 1; }
    .dd { font-weight: 700; color: #b42318; white-space: nowrap; }
    .dd.calm { color: #0f766e; }
    .r2 { display: block; color: #526e69; margin-top: 2px; font-size: 11.5px; }
    @media (max-width: 640px), (orientation: portrait) and (max-width: 820px) {
      .wrap { left: 8px; right: 8px; bottom: 8px; width: auto; }
      .hd { padding: 5px 9px 5px 12px; cursor: default; touch-action: auto; }
      .item { padding: 6px 12px; }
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
      item.title = '打开' + entry.name + '官网';
      item.innerHTML = '<span class="r1"><span class="nm"></span><span class="dd"></span></span><span class="r2"></span>';
      item.querySelector('.nm').textContent = entry.name;
      const countdown = item.querySelector('.dd');
      countdown.classList.toggle('calm', entry.days > 7);
      countdown.textContent = entry.days === 0 ? '今天' : entry.days + ' 天后';
      item.querySelector('.r2').textContent = (entry.estimated ? '预计 ' : '') + entry.date + ' ' + entry.label;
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
