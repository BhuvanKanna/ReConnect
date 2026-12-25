// The home page loads three of the app's scripts for its demo (js/guides.js, js/moveart.js, js/movedemo.js).
// They expect the app's shared namespace and its escape helper, so this sets up just those first.
(() => {
  const RC = (window.RC = window.RC || {});
  RC.esc = RC.esc || ((s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]));
})();
