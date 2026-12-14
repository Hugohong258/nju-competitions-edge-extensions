/* 本地政策导入。只在用户选择文件后才加载 PDF.js。 */
(() => {
  const D = globalThis.BAOYAN;
  const normalize = text => text.normalize('NFKC').toUpperCase().replace(/\s+/g, '');

  function guessSchoolName(text, fileName) {
    const title = text.split('\n').slice(0, 8).join(' ').replace(/\s+/g, '');
    const match = title.match(/([\u4e00-\u9fff]{2,12}?(?:大学|学院))/);
    return match ? match[1] : fileName.replace(/\.pdf$/i, '');
  }

  function extractPolicy(text) {
    const sentences = text.split(/[\n。；;]/).map(s => s.trim()).filter(Boolean);
    const summary = sentences
      .filter(s => /加分|不超过|认定|竞赛|大赛|一等奖|金奖|推免|免试/.test(s))
      .slice(0, 8).map(s => s.length > 90 ? s.slice(0, 90) + '…' : s);
    const positive = sentences.map(normalize)
      .filter(s => !/不在|不予|不认定|不纳入|不包括|不作为|不加分|除外|不含|不计|取消认定/.test(s));
    const matches = D.COMPETITIONS.filter(c => {
      if (c.school) return false;
      // 美赛名称也含“数学建模”，CUMCM 也含 MCM，两者分别判断。
      if (c.id === 'cumcm') {
        return positive.some(s => /数学建模|CUMCM|数模国赛/.test(s.replace(/美国(?:大学生)?数学建模/g, '')));
      }
      if (c.id === 'mcm') return positive.some(s => /美国(?:大学生)?数学建模|美赛|\b(?:MCM|ICM)\b/.test(s));
      const aliases = (D.ALIASES[c.id] || []).map(normalize);
      return positive.some(s => aliases.some(alias => s.includes(alias)));
    }).map(c => c.id);
    return { summary, matches };
  }

  async function readPdf(file, signal, onProgress) {
    const [pdf, buffer] = await Promise.all([import('./vendor/pdf.min.js'), file.arrayBuffer()]);
    signal.throwIfAborted();
    pdf.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('vendor/pdf.worker.min.js');
    const task = pdf.getDocument({
      data: new Uint8Array(buffer),
      cMapUrl: chrome.runtime.getURL('vendor/cmaps/'),
      cMapPacked: true, useWasm: false,
    });
    const stop = () => task.destroy().catch(() => {});
    signal.addEventListener('abort', stop, { once: true });
    try {
      const doc = await task.promise;
      const pages = [];
      for (let i = 1; i <= doc.numPages; i++) {
        signal.throwIfAborted();
        onProgress(i, doc.numPages);
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        pages.push(content.items.map(item => (item.str || '') + (item.hasEOL ? '\n' : '')).join(''));
        page.cleanup();
      }
      const text = pages.join('\n').trim();
      if (!text) throw new Error('没有读到文字。扫描件请先做文字识别，再导入文字版 PDF。');
      return { text, ...extractPolicy(text), fileName: file.name, pages: doc.numPages };
    } finally {
      signal.removeEventListener('abort', stop);
      if (!signal.aborted) await task.destroy();
    }
  }

  globalThis.BAOYAN_POLICY = { guessSchoolName, extractPolicy, readPdf };
})();
