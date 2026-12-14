/* 弹窗与标签页共享同一视图。搜索和筛选只改变本页显示，不修改提醒设置。 */
const D = globalThis.BAOYAN;
const P = globalThis.BAOYAN_POLICY;
const $ = id => document.getElementById(id);
const $school = $('school'), $major = $('major'), $lead = $('leadDays'), $widget = $('widget');
const $list = $('list'), $query = $('search'), $panel = $('importPanel');
const filterButtons = document.querySelectorAll('[data-filter]');
let settings, entries = [], filter = 'all', renderedDay;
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
  $major.value = settings.major;
  $lead.value = String(settings.leadDays);
  $widget.checked = settings.widget;
  if (majorChanged || schoolChanged) {
    filter = 'all';
    $query.value = '';
    buildCards();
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
  $('ipMatchCount').textContent = `已匹配 ${n} 项赛事，展开核对或修改`;
}

async function onPdfPicked() {
  const file = $('pdfFile').files[0];
  if (!file) return;
  $('pdfFile').value = '';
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
    await save(s => {
      s.schools = s.schools.filter(item => item.id !== school.id);
      if (s.school === school.id) s.school = 'other';
    }, '已删除该校政策');
  };
}

/* ---------- 卡片与筛选 ---------- */
function bonusTag(c) {
  const cur = currentSchool();
  if (cur) return cur.matches.includes(c.id) ? '政策匹配' : '未匹配';
  return settings.school === 'nju' ? c.bonus.tag : '';
}

function historyHtml(c, v) {
  const rows = (c.history || []).map(h => {
    const parts = [];
    if (h.regEnd) parts.push('报名 ' + (h.regStart ? h.regStart + ' 至 ' : '') + h.regEnd + ' 截止' + (h.approx ? '（约）' : ''));
    if (h.submission) parts.push('材料或作品提交 ' + h.submission);
    if (h.eventStart) parts.push('比赛 ' + h.eventStart + (h.eventEnd ? ' 至 ' + h.eventEnd : ''));
    if (h.eventText) parts.push(h.eventText);
    return `<p><b>${h.label || h.year + '年'}</b>　${parts.join('；')}</p>`;
  }).join('');
  const bonus = settings.school === 'nju' ? `<p><b>加分说明</b>　${c.bonus.detail}</p>` : '';
  return `<details class="hist-box">
    <summary>时间与说明</summary>
    <div class="history">
      <p><b>当前届次</b>　${v.label}</p>
      <p><b>时间依据</b>　${D.confidenceLabel(c.confidence)}</p>
      ${rows || '<p>暂无往年确切时间，按规律粗略估计。</p>'}
      ${bonus}
      <p>${c.note || ''}</p>
    </div>
  </details>`;
}

function createCard(c, v, now) {
  const card = document.createElement('article');
  card.className = 'card';
  card.setAttribute('aria-label', c.short);
  card.dataset.id = c.id;
  card.dataset.status = v.status;
  const date = d => `<time datetime="${D.dateKey(d)}">${D.dateKey(d).replaceAll('-', '.')}</time>`;
  const countdown = v.daysTo ? `<b>${v.daysTo}</b> 天后` : '<b>今天</b>';
  const tag = bonusTag(c);
  const muted = ['未列明', '未匹配'].includes(tag);
  const range = v.regStart ? date(v.regStart) + ' – ' + date(v.regEnd) : date(v.regEnd) + ' 截止';
  const status = { open: '报名中', submission: '报名已截止', pending: '开始日待定' }[v.status];
  const percent = v.status === 'open' ? Math.round((now - v.regStart) / (v.regEnd - v.regStart) * 100) : 0;
  const sources = (c.sources || []).map((url, i) =>
    `<a href="${url}" rel="noopener" target="_blank">来源 ${i + 1}</a>`).join('');
  // 模板内容均来自内置赛事库；自定义学校信息只在 renderPolicy 中以纯文本展示。
  card.innerHTML = `
    <div class="card-top">
      <a class="name" href="${c.website}" target="_blank" rel="noopener" title="打开赛事官网">${c.short}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M7 6h11v11"/></svg></a>
      ${tag ? `<span class="tag ${muted ? 'muted' : ''}">${tag}</span>` : ''}
      <input class="switch" type="checkbox" aria-label="${c.short}提醒" title="开启或关闭该赛事提醒">
    </div>
    <p class="full-name"></p>
    <div class="milestone">
      <strong class="cd${v.daysTo <= 7 ? ' urgent' : ''}">${countdown} ${v.targetLabel}</strong>
      ${status ? `<span class="state">${status}</span>` : ''}
    </div>
    <div class="dates">
      <div>报名　${range}</div>
      ${v.submission && +v.submission !== +v.regEnd ? `<div>提交　${date(v.submission)}</div>` : ''}
      ${v.estimated ? '<span class="estimate">预计</span>' : ''}
    </div>
    ${v.status === 'open' ? `<progress max="100" value="${percent}" aria-label="报名进度" title="报名窗口已过 ${percent}%"></progress>` : ''}
    <div class="card-bottom">
      <div class="sources"><a href="${c.website}" target="_blank" rel="noopener">官网</a>${sources}</div>
      ${historyHtml(c, v)}
    </div>`;
  const full = card.querySelector('.full-name');
  full.title = full.textContent = c.name;
  return card;
}

function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

function buildCards() {
  const now = new Date();
  renderedDay = D.dateKey(now);
  $('today').dateTime = renderedDay;
  $('today').textContent = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' });
  const comps = D.competitionsFor(settings);
  entries = D.topUpcoming(comps, now, comps.length).map(({ c, v }) => {
    const card = createCard(c, v, now);
    const keywords = [c.short, c.name, c.id, ...(D.ALIASES[c.id] || [])].map(normalize);
    return { c, v, card, toggle: card.querySelector('.switch'), keywords, due: D.dueWithin(v, now) };
  });
  $list.replaceChildren(...entries.map(e => e.card));
  applyFilters();
}

function applyFilters() {
  const query = normalize($query.value);
  const counts = Object.fromEntries(Array.from(filterButtons, b => [b.dataset.filter, 0]));
  for (const { c, v, card, toggle, keywords, due } of entries) {
    const enabled = !settings.disabled[c.id];
    toggle.checked = enabled;
    card.classList.toggle('off', !enabled);
    const match = !query || keywords.some(s => s.includes(query));
    const states = {
      all: true, open: v.status === 'open', due,
      soon: v.status === 'upcoming' && v.daysTo <= 60,
      upcoming: v.status === 'upcoming' || v.status === 'pending',
      submission: v.status === 'submission', enabled, disabled: !enabled,
    };
    if (match) for (const key in states) if (states[key]) counts[key]++;
    card.hidden = !match || !states[filter];
  }
  for (const button of filterButtons) {
    const key = button.dataset.filter;
    button.setAttribute('aria-pressed', String(filter === key));
    button.querySelector('span, strong').textContent = counts[key];
  }
  $('empty').hidden = counts[filter] > 0;
  $('results').textContent = `当前显示 ${counts[filter]} 项赛事`;
}

async function init() {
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
  $list.addEventListener('change', event => {
    const toggle = event.target;
    if (!toggle.matches('.switch')) return;
    const { c } = entries.find(e => e.toggle === toggle);
    const on = toggle.checked;
    save(s => {
      if (on) delete s.disabled[c.id];
      else s.disabled[c.id] = true;
    }, `已${on ? '开启' : '关闭'}「${c.short}」提醒`);
  });

  $query.addEventListener('input', applyFilters);
  for (const button of filterButtons) {
    button.addEventListener('click', () => {
      filter = filter === button.dataset.filter ? 'all' : button.dataset.filter;
      applyFilters();
    });
  }
  $('reset').addEventListener('click', () => {
    filter = 'all';
    $query.value = '';
    applyFilters();
    $query.focus();
  });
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
