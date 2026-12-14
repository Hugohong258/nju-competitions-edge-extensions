/* 真实弹窗里，Chrome 按内容的"首选宽度"决定窗口大小；若根元素用 100% / 100vw，
   宽度与视口互相依赖，测量时视口很小，弹窗就会塌缩成一条窄竖条。
   所以在首帧前先判定模式：弹窗 → 固定宽度；标签页 → 铺满。

   注意：MV3 禁止扩展页内联脚本（script-src 'self'），因此单独成文件并在 <head> 中同步加载。 */
(function () {
  var root = document.documentElement, isPopup = true;
  try {
    var views = chrome.extension && chrome.extension.getViews && chrome.extension.getViews({ type: 'popup' });
    if (views && typeof views.length === 'number') isPopup = Array.prototype.indexOf.call(views, window) !== -1;
  } catch (e) { /* API 不可用时按弹窗处理，避免塌缩 */ }
  if (/[?&]mode=tab\b/.test(location.search)) isPopup = false;
  if (/[?&]mode=popup\b/.test(location.search)) isPopup = true;
  root.classList.add(isPopup ? 'is-popup' : 'is-tab');
  if (isPopup) {
    var w = 720;
    try { w = Math.max(300, Math.min(720, ((window.screen && screen.availWidth) || 760) - 30)); } catch (e) {}
    root.style.setProperty('--popup-w', w + 'px');
  }
})();
