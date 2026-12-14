/* 南大保研赛事提醒 v1.5 - 弹窗逻辑（概览统计 / 状态筛选 / 政策 PDF 导入 / 触发动画） */
const D = globalThis.BAOYAN;
const DEFAULT_SETTINGS = { school: 'nju', major: 'ee', leadDays: 14, widget: true, disabled: {}, schools: [] };
let settings = { ...DEFAULT_SETTINGS };
let pending = null;   // 待保存的 PDF 解析结果
let filter = 'all';   // all | open | soon | closed
let lastStats = null; // 上一轮统计值，用于数字滚动
let toastTimer = null;

const $ = id => document.getElementById(id);
const $school = $('school'), $major = $('major'), $lead = $('leadDays'), $widget = $('widget');
const $schoolBadge = $('schoolBadge'), $list = $('list'), $policy = $('policy');
const $stats = $('stats'), $filters = $('filters'), $toast = $('toast');
const $importBtn = $('importBtn'), $delSchool = $('delSchool'), $pdfFile = $('pdfFile');
const $panel = $('importPanel'), $ipFile = $('ipFile'), $name = $('schoolName'), $preview = $('pdfPreview');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

if (globalThis.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('vendor/pdf.worker.min.js');
}

/* ---------- 动画小工具 ---------- */
function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

function countUp(el, to, from) {
  const start = Number.isFinite(from) ? from : 0;
  if (reduceMotion || start === to) { el.textContent = to; return; }
  const dur = 620, t0 = performance.now();
  const step = t => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = Math.round(start + (to - start) * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function toast(msg) {
  $toast.textContent = msg;
  replay($toast, 'show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $toast.classList.remove('show'), 1700);
}

/* ---------- 学校 ---------- */
function currentSchool() {
  return (settings.schools || []).find(s => s.id === settings.school) || null;
}

function rebuildSchoolOptions() {
  const keep = settings.school;
  $school.innerHTML = '<option value="nju">南京大学</option><option value="other">其他高校（通用）</option>';
  for (const s of settings.schools || []) {
    const o = document.createElement('option');
    o.value = s.id; o.textContent = s.name + '（已导入）';
    $school.appendChild(o);
  }
  $school.value = keep;
  if (!$school.value) { settings.school = 'other'; $school.value = 'other'; }
}

function init() {
  for (const m of D.MAJORS) {
    const o = document.createElement('option');
    o.value = m.id; o.textContent = m.name;
    $major.appendChild(o);
  }
  chrome.storage.local.get('settings').then(({ settings: s }) => {
    settings = Object.assign({}, DEFAULT_SETTINGS, s || {});
    rebuildSchoolOptions();
    $major.value = settings.major;
    $lead.value = String(settings.leadDays);
    $widget.checked = settings.widget !== false;
    render();
  });

  $school.addEventListener('change', () => { save(); replay($schoolBadge, 'flash'); });
  $major.addEventListener('change', () => { save(); replay($schoolBadge, 'flash'); });
  $lead.addEventListener('change', save);
  $widget.addEventListener('change', save);

  $importBtn.addEventListener('click', () => $pdfFile.click());
  $pdfFile.addEventListener('change', onPdfPicked);
  $('ipSave').addEventListener('click', saveImport);
  $('ipCancel').addEventListener('click', cancelImport);
  $delSchool.addEventListener('click', () => {
    settings.schools = (settings.schools || []).filter(s => s.id !== settings.school);
    settings.school = 'other';
    rebuildSchoolOptions();
    save();
    toast('已删除该校政策，回到通用模式');
  });

  $filters.addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    filter = chip.dataset.f;
    render();
  });
}

/* ---------- PDF 导入 ---------- */
async function onPdfPicked() {
  const file = $pdfFile.files && $pdfFile.files[0];
  if (!file) return;
  $ipFile.textContent = file.name + '（解析中…）';
  $panel.hidden = false;
  $preview.classList.add('loading');
  try {
    const buf = await file.arrayBuffer();
    const doc = await pdfjsLib.getDocument({
      data: new Uint8Array(buf),
      cMapUrl: chrome.runtime.getURL('vendor/cmaps/'),
      cMapPacked: true,
    }).promise;
    let text = '';
    for (let i = 1; i <= doc.numPages; i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      text += tc.items.map(it => it.str).join('') + '\n';
    }
    const { summary, matches } = extractPolicy(text);
    pending = { text, summary, matches, fileName: file.name };
    $ipFile.textContent = file.name + `（${doc.numPages} 页）`;
    $name.value = guessSchoolName(text, file.name);
    const matchedNames = D.COMPETITIONS.filter(c => matches.includes(c.id)).map(c => c.short);
    $preview.classList.remove('loading');
    $preview.textContent =
      (summary.length ? summary.join('\n') : '（未提取到明显的加分条款，请核对 PDF 是否为扫描件）') +
      '\n\n识别到认定赛事：' + (matchedNames.join('、') || '无');
  } catch (e) {
    pending = null;
    $ipFile.textContent = file.name;
    $preview.classList.remove('loading');
    $preview.textContent = '解析失败：' + e.message + '\n扫描件（图片型 PDF）暂不支持，请换文字版 PDF。';
  }
}

function guessSchoolName(text, fileName) {
  const m = text.match(/([\u4e00-\u9fa5]{2,12}(?:大学|学院))/);
  return m ? m[1] : fileName.replace(/\.pdf$/i, '');
}

/* 句子级匹配：含否定词（不在/不予/除外…）的句子不计入认定 */
function extractPolicy(text) {
  const sentences = text.split(/[\n。；;]/).map(s => s.trim()).filter(s => s.length > 3);
  const summary = sentences
    .filter(s => /加分|不超过|认定|竞赛|大赛|一等奖|金奖|推免|免试/.test(s))
    .slice(0, 8).map(s => (s.length > 90 ? s.slice(0, 90) + '…' : s));
  const okSentences = sentences.filter(s => !/不在|不予|不认定|除外|不含|不计/.test(s));
  const matches = D.COMPETITIONS
    .filter(c => (D.ALIASES[c.id] || []).some(a => okSentences.some(s => s.includes(a))))
    .map(c => c.id);
  return { summary, matches };
}

function saveImport() {
  if (!pending) { cancelImport(); return; }
  const name = ($name.value || '').trim() || pending.fileName.replace(/\.pdf$/i, '');
  const school = {
    id: 'sch-' + Date.now(), name,
    text: pending.text, summary: pending.summary, matches: pending.matches,
    fileName: pending.fileName, addedAt: Date.now(),
  };
  settings.schools = [...(settings.schools || []), school];
  settings.school = school.id;
  pending = null;
  $panel.hidden = true;
  $pdfFile.value = '';
  rebuildSchoolOptions();
  save();
  replay($schoolBadge, 'flash');
  toast(`已导入「${name}」政策，识别 ${school.matches.length} 项赛事`);
}

function cancelImport() {
  pending = null;
  $panel.hidden = true;
  $pdfFile.value = '';
}

/* ---------- 保存 ---------- */
function save() {
  settings.school = $school.value;
  settings.major = $major.value;
  settings.leadDays = Number($lead.value);
  settings.widget = $widget.checked;
  chrome.storage.local.set({ settings }).then(() => {
    chrome.runtime.sendMessage({ type: 'recheck' }).catch(() => {});
    render();
  });
}

/* ---------- 渲染：政策栏 ---------- */
function renderPolicy() {
  const cur = currentSchool();
  $delSchool.hidden = !cur;
  if (settings.school === 'nju') {
    $schoolBadge.textContent = '南京大学 · 推免加分赛事日历';
    $policy.innerHTML =
      `依据 <a href="${D.POLICY.school.url}" target="_blank">校推免加分办法</a>：` +
      `加分总额≤0.3，同类成果原则上只取一项。各学院另有补充认定赛事` +
      `（<a href="${D.POLICY.ese.url}" target="_blank">电子</a> · ` +
      `<a href="${D.POLICY.soft.url}" target="_blank">软件</a> · ` +
      `<a href="${D.POLICY.law.url}" target="_blank">法学院</a>细则），` +
      `标注「未列明」的赛事以本学院当年细则为准。`;
  } else if (cur) {
    $schoolBadge.textContent = cur.name + ' · 已导入政策';
    $policy.innerHTML =
      `<b>${cur.name}</b>（来源：${cur.fileName}）：` +
      (cur.summary.length ? cur.summary.join('；') : '未提取到加分条款，请查看原文。') +
      `　识别认定赛事 <b>${cur.matches.length}</b> 项，见卡片「本校认定」标签。` +
      `<details><summary>查看政策原文</summary><pre></pre></details>`;
    $policy.querySelector('pre').textContent = cur.text;
  } else {
    $schoolBadge.textContent = '通用模式 · 赛事时间全国适用';
    $policy.innerHTML =
      '赛事时间为全国性安排，适用于各高校；可点右上「＋ 导入政策PDF」录入本校推免加分办法，' +
      '自动识别认定赛事。加分与认定以<b>本校及本院系当年推免细则</b>为准。';
  }
  $policy.querySelectorAll('a').forEach(a =>
    a.addEventListener('click', e => { e.preventDefault(); chrome.tabs.create({ url: a.href }); }));
}

/* ---------- 渲染：概览与筛选 ---------- */
function renderStats(views, comps, now) {
  const open = views.filter(x => x.v.status === 'open').length;
  const urgent = views.filter(x => x.v.regEnd && x.v.regEnd >= now && D.daysUntil(x.v.regEnd, now) <= 30).length;
  const soon = views.filter(x => x.v.status === 'upcoming' && x.v.daysTo <= 60).length;
  const on = comps.filter(c => !settings.disabled[c.id]).length;
  const tiles = [
    { k: 'open', label: '报名进行中', value: open, tone: 'var(--open)' },
    { k: 'urgent', label: '30天内截止', value: urgent, tone: 'var(--urgent)' },
    { k: 'soon', label: '60天内开始', value: soon, tone: 'var(--soon)' },
    { k: 'on', label: '已开启提醒', value: on, tone: 'var(--pri)' },
  ];
  $stats.innerHTML = tiles.map((t, i) =>
    `<div class="stat" style="--i:${i};--tone:${t.tone}"><b data-k="${t.k}" data-count="${t.value}">${t.value}</b><span>${t.label}</span></div>`
  ).join('');
  $stats.querySelectorAll('b').forEach(b => {
    const k = b.dataset.k;
    countUp(b, Number(b.dataset.count), lastStats ? lastStats[k] : 0);
  });
  lastStats = { open, urgent, soon, on };
}

function renderFilters(views) {
  const count = {
    all: views.length,
    open: views.filter(x => x.v.status === 'open').length,
    soon: views.filter(x => x.v.status === 'upcoming' || x.v.status === 'pending').length,
    closed: views.filter(x => x.v.status === 'closed').length,
  };
  const defs = [
    ['all', '全部'], ['open', '报名中'], ['soon', '即将开始'], ['closed', '已截止'],
  ];
  $filters.innerHTML = defs.map(([k, label]) =>
    `<button class="chip${filter === k ? ' on' : ''}" data-f="${k}">${label}<i>${count[k]}</i></button>`
  ).join('');
}

/* ---------- 渲染：卡片 ---------- */
function bonusTag(comp) {
  const cur = currentSchool();
  if (cur) {
    return cur.matches.includes(comp.id)
      ? '<span class="tag custom">本校认定</span>'
      : '<span class="tag none">未列明</span>';
  }
  if (settings.school !== 'nju') return '<span class="tag none">以本校细则为准</span>';
  const t = comp.bonus.tag;
  const cls = t === '未列明' ? 'none' : (t === '校级重大赛事' ? 'school' : '');
  return `<span class="tag ${cls}">${t}</span>`;
}

function statusPill(v) {
  if (v.status === 'open') {
    const urgent = v.daysTo <= 7;
    return `<span class="pill ${urgent ? 'urgent' : 'open'}">报名进行中 · 剩 ${v.daysTo} 天</span>`;
  }
  if (v.status === 'upcoming') return `<span class="pill soon">${v.daysTo} 天后开始报名</span>`;
  if (v.status === 'pending') {
    const urgent = v.daysTo <= 14;
    return `<span class="pill ${urgent ? 'urgent' : 'soon'}">距报名截止 ${v.daysTo} 天</span>`;
  }
  return '<span class="pill closed">本届已截止</span>';
}

function countdownChip(v) {
  if (v.status === 'closed' || v.daysTo == null) return '';
  const unit = v.status === 'upcoming' ? '天后开始' : '天后截止';
  return `<span class="cd"><b data-count="${v.daysTo}">${v.daysTo}</b><em>${unit}</em></span>`;
}

function windowText(v) {
  const est = v.estimated ? '预计 ' : '';
  if (v.regStart && v.regEnd) return `${est}<b>${D.fmtDate(v.regStart)} – ${D.fmtDate(v.regEnd)}</b> 报名`;
  if (v.regEnd) return `${est}<b>${D.fmtDate(v.regEnd)}</b> 报名截止`;
  return '';
}

function progressBar(v, now) {
  if (v.status !== 'open' || !v.regStart || !v.regEnd) return '';
  const pct = Math.min(100, Math.max(2, Math.round((now - v.regStart) / (v.regEnd - v.regStart) * 100)));
  return `<div class="bar"><i style="--p:${pct}%"></i></div><div class="bar-note">报名窗口已过 ${pct}%</div>`;
}

function render() {
  renderPolicy();
  const now = new Date();
  const comps = D.COMPETITIONS.filter(c => c.majors.includes(settings.major));
  const views = comps.map(c => ({ c, v: D.getSchedule(c, now) })).filter(x => x.v);
  const rank = s => (s === 'open' ? 0 : (s === 'upcoming' || s === 'pending') ? 1 : 2);
  views.sort((a, b) => {
    const r = rank(a.v.status) - rank(b.v.status);
    if (r !== 0) return r;
    const ta = a.v.target ? a.v.target.getTime() : (a.v.regEnd ? a.v.regEnd.getTime() : Infinity);
    const tb = b.v.target ? b.v.target.getTime() : (b.v.regEnd ? b.v.regEnd.getTime() : Infinity);
    return ta - tb;
  });

  renderStats(views, comps, now);
  renderFilters(views);

  const shown = views.filter(({ v }) => {
    if (filter === 'open') return v.status === 'open';
    if (filter === 'soon') return v.status === 'upcoming' || v.status === 'pending';
    if (filter === 'closed') return v.status === 'closed';
    return true;
  });

  $list.innerHTML = '';
  if (!shown.length) { $list.innerHTML = '<div class="empty">该筛选下暂无赛事</div>'; return; }

  shown.forEach(({ c, v }, i) => {
    const off = !!settings.disabled[c.id];
    const urgent = v.status !== 'closed' && v.daysTo != null && v.daysTo <= 7;
    const card = document.createElement('div');
    card.className = 'card' + (off ? ' off' : '') + (urgent ? ' urgent' : '');
    card.dataset.status = v.status;
    card.style.setProperty('--i', Math.min(i, 12));

    const histHtml = (c.history || []).map(h => {
      const parts = [];
      if (h.regStart || h.regEnd) parts.push(`报名：${h.regStart ? h.regStart + ' 起' : ''}${h.regEnd ? '，' + h.regEnd + ' 截止' : ''}${h.approx ? '（约）' : ''}`);
      if (h.submission) parts.push(`材料/作品提交：${h.submission}`);
      if (h.eventStart) parts.push(`比赛：${h.eventStart}${h.eventEnd ? ' – ' + h.eventEnd : ''}`);
      if (h.eventText) parts.push(h.eventText);
      return `<div class="hist"><b>${h.label || h.year + '年'}</b>：${parts.join('；')}</div>`;
    }).join('');
    const srcHtml = (c.sources || []).map((u, k) => `<a href="${u}" target="_blank" class="src">来源${k + 1}</a>`).join('');

    card.innerHTML = `
      <i class="accent"></i>
      <div class="row1">
        <span class="name" title="点击打开赛事官网">${c.short}</span>
        ${countdownChip(v)}
        ${bonusTag(c)}
        <label class="switch" title="开启/关闭该赛事提醒"><input type="checkbox" ${off ? '' : 'checked'}></label>
      </div>
      <div class="line">${statusPill(v)} ${windowText(v)}</div>
      ${progressBar(v, now)}
      ${v.submission ? `<div class="line">材料/作品提交截止：${v.estimated ? '预计 ' : ''}<b>${D.fmtDate(v.submission)}</b></div>` : ''}
      ${v.eventText ? `<div class="line">${v.eventText}</div>` : ''}
      <div class="meta">${c.name} · ${v.label} · ${D.confidenceLabel(c.confidence)}</div>
      <div class="links"><a href="${c.website}" target="_blank" class="site">官网</a>${srcHtml}</div>
      <details class="hist-box">
        <summary>往年时间与说明</summary>
        ${histHtml || '<div class="hist">暂无往年确切时间，按规律粗略估计。</div>'}
        <div class="note">加分：${c.bonus.detail}</div>
        <div class="note">${c.note || ''}</div>
      </details>`;

    card.querySelector('.name').addEventListener('click', () => chrome.tabs.create({ url: c.website }));
    card.querySelector('.switch input').addEventListener('change', e => {
      if (e.target.checked) delete settings.disabled[c.id];
      else settings.disabled[c.id] = true;
      chrome.storage.local.set({ settings }).then(() => {
        chrome.runtime.sendMessage({ type: 'recheck' }).catch(() => {});
        toast(e.target.checked ? `已开启「${c.short}」提醒` : `已关闭「${c.short}」提醒`);
        render();
      });
    });
    card.querySelectorAll('a').forEach(a =>
      a.addEventListener('click', e => { e.preventDefault(); chrome.tabs.create({ url: a.href }); }));
    $list.appendChild(card);
  });

  // 卡片内倒计时数字滚动
  $list.querySelectorAll('.cd b').forEach(b => countUp(b, Number(b.dataset.count), 0));
}

/* 悬浮窗等其他页面修改设置时实时同步 */
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) {
    settings = Object.assign({}, DEFAULT_SETTINGS, changes.settings.newValue || {});
    rebuildSchoolOptions();
    $major.value = settings.major;
    $lead.value = String(settings.leadDays);
    $widget.checked = settings.widget !== false;
    render();
  }
});

init();

/* 视口过窄时给出提示（多见于浏览器页面缩放被调大） */
(function watchNarrow() {
  const hint = document.getElementById('narrowHint');
  if (!hint) return;
  const check = () => { hint.hidden = window.innerWidth >= 300; };
  window.addEventListener('resize', check);
  check();
})();