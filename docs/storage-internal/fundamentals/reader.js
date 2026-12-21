(function () {
  var lists = Array.prototype.slice.call(document.querySelectorAll('[role="tablist"]'));

  lists.forEach(function (list) {
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    var panels = tabs.map(function (tab) {
      return document.getElementById(tab.getAttribute('aria-controls'));
    });
    var usesHash = list.hasAttribute('data-hash');

    function select(tab, moveFocus) {
      tabs.forEach(function (t, i) {
        var active = t === tab;
        t.setAttribute('aria-selected', active ? 'true' : 'false');
        t.tabIndex = active ? 0 : -1;
        panels[i].hidden = !active;
      });
      if (moveFocus) tab.focus();
      if (usesHash) {
        history.replaceState(null, '', '#' + tab.id.replace(/^tab-/, ''));
      }
    }

    function fromHash() {
      var wanted = 'tab-' + location.hash.slice(1);
      var initial = tabs.filter(function (t) { return t.id === wanted; })[0];
      if (initial) select(initial, false);
    }

    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () { select(tab, false); });
      tab.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        if (next !== null) {
          e.preventDefault();
          select(tabs[next], true);
        }
      });
    });

    if (usesHash) {
      fromHash();
      window.addEventListener('hashchange', fromHash);
    }
  });
})();
