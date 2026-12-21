const filterButtons = [...document.querySelectorAll('[data-filter]')];
const search = document.querySelector('#project-search');

if (search && filterButtons.length) {
  const rows = [...document.querySelectorAll('[data-project]')];
  const resultCount = document.querySelector('#result-count');
  const emptyState = document.querySelector('#empty-state');
  const archive = document.querySelector('#archive-list');
  const viewButtons = [...document.querySelectorAll('[data-view]')];
  const sort = document.querySelector('#project-sort');
  const selects = {
    category: document.querySelector('#project-category'),
    release: document.querySelector('#project-release'),
  };
  const params = new URLSearchParams(location.search);
  let format = params.get('format') || 'all';
  let view = params.get('view') === 'list' ? 'list' : 'grid';
  if (!filterButtons.some(button => button.dataset.filter === format)) format = 'all';
  for (const [key, select] of Object.entries(selects)) {
    select.value = params.get(key) || 'all';
    if (!select.value) select.value = 'all';
  }
  search.value = params.get('q') || '';
  sort.value = params.get('sort') || 'recommended';
  if (!sort.value) sort.value = 'recommended';

  function sortProjects() {
    const compare = {
      recommended: () => 0,
      updated: (a, b) => b.dataset.updated.localeCompare(a.dataset.updated),
      release: (a, b) => Number(a.dataset.releaseRank) - Number(b.dataset.releaseRank),
      name: (a, b) => a.dataset.name.localeCompare(b.dataset.name, 'zh-CN'),
    }[sort.value];
    const ordered = [...rows].sort((a, b) => compare(a, b) || Number(a.dataset.rank) - Number(b.dataset.rank));
    archive.append(...ordered);
  }

  function update(syncUrl = false) {
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const filters = { format, category: selects.category.value, release: selects.release.value };
    let visibleCount = 0;
    for (const row of rows) {
      const matchesFilters = Object.entries(filters).every(([key, value]) => value === 'all' || row.dataset[key] === value);
      const matchesSearch = terms.every(term => row.dataset.search.toLocaleLowerCase().includes(term));
      row.hidden = !(matchesFilters && matchesSearch);
      if (!row.hidden) visibleCount += 1;
    }
    filterButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === format)));
    viewButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
    archive.classList.toggle('is-grid', view === 'grid');
    resultCount.textContent = `共 ${visibleCount} 个项目`;
    emptyState.hidden = visibleCount > 0;
    if (syncUrl) {
      const url = new URL(location.href);
      for (const [key, value] of Object.entries(filters)) {
        if (value === 'all') url.searchParams.delete(key);
        else url.searchParams.set(key, value);
      }
      if (terms.length) url.searchParams.set('q', search.value.trim());
      else url.searchParams.delete('q');
      if (view === 'grid') url.searchParams.delete('view');
      else url.searchParams.set('view', view);
      if (sort.value === 'recommended') url.searchParams.delete('sort');
      else url.searchParams.set('sort', sort.value);
      history.replaceState(null, '', url);
    }
  }

  filterButtons.forEach(button => button.addEventListener('click', () => {
    format = button.dataset.filter;
    update(true);
  }));
  Object.values(selects).forEach(select => select.addEventListener('change', () => update(true)));
  search.addEventListener('input', () => update(true));
  viewButtons.forEach(button => button.addEventListener('click', () => {
    view = button.dataset.view;
    update(true);
  }));
  sort.addEventListener('change', () => {
    sortProjects();
    update(true);
  });
  document.querySelector('#reset-filters').addEventListener('click', () => {
    format = 'all';
    Object.values(selects).forEach(select => { select.value = 'all'; });
    search.value = '';
    update(true);
    filterButtons[0].focus();
  });
  sortProjects();
  update();
}

document.querySelectorAll('[data-copy]').forEach(button => {
  button.addEventListener('click', async () => {
    const status = document.querySelector('.copy-status');
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      status.textContent = '邮箱已复制';
      button.textContent = '已复制';
    } catch {
      status.textContent = '请选中上方邮箱地址并手动复制。';
    }
  });
});

document.querySelectorAll('[data-miniapp-scan]').forEach(control => {
  const trigger = control.querySelector('.scan-trigger');
  const panel = control.querySelector('.scan-popover');
  let pinned = false;

  function open() {
    panel.hidden = false;
    const triggerBounds = trigger.getBoundingClientRect();
    const headerBottom = document.querySelector('.header')?.getBoundingClientRect().bottom || 0;
    const above = triggerBounds.top - Math.max(0, headerBottom) - 12;
    const below = innerHeight - triggerBounds.bottom - 12;
    panel.classList.toggle('is-below', above < panel.offsetHeight && below > above);
    panel.style.setProperty('--scan-offset', '0px');
    const bounds = panel.getBoundingClientRect();
    const offset = Math.max(0, 12 - bounds.left) + Math.min(0, innerWidth - 12 - bounds.right);
    panel.style.setProperty('--scan-offset', `${offset}px`);
    trigger.setAttribute('aria-expanded', 'true');
  }

  function close() {
    panel.hidden = true;
    pinned = false;
    trigger.setAttribute('aria-expanded', 'false');
  }

  control.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse' || event.pointerType === 'pen') open();
  });
  control.addEventListener('pointerleave', () => {
    if (!pinned && !panel.contains(document.activeElement)) close();
  });
  trigger.addEventListener('click', () => {
    if (pinned) close();
    else {
      pinned = true;
      open();
    }
  });
  control.addEventListener('focusout', event => {
    if (!control.contains(event.relatedTarget) && !control.matches(':hover')) close();
  });
  document.addEventListener('pointerdown', event => {
    if (!control.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      if (control.contains(document.activeElement)) trigger.focus();
      close();
    }
  });
});
