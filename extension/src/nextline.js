// "Next line" of the inspector: steps over instructions until the machine stands where another C line begins. Every kit
// with a step over can do that; no line knowledge is needed in its server. No VS Code in here.
'use strict';

const BUDGET = 10000;     // ms for one press: a line that takes longer is reported, the machine stays where it is
const OUTSIDE = 40;       // so many steps without a C line (the end of a library function, an interrupt): then step out

/**
 * m: { over(), out() or null, pc: where it stands, lineAt(addr) -> "main.c:24" or null, starts: Set of the addresses where
 * a line's code begins, breaks: Set of breakpoints, cancelled(), now() }. over and out give { pc } after the stop, or
 * { running: true } when the call does not come back, or { paused: pc, text } when the server stopped it then.
 * Gives { pc, why, steps }: why = line, breakpoint, waiting (still running), paused, slow or cancelled.
 */
async function nextLine(m) {
  const now = m.now || Date.now, began = now(), from = m.lineAt(m.pc);
  const seen = new Set([m.pc]);
  let pc = m.pc, outside = 0, steps = 0, left = null;     // left: where it stood before it went outside
  for (;;) {
    if (m.cancelled && m.cancelled()) return { pc, why: 'cancelled', steps };
    if (now() - began > BUDGET) return { pc, why: 'slow', steps };
    const r = await (m.out && outside > OUTSIDE ? m.out() : m.over());
    steps++;
    if (r.running) return { pc: null, why: 'waiting', steps };
    if (r.paused !== undefined) return { pc: r.paused, why: 'paused', text: r.text, steps };
    const line = m.lineAt(r.pc);
    if (!line && !outside) left = pc;
    pc = r.pc;
    // an interrupt came before the instruction at left: it is still to be executed, that is no stop
    if (line && outside && pc === left) { outside = 0; continue; }
    if (m.breaks && m.breaks.has(pc)) return { pc, why: 'breakpoint', steps };
    if (!line) { outside++; continue; }
    outside = 0;
    // another line, or once around a loop that is written in one line; the middle of a line (back from a call) is no stop
    if (m.starts.has(pc) && (line !== from || seen.has(pc))) return { pc, why: 'line', steps };
    if (m.starts.has(pc)) seen.add(pc);
  }
}

module.exports = { nextLine, BUDGET, OUTSIDE };
