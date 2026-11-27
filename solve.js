// A fast drop-in for makefun-diff 1.0.0: the same patch, computed by the same
// rule, but with lines interned to small integers and the Myers search run
// over typed arrays instead of strings and objects.
//
// The rule, in short: a text is cut into lines after every "\n" (a "\r" is
// part of its line; a final line with no "\n" is a line too). The lines both
// texts share at the start are kept, then the lines they share at the end of
// what is left. Between them Myers's greedy search runs: for d = 0, 1, ... and
// each diagonal k = x - y from -d to d in steps of 2, the furthest point a
// path of d edits reaches on k is the further into the old text of one
// deletion past the (d-1)-point on k-1 and one insertion past the (d-1)-point
// on k+1, the deletion winning when both reach the same point; a step past
// either text's end is no candidate, and no edge diagonal is pruned. From
// that point the path follows lines equal in both texts as far as they run.
// The first path to reach the ends of both texts is the edit script.
//
// The patch prints one header line, then hunks: each change run shows up to
// 3 kept lines before and after it, runs at most 6 kept lines apart share a
// hunk, and inside a run the deletions come before the insertions. A line
// that ends its text with no newline is written with one, followed by a
// "%" line. Identical texts are the header line alone.

const KEEP = 0;
const DEL = 1;
const INS = 2;

/**
 * Cut `text` into lines (each keeping its trailing "\n", except a last line
 * that has none) and replace every line by a small integer id, shared across
 * both texts of one case so equal lines get the same id. `spellings` maps
 * each id back to its line for rendering.
 */
function splitIntern(text, table, spellings) {
  const ids = [];
  let start = 0;
  for (;;) {
    const cut = text.indexOf('\n', start);
    let line;
    if (cut === -1) {
      if (start >= text.length) break;
      line = text.slice(start);
    } else {
      line = text.slice(start, cut + 1);
      start = cut + 1;
    }
    let id = table.get(line);
    if (id === undefined) {
      id = spellings.length;
      table.set(line, id);
      spellings.push(line);
    }
    ids.push(id);
    if (cut === -1) break;
  }
  return Int32Array.from(ids);
}

/**
 * Myers's greedy search over the middle lines `a` (old) and `b` (new),
 * returning the edit script as op codes in order, plus the deleted and
 * inserted line counts. The whole V table is kept in one flat Int32Array so
 * the script can be walked back afterwards; the entry for (d, k) sits at
 * d*(d+1)/2 + (k+d)/2 (row d holds d+1 entries) and holds the old lines
 * reached after the snake, or -1 when the diagonal is not reached at d edits.
 */
function myers(a, b) {
  const n = a.length;
  const m = b.length;
  let room = 64; // the largest d the table currently holds
  let trace = new Int32Array(((room + 1) * (room + 2)) >> 1);
  let found = -1;

  for (let d = 0; ; d++) {
    if (d > room) {
      const next = room * 2;
      const grown = new Int32Array(((next + 1) * (next + 2)) >> 1);
      grown.set(trace);
      trace = grown;
      room = next;
    }
    const base = (d * (d + 1)) >> 1;
    if (d === 0) {
      let x = 0;
      const lim = n < m ? n : m;
      while (x < lim && a[x] === b[x]) x++;
      trace[base] = x;
      if (x === n && x === m) {
        found = 0;
        break;
      }
      continue;
    }
    const prev = ((d - 1) * d) >> 1;
    // The position whose diagonal is n - m: only it can reach the ends this round.
    const targetP = (n - m + d) >> 1;
    // Lowest diagonal: only the insertion from k + 1 exists.
    {
      const v = trace[prev];
      let x = -1;
      if (v >= 0 && v + d - 1 < m) {
        x = v;
        const cap = n < m - d ? n : m - d;
        while (x < cap && a[x] === b[x + d]) x++;
      }
      trace[base] = x;
      if (targetP === 0 && x === n) {
        found = d;
        break;
      }
    }
    // Interior diagonals: both candidates exist. The insertion value of
    // this diagonal is the deletion value of the next, so it is carried
    // over instead of read again. Two diagonals are handled per step so
    // the next diagonal's loads can issue while this one's snake is
    // decided.
    let vDel = trace[prev];
    let insIdx = prev + 1;
    let curIdx = base + 1;
    let k = 2 - d;
    let mk = m + k;
    let p = 1;
    const lastP = d - 1;
    for (; p + 1 <= lastP; p += 2, insIdx += 2, curIdx += 2, k += 4, mk += 4) {
      const vIns0 = trace[insIdx];
      const vIns1 = trace[insIdx + 1];
      let x0 = -1;
      if (vDel >= 0 && vDel < n) {
        const insOk0 = vIns0 >= 0 && vIns0 < mk + 1;
        // The deletion wins a tie, so it is taken whenever it reaches at
        // least as far into the old text.
        x0 = !insOk0 || vDel + 1 >= vIns0 ? vDel + 1 : vIns0;
      } else if (vIns0 >= 0 && vIns0 < mk + 1) {
        x0 = vIns0;
      }
      let x1 = -1;
      if (vIns0 >= 0 && vIns0 < n) {
        const insOk1 = vIns1 >= 0 && vIns1 < mk + 3;
        x1 = !insOk1 || vIns0 + 1 >= vIns1 ? vIns0 + 1 : vIns1;
      } else if (vIns1 >= 0 && vIns1 < mk + 3) {
        x1 = vIns1;
      }
      if (x0 >= 0) {
        // Follow every run of lines equal in both texts as far as it goes.
        const cap0 = n < mk ? n : mk;
        while (x0 < cap0 && a[x0] === b[x0 - k]) x0++;
        trace[curIdx] = x0;
        if (p === targetP && x0 === n) found = d;
      } else {
        trace[curIdx] = -1;
      }
      if (x1 >= 0) {
        const cap1 = n < mk + 2 ? n : mk + 2;
        while (x1 < cap1 && a[x1] === b[x1 - k - 2]) x1++;
        trace[curIdx + 1] = x1;
        if (p + 1 === targetP && x1 === n) found = d;
      } else {
        trace[curIdx + 1] = -1;
      }
      vDel = vIns1;
      if (found >= 0) break;
    }
    if (found < 0) {
      for (; p <= lastP; p++, insIdx++, curIdx++, k += 2, mk += 2) {
        const vIns = trace[insIdx];
        const delOk = vDel >= 0 && vDel < n;
        const insOk = vIns >= 0 && vIns < mk + 1;
        let x = -1;
        if (delOk) {
          x = !insOk || vDel + 1 >= vIns ? vDel + 1 : vIns;
        } else if (insOk) {
          x = vIns;
        }
        if (x >= 0) {
          const cap = n < mk ? n : mk;
          while (x < cap && a[x] === b[x - k]) x++;
          trace[curIdx] = x;
          if (p === targetP && x === n) {
            found = d;
            break;
          }
        } else {
          trace[curIdx] = -1;
        }
        vDel = vIns;
      }
    }
    if (found >= 0) break;
    // Highest diagonal: only the deletion from k - 1 exists.
    {
      const v = trace[prev + d - 1];
      let x = -1;
      if (v >= 0 && v + 1 <= n) {
        x = v + 1;
        const cap = n < m + d ? n : m + d;
        while (x < cap && a[x] === b[x - d]) x++;
      }
      trace[base + d] = x;
      if (targetP === d && x === n) {
        found = d;
        break;
      }
    }
  }

  // Walk the script back from the ends, using the stored V rows to tell
  // each step's diagonal and whether it was a deletion or an insertion.
  // The snake is walked back by position, not by line equality, so a run of
  // equal lines is never followed past the point the forward search left.
  const back = [];
  let x = n;
  let y = m;
  let deleted = 0;
  let inserted = 0;
  for (let d = found; d >= 1; d--) {
    const k = x - y;
    const prev = ((d - 1) * d) >> 1;
    let prevK;
    let del;
    if (k === -d) {
      prevK = k + 1;
      del = false;
    } else if (k === d) {
      prevK = k - 1;
      del = true;
    } else {
      const vDel = trace[prev + ((k + d - 2) >> 1)];
      const vIns = trace[prev + ((k + d) >> 1)];
      const delOk = vDel >= 0 && vDel + 1 <= n;
      const insOk = vIns >= 0 && vIns - (k + 1) < m;
      if (delOk && (!insOk || vDel + 1 >= vIns)) {
        prevK = k - 1;
        del = true;
      } else if (insOk) {
        prevK = k + 1;
        del = false;
      } else {
        throw new Error('myers: no predecessor on the backtrack');
      }
    }
    const px = trace[prev + ((prevK + d - 1) >> 1)];
    const py = px - prevK;
    while (x > px && y > py) {
      back.push(KEEP);
      x--;
      y--;
    }
    if (del) {
      back.push(DEL);
      deleted++;
      x--;
    } else {
      back.push(INS);
      inserted++;
      y--;
    }
  }
  if (x !== 0 || y !== 0) throw new Error('myers: backtrack did not reach the start');

  back.reverse();
  return { ops: Uint8Array.from(back), deleted, inserted };
}

/**
 * Render the patch for the two texts' line ids. `prefix`/`suffix` are the
 * kept line counts at each end, `midOps` the middle script, and the counts
 * its deleted and inserted lines.
 */
function render(oldIds, newIds, spellings, prefix, suffix, midOps, deleted, inserted) {
  const N = oldIds.length;
  const M = newIds.length;
  const total = prefix + midOps.length + suffix;
  // The whole script in one array: the prefix and suffix keeps are 0,
  // which is KEEP, so only the middle script needs copying in.
  const ops = new Uint8Array(total);
  ops.set(midOps, prefix);

  // Change runs: maximal runs of deletions and insertions, each with the
  // old and new lines it covers and the kept lines before it.
  const runs = [];
  let oi = 0;
  let ni = 0;
  let keeps = 0;
  let cur = null;
  for (let i = 0; i < total; i++) {
    const op = ops[i];
    if (op === KEEP) {
      if (cur !== null) {
        cur.o1 = oi;
        cur.n1 = ni;
        cur.op1 = i;
        runs.push(cur);
        cur = null;
        keeps = 0;
      }
      keeps++;
      oi++;
      ni++;
    } else {
      if (cur === null) cur = { o0: oi, n0: ni, op0: i, keepsBefore: keeps };
      if (op === DEL) oi++;
      else ni++;
    }
  }
  if (cur !== null) {
    cur.o1 = oi;
    cur.n1 = ni;
    cur.op1 = total;
    runs.push(cur);
  }

  // Group runs into hunks: runs at most 6 kept lines apart share one.
  const hunks = [];
  let r = 0;
  while (r < runs.length) {
    let last = r;
    while (last + 1 < runs.length && runs[last + 1].keepsBefore <= 6) last++;
    const first = runs[r];
    const end = runs[last];
    hunks.push({
      first,
      end,
      before: Math.min(3, first.keepsBefore),
      after: Math.min(3, N - end.o1),
    });
    r = last + 1;
  }

  const out = [`makefun-diff/1 old=${N} new=${M} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  const emit = (mark, line) => {
    if (line.endsWith('\n')) out.push(mark + line);
    else out.push(mark + line + '\n%\n');
  };

  for (const h of hunks) {
    const oldStart = h.first.o0 - h.before;
    const newStart = h.first.n0 - h.before;
    const oldEnd = h.end.o1 + h.after;
    const newEnd = h.end.n1 + h.after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let i = h.first.op0 - h.before;
    const stop = h.end.op1 + h.after;
    let o = oldStart;
    let w = newStart;
    const pending = [];
    const flush = () => {
      for (const line of pending) emit('+', line);
      pending.length = 0;
    };
    while (i < stop) {
      const op = ops[i];
      if (op === KEEP) {
        flush();
        emit('=', spellings[oldIds[o]]);
        o++;
        w++;
      } else if (op === DEL) {
        emit('-', spellings[oldIds[o]]);
        o++;
      } else {
        pending.push(spellings[newIds[w]]);
        w++;
      }
      i++;
    }
    flush();
  }
  return out.join('');
}

/** makefun-diff 1.0.0's answer for one case's input { old, new }. */
export function run(input) {
  const table = new Map();
  const spellings = [];
  const oldIds = splitIntern(input.old, table, spellings);
  const newIds = splitIntern(input.new, table, spellings);
  const N = oldIds.length;
  const M = newIds.length;

  let prefix = 0;
  const shared = Math.min(N, M);
  while (prefix < shared && oldIds[prefix] === newIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < N - prefix && suffix < M - prefix && oldIds[N - 1 - suffix] === newIds[M - 1 - suffix]) suffix++;

  const n = N - prefix - suffix;
  const m = M - prefix - suffix;
  let midOps = new Uint8Array(0);
  let deleted = 0;
  let inserted = 0;
  if (n !== 0 || m !== 0) {
    const found = myers(oldIds.subarray(prefix, N - suffix), newIds.subarray(prefix, M - suffix));
    midOps = found.ops;
    deleted = found.deleted;
    inserted = found.inserted;
  }
  return render(oldIds, newIds, spellings, prefix, suffix, midOps, deleted, inserted);
}
