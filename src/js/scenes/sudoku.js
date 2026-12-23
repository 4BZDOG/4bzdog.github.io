// Sudoku Print Studio: a worksheet sudoku generated with 180-degree symmetric clue removal
// (every puzzle keeps exactly one solution), then solved cell by cell with its row,
// column and box lit.

import { createScript, el, hashString, mulberry32 } from '../lib.js';

const LEVELS = [
  { name: 'Easy', clues: 40, code: 'E' },
  { name: 'Medium', clues: 33, code: 'M' },
  { name: 'Hard', clues: 28, code: 'H' },
  { name: 'Expert', clues: 25, code: 'X' },
];
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const STATE = ['g', 'p', 'off', 'peer', 'hot'];
const ROW = (i) => (i / 9) | 0;
const COL = (i) => i % 9;
const BOX = (i) => ((i / 27) | 0) * 3 + (((i % 9) / 3) | 0);
const pop = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
const shuffle = (arr, rand) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};
const PEERS = Array.from({ length: 81 }, (_, i) => {
  const out = [];
  for (let j = 0; j < 81; j++) {
    if (j !== i && (ROW(j) === ROW(i) || COL(j) === COL(i) || BOX(j) === BOX(i))) out.push(j);
  }
  return out;
});

/** Digits that could still go in cell i, given the digits already placed in state. */
function options(state, i) {
  const used = new Set();
  PEERS[i].forEach((j) => { if (state[j]) used.add(state[j]); });
  const out = [];
  for (let d = 1; d <= 9; d++) if (!used.has(d)) out.push(d);
  return out;
}

/** A random full grid: backtracking over shuffled digits. */
function randomSolution(rand) {
  const g = new Array(81).fill(0);
  const fill = (i) => {
    if (i === 81) return true;
    for (const d of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rand)) {
      if (PEERS[i].every((j) => g[j] !== d)) {
        g[i] = d;
        if (fill(i + 1)) return true;
        g[i] = 0;
      }
    }
    return false;
  };
  fill(0);
  return g;
}

/** Counts solutions with bitmasks and most-constrained-cell search. Stops at `limit`. */
function countSolutions(puzzle, limit) {
  const rows = new Array(9).fill(0), cols = new Array(9).fill(0), boxes = new Array(9).fill(0);
  const todo = [];
  for (let i = 0; i < 81; i++) {
    const d = puzzle[i];
    if (d) {
      const bit = 1 << d;
      rows[ROW(i)] |= bit; cols[COL(i)] |= bit; boxes[BOX(i)] |= bit;
    } else {
      todo.push(i);
    }
  }
  let count = 0;
  const search = (n) => {
    if (n === 0) { count++; return; }
    let pick = 0, best = 0, fewest = 10;
    for (let k = 0; k < n; k++) {
      const i = todo[k];
      const mask = ~(rows[ROW(i)] | cols[COL(i)] | boxes[BOX(i)]) & 0x3fe;
      const ways = pop(mask);
      if (ways < fewest) { fewest = ways; pick = k; best = mask; if (ways <= 1) break; }
    }
    if (fewest === 0) return;
    [todo[pick], todo[n - 1]] = [todo[n - 1], todo[pick]];
    const i = todo[n - 1], r = ROW(i), c = COL(i), b = BOX(i);
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      if (!(best & bit)) continue;
      rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
      search(n - 1);
      rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
      if (count >= limit) return;
    }
  };
  search(todo.length);
  return count;
}

/** Removes symmetric pairs in random order, keeping a removal only if the puzzle stays unique. */
function makePuzzle(solution, target, rand) {
  const puzzle = solution.slice();
  const removed = [];
  let clues = 81;
  for (const k of shuffle(Array.from({ length: 41 }, (_, n) => n), rand)) {
    if (clues <= target) break;
    const cells = k === 40 ? [40] : [k, 80 - k];
    const saved = cells.map((i) => puzzle[i]);
    cells.forEach((i) => (puzzle[i] = 0));
    if (countSolutions(puzzle, 2) === 1) {
      clues -= cells.length;
      removed.push(...cells);
    } else {
      cells.forEach((i, t) => (puzzle[i] = saved[t]));
    }
  }
  return { puzzle, solution, removed, clues };
}

function generate(level, rand) {
  let best = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const made = makePuzzle(randomSolution(rand), level.clues, rand);
    if (!best || made.clues < best.clues) best = made;
    if (made.clues <= level.clues) break;
  }
  return best;
}

/** The empty cell with the fewest candidates, given the digits placed so far. */
function mostConstrained(board, rand) {
  let pick = -1, fewest = 10;
  for (let i = 0; i < 81; i++) {
    if (board[i]) continue;
    let used = 0;
    for (const j of PEERS[i]) if (board[j]) used |= 1 << board[j];
    const ways = pop(~used & 0x3fe);
    if (ways < fewest || (ways === fewest && rand() < 0.5)) { fewest = ways; pick = i; }
  }
  return pick;
}

const makeId = (level, rand) => {
  let s = '';
  for (let k = 0; k < 4; k++) s += ID_CHARS[Math.floor(rand() * ID_CHARS.length)];
  return `${level.code}-${s}`;
};

export default function sudoku(host, { reduced, seed }) {
  const paper = el('div', 'sd-paper');
  const head = el('div', 'sd-head');
  const titleBox = el('div');
  const title = el('div', 'sd-title', 'Sudoku');
  const sub = el('div', 'sd-sub');
  titleBox.append(title, sub);
  const pill = el('span', 'sd-pill', 'Easy');
  head.append(titleBox, pill);
  const tabs = el('div', 'sd-tabs');
  const tabEls = ['Puzzle', 'Solution', 'Key'].map((t) => {
    const s = el('span', null, t);
    tabs.append(s);
    return s;
  });
  const wrap = el('div', 'sd-wrap');
  const board = el('div', 'sd-board');
  const cells = Array.from({ length: 81 }, (_, i) => {
    const s = el('span', 'sd-cell');
    if (COL(i) % 3 === 2 && COL(i) < 8) s.classList.add('x');
    if (ROW(i) % 3 === 2 && ROW(i) < 8) s.classList.add('y');
    board.append(s);
    return s;
  });
  const note = el('div', 'sd-note');
  const stamp = el('div', 'sd-stamp', '✓ Solved');
  const foot = el('div', 'sd-foot');
  foot.append(note, stamp);
  wrap.append(board);
  paper.append(head, tabs, wrap, foot);
  host.append(paper);

  let hot = -1;
  let no = 1 + Math.floor(Math.random() * 40);
  let turn = 0;

  function setTab(index) {
    tabEls.forEach((t, k) => t.classList.toggle('on', k === index));
  }

  function begin(level, id, number) {
    title.textContent = `Sudoku #${number}`;
    sub.textContent = `Puzzle ID ${id} · Name ____________`;
    pill.textContent = level.name;
    setTab(0);
    stamp.classList.remove('on');
    note.textContent = '';
    board.classList.remove('done', 'gen');
    hot = -1;
    cells.forEach((c) => { c.classList.remove(...STATE); c.textContent = ''; });
  }

  function paint(i, digit, cls) {
    const c = cells[i];
    c.textContent = digit;
    c.classList.remove('off');
    c.classList.add(cls);
  }

  function light(i) {
    if (hot >= 0) {
      cells[hot].classList.remove('hot');
      PEERS[hot].forEach((j) => cells[j].classList.remove('peer'));
    }
    hot = i;
    cells[i].classList.add('hot');
    PEERS[i].forEach((j) => cells[j].classList.add('peer'));
  }

  function unlight() {
    if (hot >= 0) {
      cells[hot].classList.remove('hot');
      PEERS[hot].forEach((j) => cells[j].classList.remove('peer'));
    }
    hot = -1;
  }

  const script = createScript(async ({ sleep }) => {
    for (;;) {
      const level = LEVELS[turn++ % LEVELS.length];
      begin(level, makeId(level, Math.random), no++);
      const { puzzle, solution, removed } = generate(level, Math.random);

      // Generating: digits churn, the solution settles, then the clues fade out.
      note.textContent = 'Building a new puzzle from a full, valid grid.';
      board.classList.add('gen');
      for (let k = 0; k < 6; k++) {
        cells.forEach((c) => (c.textContent = String(1 + Math.floor(Math.random() * 9))));
        await sleep(70);
      }
      board.classList.remove('gen');
      solution.forEach((d, i) => { cells[i].textContent = d; cells[i].classList.add('g'); });
      await sleep(380);
      for (const i of removed) {
        cells[i].classList.add('off');
        cells[i].classList.remove('g');
        await sleep(30);
      }
      await sleep(360);
      removed.forEach((i) => (cells[i].textContent = ''));
      puzzle.forEach((d, i) => { if (d) cells[i].classList.add('g'); });
      note.textContent = 'Clues removed. Each puzzle keeps exactly one solution.';

      // Solving: most constrained cell first, pencilled in blue with its lines lit. The note says
      // how many digits could go there and which one does, so each step can be followed.
      const state = puzzle.slice();
      const step = 300;
      for (let n = 0; n < removed.length; n++) {
        const i = mostConstrained(state, Math.random);
        const opts = options(state, i);
        const d = solution[i];
        note.textContent = `Row ${ROW(i) + 1}, column ${COL(i) + 1}: ${
          opts.length === 1 ? `only ${d} fits.` : `${opts.length} digits are possible, and ${d} is the one that fits.`
        }`;
        state[i] = d;
        paint(i, d, 'p');
        light(i);
        await sleep(step);
      }

      unlight();
      board.classList.add('done');
      setTab(1);
      note.textContent = 'Solved. Every row, column and box now holds 1 to 9.';
      stamp.classList.add('on');
      await sleep(2400);
    }
  });

  if (reduced) {
    // One still frame: a Medium puzzle with half of its gaps filled in.
    const rand = mulberry32(hashString(String(seed)));
    const level = LEVELS[1];
    const { puzzle, solution, removed } = generate(level, rand);
    begin(level, makeId(level, rand), 12);
    puzzle.forEach((d, i) => { if (d) cells[i].classList.add('g'); cells[i].textContent = d || ''; });
    const state = puzzle.slice();
    const half = Math.floor(removed.length / 2);
    for (let n = 0; n < half; n++) {
      const i = mostConstrained(state, rand);
      state[i] = solution[i];
      paint(i, solution[i], 'p');
      if (n === half - 1) light(i);
    }
    setTab(0);
    note.textContent = 'Half the gaps are filled in, with the last digit placed lit.';
  }

  return {
    start() { if (!reduced) script.start(); },
    stop() { script.stop(); },
  };
}
