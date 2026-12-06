import { showConnectionStatus } from './realtime.js';

const board = document.querySelector('.scoreboard');
const list = document.querySelector('#leaderboard');
const template = document.querySelector('#job-template');
const empty = document.querySelector('#overlay-empty');
const jobGroups = document.querySelector('#overlay-job-groups');
const groupRows = [...jobGroups.querySelectorAll('[data-job-group]')];
const categoryMarks = { 전사: '⚔︎', 마법사: '✦', 궁수: '➶', 도적: '', 해적: '⚓︎' };
const phases = { ready: '대기 중', open: '투표 진행 중', closed: '투표 마감' };
const number = new Intl.NumberFormat('ko-KR');
const percent = new Intl.NumberFormat('ko-KR', { style: 'percent', maximumFractionDigits: 1 });
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const rows = new Map();
let revision = -1;

function createRow(job) {
  const row = template.content.firstElementChild.cloneNode(true);
  const labels = Object.fromEntries(
    [...row.querySelectorAll('span, strong, .vote-fill')].map((element) => [element.classList[0], element]),
  );
  const mark = labels['job-icon'];
  mark.textContent = categoryMarks[job.category] ?? job.category;
  mark.setAttribute('aria-label', job.category);
  mark.title = job.category;
  return { row, labels, animation: null, highlight: null, movementTimer: null, rank: null, votes: null };
}

function render(state) {
  if (state.revision < revision) return;
  const updating = revision >= 0;
  revision = state.revision;

  const positions = reducedMotion.matches ? new Map() : new Map(
    [...rows].map(([id, { row }]) => [id, row.getBoundingClientRect().top]),
  );
  board.style.setProperty('--board-width', state.overlay.width + 'px');
  board.style.setProperty('--board-font', state.overlay.fontSize + 'px');
  const phase = document.querySelector('#overlay-phase');
  phase.textContent = phases[state.phase];
  phase.dataset.phase = state.phase;
  document.querySelector('#overlay-total').textContent = number.format(state.totalVotes) + '표';
  empty.hidden = state.jobs.length > 0;
  empty.textContent = state.overlay.onlyVoted ? '아직 표시할 득표가 없습니다.' : '투표 대상 직업이 없습니다.';

  for (const row of groupRows) {
    const names = state.jobGroups?.[row.dataset.jobGroup] ?? [];
    const caption = names.join(', ');
    const list = row.querySelector('dd');
    if (list.textContent !== caption) list.textContent = caption;
    row.hidden = names.length === 0;
  }
  jobGroups.hidden = groupRows.every((row) => row.hidden);

  const visible = new Set(state.jobs.map(({ id }) => id));
  for (const [id, entry] of rows) {
    if (visible.has(id)) continue;
    clearTimeout(entry.movementTimer);
    entry.row.remove();
    rows.delete(id);
  }

  for (const [index, job] of state.jobs.entries()) {
    let entry = rows.get(job.id);
    if (!entry) {
      entry = createRow(job);
      rows.set(job.id, entry);
    }
    const { row, labels } = entry;
    row.dataset.job = job.id;
    row.dataset.category = job.category;
    row.classList.toggle('leader', job.rank === 1 && job.votes > 0);
    labels['score-rank'].textContent = job.rank;
    labels['score-rank'].setAttribute('aria-label', job.rank + '위');
    const movement = labels['score-movement'];
    if (updating && entry.rank !== null && entry.rank !== job.rank) {
      const difference = entry.rank - job.rank;
      movement.textContent = (difference > 0 ? '↑' : '↓') + Math.abs(difference);
      movement.setAttribute('aria-label', Math.abs(difference) + (difference > 0 ? '계단 상승' : '계단 하락'));
      movement.dataset.direction = difference > 0 ? 'up' : 'down';
      movement.hidden = false;
      clearTimeout(entry.movementTimer);
      entry.movementTimer = setTimeout(() => { movement.hidden = true; }, 2600);
    }
    if (updating && !reducedMotion.matches && typeof row.animate === 'function' &&
        (entry.votes !== null ? entry.votes !== job.votes : job.votes > 0)) {
      entry.highlight?.cancel();
      entry.highlight = row.animate(
        [{ boxShadow: 'inset 0 0 0 1px var(--job-accent)' }, { boxShadow: 'inset 0 0 0 1px transparent' }],
        { duration: 660, easing: 'ease-out' },
      );
    }
    entry.rank = job.rank;
    entry.votes = job.votes;
    labels['score-name'].textContent = job.name;
    labels['score-cheese'].textContent = number.format(job.cheese) + ' 치즈';
    labels['score-votes'].textContent = number.format(job.votes) + '표';
    labels['score-share'].textContent = percent.format(job.share);
    labels['vote-fill'].style.setProperty('--share', job.share);
    if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
    entry.animation?.cancel();
  }

  if (reducedMotion.matches || typeof list.animate !== 'function') return;
  const moves = state.jobs.map(({ id }) => {
    const entry = rows.get(id);
    return { entry, distance: positions.get(id) - entry.row.getBoundingClientRect().top };
  });
  for (const { entry, distance } of moves) {
    if (distance) entry.animation = entry.row.animate(
      [{ transform: `translateY(${distance}px)` }, { transform: 'translateY(0)' }],
      { duration: 360, easing: 'cubic-bezier(.2,.75,.25,1)' },
    );
  }
}

showConnectionStatus(document.querySelector('[data-connection]'), (socket) => {
  socket.on('connect', () => {
    revision = -1;
    socket.emit('overlay:subscribe');
  });
  socket.on('overlay:state', render);
});
