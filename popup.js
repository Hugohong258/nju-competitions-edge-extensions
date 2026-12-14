/* 弹窗与标签页共享同一视图。搜索和筛选只改变本页显示，不修改提醒设置。 */
const D = globalThis.BAOYAN;
const P = globalThis.BAOYAN_POLICY;
const A = globalThis.BAOYAN_AGENDA;
const $ = id => document.getElementById(id);
const $school = $('school'), $major = $('major'), $lead = $('leadDays'), $widget = $('widget');
const $list = $('list'), $query = $('search'), $panel = $('importPanel');
const filterButtons = document.querySelectorAll('[data-filter]');
const pendingReminders = new Map();
let settings, entries = [], renderedDay, month, events;
let filter = 'all', selectedDay = '', autoOpened;
let toastTimer, pending, parsing;

function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2400);
}

function syncSettings(raw) {
  const next = D.readSettings(raw);
  const schoolChanged = !settings || settings.school !== next.school
    || settings.schools.length !== next.schools.length
    || settings.schools.some((school, i) => school.id !== next.schools[i].id);
  const majorChanged = settings?.major !== next.major;
  settings = next;
  if (schoolChanged) {
    $school.replaceChildren(new Option('南京大学', 'nju'), new Option('其他高校（通用）', 'other'));
    for (const s of settings.schools) $school.add(new Option(s.name + '（已导入）', s.id));
    renderPolicy();
  }
  $school.value = settings.school;
  $school.title = $school.selectedOptions[0].textContent;
  $major.value = settings.major;
  $major.title = $major.selectedOptions[0].textContent;
  $lead.value = String(settings.leadDays);
  $widget.checked = settings.widget;
  if (majorChanged || schoolChanged) {
    filter = 'all';
    selectedDay = '';
    $query.value = '';
    buildCards();
    window.scrollTo(0, 0);
  } else {
    applyFilters();
  }
}

async function save(change, message) {
  try {
    await D.updateSettings(change);
    if (message) toast(message);
    return true;
  } catch (error) {
    console.error('保存设置失败', error);
    syncSettings(settings);
    const hint = '保存失败，请检查浏览器的扩展存储空间后重试。';
    if ($panel.open) $('ipFile').textContent = hint;
    else toast(hint);
    return false;
  }
}

function currentSchool() {
  return settings.schools.find(s => s.id === settings.school);
}

function renderPolicy() {
  const cur = currentSchool();
  const body = $('policyBody');
  $('delSchool').hidden = !cur;
  if (cur) {
    $('schoolBadge').textContent = `${cur.name} · 已匹配 ${cur.matches.length} 项赛事`;
    const source = document.createElement('p');
    source.textContent = '导入文件　' + cur.fileName;
    const summary = document.createElement('p');
    summary.textContent = cur.summary.join('；') || '未提取到明显的加分条款，请核对原文。';
    const full = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = '查看政策原文';
    const text = document.createElement('pre');
    text.textContent = cur.text;
    full.append(title, text);
    // 学校名、文件名、PDF 正文和摘要只作为文字显示。
    body.replaceChildren(source, summary, full);
  } else if (settings.school === 'nju') {
    $('schoolBadge').textContent = '南京大学 · 校级办法与院系推免细则';
    body.innerHTML = `<p>依据 <a href="${D.POLICY.school.url}" target="_blank" rel="noopener">校推免加分办法</a>，加分总额不超过 0.3，同类成果原则上只取一项。另见
      <a href="${D.POLICY.ese.url}" target="_blank" rel="noopener">电子学院</a>、
      <a href="${D.POLICY.soft.url}" target="_blank" rel="noopener">软件学院</a> 和
      <a href="${D.POLICY.law.url}" target="_blank" rel="noopener">法学院</a> 的细则。未列明的赛事请向院系核实。</p>`;
  } else {
    $('schoolBadge').textContent = '其他高校 · 通用赛事时间';
    body.textContent = '已隐藏南大校内项目。可导入本校推免政策 PDF，核对政策中提及的赛事。';
  }
}

/* ---------- 导入与删除 ---------- */
function updateMatchCount() {
  const n = $('matchList').querySelectorAll('input:checked').length;
  $('ipMatchCount').textContent = `已匹配 ${n} 项赛事`;
}

async function onPdfPicked() {
  const file = $('pdfFile').files[0];
  if (!file) return;
  $('pdfFile').value = '';
  $('policy').close();
  const controller = new AbortController();
  parsing?.abort();
  parsing = controller;
  pending = null;
  $('ipSave').disabled = true;
  $('ipFile').textContent = file.name + ' · 正在读取…';
  $('pdfPreview').textContent = '';
  $('schoolName').value = '';
  $('schoolName').disabled = true;
  $('ipMatches').hidden = true;
  $('ipMatches').open = false;
  $panel.showModal();
  try {
    const result = await P.readPdf(file, controller.signal, (i, total) => {
      $('ipFile').textContent = `${file.name} · 正在解析第 ${i} / ${total} 页`;
    });
    if (controller.signal.aborted) return;
    pending = result;
    $('ipFile').textContent = `${file.name} · ${result.pages} 页`;
    $('schoolName').disabled = false;
    $('schoolName').value = P.guessSchoolName(result.text, file.name);
    const matched = D.COMPETITIONS.filter(c => result.matches.includes(c.id));
    $('pdfPreview').textContent = (result.summary.join('\n') || '未提取到明显的加分条款，请核对原文。')
      + '\n\n自动匹配　' + (matched.map(c => c.short).join('、') || '无');
    $('matchList').replaceChildren(...D.COMPETITIONS.filter(c => !c.school).map(c => {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = c.id;
      box.checked = result.matches.includes(c.id);
      label.append(box, c.short);
      return label;
    }));
    updateMatchCount();
    $('ipMatches').hidden = false;
    $('ipSave').disabled = false;
  } catch (error) {
    if (controller.signal.aborted) return;
    $('ipFile').textContent = file.name;
    $('pdfPreview').textContent = '解析失败，请换用未加密的文字版 PDF。\n' + error.message;
  }
}

async function saveImport() {
  if (!pending || $('ipSave').disabled) return;
  const name = $('schoolName').value.trim();
  if (!name) {
    $('schoolName').focus();
    $('ipFile').textContent = '请填写学校名称。';
    return;
  }
  const matches = Array.from($('matchList').querySelectorAll('input:checked'), box => box.value);
  const { text, summary, fileName } = pending;
  const school = { id: 'sch-' + Date.now(), name, text, summary, matches, fileName, addedAt: Date.now() };
  $('ipSave').disabled = true;
  const ok = await save(s => {
    s.schools.push(school);
    s.school = school.id;
  }, `已导入「${name}」政策，匹配 ${matches.length} 项赛事`);
  if (ok) $panel.close();
  else $('ipSave').disabled = false;
}

function confirmDelete() {
  const school = currentSchool();
  if (!school) return;
  $('deleteMessage').textContent = `将移除「${school.name}」的政策原文和匹配记录。删除后无法恢复。`;
  $('deletePanel').showModal();
  $('deleteConfirm').onclick = async () => {
    $('deletePanel').close();
    $('policy').close();
    await save(s => {
      s.schools = s.schools.filter(item => item.id !== school.id);
      if (s.school === school.id) s.school = 'other';
    }, '已删除该校政策');
  };
}

/* ---------- 赛事日程 ---------- */

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="icons/ui.svg#${name}"></use></svg>`;
}

const categories = {
  book: ['neccs', 'fltrp'],
  code: ['lanqiao', 'icpc', 'ciscn', 'jsjds'],
  chip: ['ciciec', 'soc-apply', 'soc-design', 'fpga', 'iot'],
  math: ['mcm', 'cumcm', 'cmc'],
  science: ['culsc', 'chemlab', 'yichuang', 'cupt', 'cupet'],
  bolt: ['nuedc', 'optoelectronic'],
  rocket: ['nju-cxcy', 'nju-cycy', 'guochuang'],
  chart: ['cssc', 'sanchuang'],
  law: ['cietac', 'lilv'],
  art: ['dgs'],
};

function shortDate(date) {
  const year = date.getFullYear();
  const prefix = year === Number(renderedDay.slice(0, 4)) ? '' : year + '年';
  return `${prefix}${date.getMonth() + 1}月${date.getDate()}日 周${'日一二三四五六'[date.getDay()]}`;
}

function countdown({ key, label, days }) {
  const event = key === 'open' ? '开始报名' : label;
  if (days <= 1) return (days === 0 ? '今天' : '明天') + event;
  return key === 'open' ? `${days} 天后开始报名` : `距${event} ${days} 天`;
}

function renderSpotlight(disabled) {
  const item = A.highlight(entries, disabled);
  $('spotlight').hidden = !item || !!(selectedDay || $query.value.trim() || filter !== 'all');
  if ($('spotlight').hidden) return;
  const { c, v, next } = item;
  $('focusType').textContent = next.key === 'open' ? '下次报名' : '最近截止';
  $('focusDate').dateTime = next.day;
  $('focusDate').textContent = (v.estimated ? '预计 ' : '') + shortDate(next.date);
  $('focusTitle').textContent = c.short;
  $('focusDelta').textContent = countdown(next);
  $('focusLink').href = c.website;
  $('focusLink').setAttribute('aria-label', '前往官网 · ' + c.short);
}

function bonusTag(c) {
  const cur = currentSchool();
  if (cur) return cur.matches.includes(c.id) ? '政策匹配' : '未匹配';
  return settings.school === 'nju' ? c.bonus.tag : '';
}

function historyHtml(c, v) {
  const rows = (c.history || []).map(h => {
    const parts = [];
    if (h.regEnd) parts.push('报名 ' + (h.regStart ? h.regStart + ' 至 ' + h.regEnd : h.regEnd + ' 截止') + (h.approx ? '（约）' : ''));
    if (h.submission) parts.push('材料或作品提交 ' + h.submission);
    if (h.eventStart) parts.push('比赛 ' + h.eventStart + (h.eventEnd ? ' 至 ' + h.eventEnd : ''));
    if (h.eventText) parts.push(h.eventText);
    return `<p><b>${h.label || h.year + '年'}</b>　${parts.join('；')}</p>`;
  }).join('');
  const date = d => `<time datetime="${D.dateKey(d)}">${D.fmtDate(d)}</time>`;
  const range = v.regStart ? date(v.regStart) + ' 至 ' + date(v.regEnd) : date(v.regEnd) + ' 截止，开始日待定';
  const progress = v.status === 'open' ? Math.floor((Date.now() - v.regStart) / (v.regEnd - v.regStart) * 100) : null;
  const sameDay = v.submission && +v.submission === +v.regEnd;
  const sources = (c.sources || []).map((url, i) =>
    `<a href="${url}" rel="noopener" target="_blank" title="${new URL(url).hostname}">来源 ${i + 1}${icon('arrow')}</a>`).join('');
  const tag = bonusTag(c);
  return `<div class="history">
    <h3>${c.name}</h3>
    <div class="dates">
      <p><b>报名时间</b>　${v.estimated ? '预计 ' : ''}${range}${sameDay ? '（同日提交）' : ''}</p>
      ${progress !== null ? `<label class="elapsed"><progress max="100" value="${progress}"></progress>报名期已过 ${progress}%</label>` : ''}
      ${v.submission && !sameDay ? `<p><b>提交截止</b>　${v.estimated ? '预计 ' : ''}${date(v.submission)}</p>` : ''}
    </div>
    ${tag ? `<p><b>政策说明</b>　${tag}${settings.school === 'nju' ? ' · ' + c.bonus.detail : ' · 请核对导入的学校政策'}</p>` : ''}
    <p><b>时间依据</b>　${v.label} · ${D.confidenceLabel(c.confidence)}</p>
    ${c.note ? `<p>${c.note}</p>` : ''}
    ${rows ? `<details class="records"><summary>查看各届时间记录</summary>${rows}</details>` : '<p>暂无往年确切时间，按规律粗略估计。</p>'}
    <div class="sources">${sources}</div>
  </div>`;
}

function createCard({ c, v }) {
  const card = document.createElement('article');
  card.className = 'card';
  card.setAttribute('aria-label', c.short);
  card.dataset.id = c.id;
  card.dataset.status = v.status;
  const category = Object.keys(categories).find(k => categories[k].includes(c.id)) || 'trophy';
  const status = { open: '报名中', submission: '待提交', pending: '开始日待定' }[v.status];
  const tag = bonusTag(c);
  const showTag = tag && !['未列明', '未匹配'].includes(tag) && (!status || currentSchool());
  // 可展开的详情与官网、铃铛分开，避免点击一个操作时误触另一个操作。
  card.innerHTML = `
    <details class="hist-box">
      <summary>
        <span class="symbol ${category}">${icon(category)}</span>
        <span class="identity">
          <span class="name-line">
            <b class="name">${c.short}</b>
            ${status ? `<span class="state">${status}</span>` : ''}
            ${showTag ? `<span class="tag">${tag}</span>` : ''}
          </span>
          <span class="full-name"></span>
        </span>
        <span class="milestone"></span>
        <span class="disclosure">${icon('down')}</span>
      </summary>
    </details>
    <div class="row-actions">
      <a class="site" href="${c.website}" target="_blank" rel="noopener" aria-label="打开${c.short}官网">官网${icon('arrow')}</a>
      <label class="ring">
        <input type="checkbox" class="switch" aria-label="${c.short}提醒">
        ${icon('bell')}${icon('silent')}
      </label>
    </div>`;
  const full = card.querySelector('.full-name');
  full.title = c.name;
  full.textContent = c.name.replace(/（[^）]*）/g, '').trim() || c.name;
  const details = card.querySelector('details');
  details.querySelector('summary').addEventListener('click', () => {
    if (autoOpened === details) autoOpened = null;
  });
  details.addEventListener('toggle', () => {
    if (details.open && !details.querySelector('.history')) {
      details.insertAdjacentHTML('beforeend', historyHtml(c, v));
    }
  });
  return card;
}

function showPoint(entry, point) {
  const { v, card } = entry;
  if (entry.displayed === point) return;
  entry.displayed = point;
  const el = card.querySelector('.milestone');
  el.dataset.tone = point.key === 'open' ? 'start' : point.days <= 7 ? 'urgent' : 'end';
  el.innerHTML = `
    <strong>${countdown(point)}</strong>
    <span>${v.estimated ? '<em>预计</em>' : ''}<time datetime="${point.day}">${shortDate(point.date)}</time></span>`;
}

function buildCards() {
  const now = new Date();
  autoOpened = null;
  renderedDay = D.dateKey(now);
  if (!month || !selectedDay) month = new Date(now.getFullYear(), now.getMonth(), 1);
  entries = A.build(settings, now);
  events = A.calendar(entries);
  if (!events.has(selectedDay)) selectedDay = '';
  for (const entry of entries) {
    entry.card = createCard(entry);
    entry.toggle = entry.card.querySelector('.switch');
  }
  $list.replaceChildren(...entries.map(e => e.card));
  renderMonth();
  applyFilters();
}

function applyFilters() {
  const query = $query.value.trim();
  const focused = document.activeElement;
  // 等待存储锁时，其他标签页的较早写入不应让刚刚点击的铃铛跳回去。
  const disabled = { ...settings.disabled };
  for (const [id, change] of pendingReminders) disabled[id] = !change.on;
  const { shown, counts } = A.filterEntries(entries, disabled, { query, filter, day: selectedDay });
  const visible = new Set(shown.map(x => x.entry));
  for (const entry of entries) {
    const { c, card, toggle } = entry;
    const off = !!disabled[c.id];
    toggle.checked = !off;
    toggle.parentElement.title = off ? '已关闭提醒，点击开启' : '已开启提醒，点击关闭';
    card.classList.toggle('off', off);
    card.hidden = !visible.has(entry);
  }
  for (const { entry, point } of shown) showPoint(entry, point);
  // 仅在显示的时间顺序变化时移动节点，保留焦点和已展开的详情。
  const current = $list.querySelectorAll('article:not([hidden])');
  if (shown.some(({ entry }, i) => current[i] !== entry.card)) {
    $list.append(...shown.map(({ entry }) => entry.card));
  }

  let extra = '';
  for (const button of filterButtons) {
    const key = button.dataset.filter;
    const active = !selectedDay && filter === key;
    button.setAttribute('aria-pressed', String(active));
    button.querySelector('span').textContent = counts[key];
    if (active && button.closest('#moreFilters')) extra = button.firstChild.textContent;
  }
  $('moreBtn').classList.toggle('active', !!extra);
  $('selection').hidden = !selectedDay && !extra;
  $('selectionText').textContent = (selectedDay ? D.fmtDate(D.parseDate(selectedDay)) : extra) + ' · ' + shown.length + ' 项';
  $('empty').hidden = shown.length > 0;
  $('emptyTitle').textContent = query ? '没找到相关赛事' : '暂无符合条件的赛事';
  $('emptyText').textContent = query ? '请检查关键词，或切换专业方向再试。' : '可以查看全部赛事，或换一个筛选条件。';
  $('results').textContent = `当前显示 ${shown.length} 项赛事`;
  $('showEnabled').textContent = entries.filter(e => !disabled[e.c.id]).length + ' 项已开启';
  renderSpotlight(disabled);
  if (focused.matches('.switch') && focused.closest('article').hidden) {
    // 筛选已开/已关提醒时，切换后当前行会消失。
    (shown[0]?.entry.toggle || $('clearSelection')).focus({ preventScroll: true });
  }
  return shown;
}

/* ---------- 月历与工具栏 ---------- */

function renderMonth() {
  const first = D.dateKey(month).slice(0, 7);
  const year = month.getFullYear(), index = month.getMonth();
  $('monthTitle').textContent = `${year}年${index + 1}月`;
  const upcoming = [...events.keys()].filter(k => k.slice(0, 7) > first).sort()[0];
  $('prevMonth').disabled = first <= renderedDay.slice(0, 7);
  $('nextMonth').disabled = !upcoming;
  const last = new Date(year, index + 1, 0).getDate();
  const days = document.createDocumentFragment();
  const info = $('monthInfo');
  const kinds = { start: ['open'], end: ['deadline', 'both'], submit: ['submit', 'both'] };
  const hint = selectedDay ? '再次点击已选日期可清除筛选' : '点击有标记的日期查看赛事';
  let populated = false;
  for (let i = 1; i <= last; i++) {
    const key = D.dateKey(new Date(year, index, i));
    const items = events.get(key);
    const cell = document.createElement(items ? 'button' : 'span');
    cell.textContent = i;
    if (i === 1) cell.style.gridColumnStart = (month.getDay() + 6) % 7 + 1;
    if (key === renderedDay) cell.setAttribute('aria-current', 'date');
    if (items) {
      populated = true;
      cell.dataset.day = key;
      cell.setAttribute('aria-pressed', String(key === selectedDay));
      cell.title = items.map(item => item.label).join('、');
      cell.setAttribute('aria-label', `${index + 1}月${i}日，${cell.title}`);
      const preview = () => { info.textContent = items.length === 1 ? cell.title : `${i} 日有 ${items.length} 项赛事`; };
      const restore = () => { info.textContent = hint; };
      cell.addEventListener('mouseenter', preview);
      cell.addEventListener('focus', preview);
      cell.addEventListener('mouseleave', restore);
      cell.addEventListener('blur', restore);
      const dots = document.createElement('i');
      for (const [type, keys] of Object.entries(kinds)) {
        if (items.some(p => keys.includes(p.key))) {
          const dot = document.createElement('i');
          dot.className = type;
          dots.append(dot);
        }
      }
      cell.append(dots);
    }
    days.append(cell);
  }
  const focused = document.activeElement.dataset.day;
  $('days').replaceChildren(days);
  info.textContent = populated ? hint : '本月暂无后续日程';
  if (focused) $('days').querySelector(`[data-day="${focused}"]`)?.focus({ preventScroll: true });
  if (!populated && upcoming) {
    const link = document.createElement('button');
    const date = D.parseDate(upcoming);
    link.textContent = '查看' + (date.getMonth() + 1) + '月';
    link.onclick = () => {
      month = new Date(date.getFullYear(), date.getMonth(), 1);
      renderMonth();
      $('days').querySelector('button')?.focus();
    };
    info.append(link);
  }
}

function choose(nextFilter = 'all', day = '', clearQuery = false) {
  const changed = selectedDay !== day;
  selectedDay = day;
  filter = nextFilter;
  if (clearQuery) $query.value = '';
  if (changed) renderMonth();
  const shown = applyFilters();
  // 单个结果直接展示详情。取消筛选时，只收起自动展开的赛事。
  const detail = shown.length === 1 ? shown[0].entry.card.querySelector('details') : null;
  if (autoOpened && autoOpened !== detail) {
    autoOpened.open = false;
    autoOpened = null;
  }
  if (detail && !detail.open) {
    detail.open = true;
    autoOpened = detail;
  }
  window.scrollTo(0, 0);
}

function showPanel(id) {
  const dialog = $('panelDialog');
  $('panelSlot').append($(id));
  dialog.setAttribute('aria-label', $(id).getAttribute('aria-label'));
  dialog.showModal();
}

function bindAgenda() {
  const dialog = $('panelDialog');
  const more = $('moreFilters');
  $('calendarBtn').addEventListener('click', () => showPanel('calendar'));
  $('reminderBtn').addEventListener('click', () => showPanel('reminders'));
  $('policyBtn').addEventListener('click', () => $('policy').showModal());
  for (const close of document.querySelectorAll('[data-dismiss]')) {
    close.addEventListener('click', () => close.closest('dialog').close());
  }
  dialog.addEventListener('close', () => $('rail').append($('calendar'), $('reminders')));
  $('days').addEventListener('click', e => {
    const button = e.target.closest('[data-day]');
    if (!button) return;
    if (dialog.open) dialog.close();
    choose('all', selectedDay === button.dataset.day ? '' : button.dataset.day, true);
  });
  for (const [id, delta] of [['prevMonth', -1], ['nextMonth', 1], ['today', 0]]) {
    $(id).addEventListener('click', () => {
      const ref = delta === 0 ? new Date() : month;
      month = new Date(ref.getFullYear(), ref.getMonth() + delta, 1);
      if (selectedDay) choose();
      else renderMonth();
    });
  }
  $('showEnabled').addEventListener('click', () => {
    if (dialog.open) dialog.close();
    choose('enabled', '', true);
  });

  $query.addEventListener('input', () => choose(filter));
  $('clearSelection').addEventListener('click', () => choose());
  $('reset').addEventListener('click', () => {
    choose('all', '', true);
    $query.focus();
  });
  for (const button of filterButtons) {
    button.addEventListener('click', () => {
      if (more.matches(':popover-open')) more.hidePopover();
      choose(filter === button.dataset.filter ? 'all' : button.dataset.filter);
    });
  }
  more.addEventListener('beforetoggle', e => {
    const open = e.newState === 'open';
    $('moreBtn').setAttribute('aria-expanded', String(open));
    if (open) {
      const rect = $('moreBtn').getBoundingClientRect();
      more.style.right = Math.max(8, innerWidth - rect.right) + 'px';
      more.style.top = Math.max(6, Math.min(innerHeight - 190, rect.bottom + 7)) + 'px';
    }
  });
  window.addEventListener('resize', () => {
    if (more.matches(':popover-open')) more.hidePopover();
    if (dialog.open && matchMedia('(min-width: 1020px)').matches) dialog.close();
  });
}

async function init() {
  for (const node of document.querySelectorAll('[data-icon]')) {
    node.outerHTML = icon(node.dataset.icon);
  }
  for (const m of D.MAJORS) $major.add(new Option(m.name, m.id));
  syncSettings((await chrome.storage.local.get('settings')).settings);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) syncSettings(changes.settings.newValue);
  });

  for (const field of [$major, $school, $lead, $widget]) {
    field.addEventListener('change', () => {
      const value = field === $widget ? field.checked : field === $lead ? Number(field.value) : field.value;
      save(s => { s[field.id] = value; });
    });
  }
  $list.addEventListener('change', async event => {
    const toggle = event.target;
    if (!toggle.matches('.switch')) return;
    const { c } = entries.find(e => e.toggle === toggle);
    const change = { on: toggle.checked };
    pendingReminders.set(c.id, change);
    applyFilters();
    const saved = await save(s => {
      if (change.on) delete s.disabled[c.id];
      else s.disabled[c.id] = true;
    });
    if (pendingReminders.get(c.id) !== change) return;
    pendingReminders.delete(c.id);
    if (saved) toast(`已${change.on ? '开启' : '关闭'}「${c.short}」提醒`);
    else applyFilters();
  });

  bindAgenda();
  $('openTab').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?mode=tab') }));
  $('importBtn').addEventListener('click', () => $('pdfFile').click());
  $('pdfFile').addEventListener('change', onPdfPicked);
  $('matchList').addEventListener('change', updateMatchCount);
  $('ipSave').addEventListener('click', saveImport);
  $('ipCancel').addEventListener('click', () => $panel.close());
  $panel.addEventListener('close', () => {
    parsing?.abort();
    pending = null;
  });
  $('delSchool').addEventListener('click', confirmDelete);
  $('deleteCancel').addEventListener('click', () => $('deletePanel').close());

  // 常驻标签页跨日时刷新，休眠后重新可见时也进行校准。
  async function checkNotificationPermission() {
    $('notificationHint').hidden = await chrome.notifications.getPermissionLevel() !== 'denied';
  }
  function refreshDay() {
    if (D.dateKey(new Date()) !== renderedDay) buildCards();
  }
  function atMidnight() {
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    setTimeout(() => { refreshDay(); atMidnight(); }, next - Date.now() + 100);
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      refreshDay();
      checkNotificationPermission();
    }
  });
  checkNotificationPermission();
  atMidnight();
}

init().catch(error => {
  console.error('加载赛事失败', error);
  $list.textContent = '加载赛事失败，请重新打开扩展。';
});
