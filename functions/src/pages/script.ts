/**
 * The only script of the pages. They also work without it: the elements it brings to life are hidden until then. The
 * amounts for all servings come from the server, so that they are the same as in the app.
 */
export const script = `
(function () {
  var one = function (id) { return document.getElementById(id); };
  var recipe = one('recipe');
  if (!recipe) return;

  var servings = one('servings');
  if (servings) {
    var min = 1;
    var max = Number(servings.dataset.max);
    var shown = Number(servings.dataset.base);
    var output = servings.querySelector('output');
    var buttons = servings.querySelectorAll('button');
    var update = function (next) {
      shown = Math.min(max, Math.max(min, next));
      output.textContent = shown;
      buttons[0].disabled = shown <= min;
      buttons[1].disabled = shown >= max;
      recipe.querySelectorAll('[data-amounts]').forEach(function (element) {
        element.textContent = JSON.parse(element.dataset.amounts)[shown - min];
      });
    };
    buttons[0].onclick = function () { update(shown - 1); };
    buttons[1].onclick = function () { update(shown + 1); };
    buttons.forEach(function (button) { button.hidden = false; });
    update(shown);
  }

  var copy = one('copy');
  if (copy && navigator.clipboard) {
    var label = copy.textContent;
    copy.hidden = false;
    copy.onclick = function () {
      var lines = Array.prototype.map.call(recipe.querySelectorAll('.ingredients label > span'), function (line) {
        return line.textContent.trim().replace(/\\s+/g, ' ');
      });
      navigator.clipboard.writeText(lines.join('\\n')).then(function () {
        copy.textContent = copy.dataset.done;
        setTimeout(function () { copy.textContent = label; }, 2000);
      });
    };
  }

  // Only Android has an app to choose. Everyone else goes straight to the web app.
  var dialog = one('choice');
  var save = one('save');
  if (dialog && dialog.showModal && /Android/.test(navigator.userAgent)) {
    // Built-in browsers of other apps cannot open an app, but they can open its page in the store.
    if (!/; wv\\)/.test(navigator.userAgent)) one('app').href = one('app').dataset.intent;
    save.onclick = function (event) {
      event.preventDefault();
      dialog.showModal();
    };
    dialog.onclick = function (event) {
      if (event.target === dialog) dialog.close();
    };
    one('later').onclick = function () { dialog.close(); };
  }

  // Nobody wants to unlock a phone with dough on their hands.
  var stayAwake = function () {
    if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(function () {});
  };
  document.addEventListener('visibilitychange', stayAwake);
  stayAwake();
})();
`;
