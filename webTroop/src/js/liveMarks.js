// Live marks in the editor: what is playing versus what is written.
//
//  - error   : FoxDot refused the block you sent: the line gets a red edge (the message on hover)
//              (server.js ties a traceback to the evaluation it just sent: eval_error {evalId, line, message}).
//  - changed : a line differs from what was last sent from it (by you or a collaborator): dotted edge.
//  - remote  : a collaborator evaluates: their lines flash in their colour, with their name.
//  - queued  : Ctrl+Shift+Enter: the code waits for the next N-beat boundary (shown on the line and on
//              the beat bar), FoxDot runs it exactly on that beat (Clock.schedule, server.js).
//
// Everything here runs on an event (an evaluation, an edit, an error, a beat change): nothing per frame.
import { EventEmitter } from "./eventBus.js";

export function setupLiveMarks(editor, awareness, { sendQueued, onFire, quant = 16 } = {}) {
  const sent = new Map();       // evalId -> { from, to } line handles (the last 64 evaluations)
  const baseline = new Map();   // line handle -> text as last sent
  const dirty = new Set();      // handles marked as changed
  const errors = new Map();     // line handle -> text mark (carries the message as its title)
  const pending = [];           // queued blocks
  let evalCount = 0;

  const newId = () => `${awareness.clientID}-${++evalCount}`;
  const handlesOf = (from, to) => {
    const out = [];
    for (let l = from; l <= to && l < editor.lineCount(); l++) out.push(editor.getLineHandle(l));
    return out;
  };

  // ── changed since sent ─────────────────────────────────────────────────────────────
  function setBaseline(from, to, texts = null) {
    handlesOf(from, to).forEach((h, i) => {
      baseline.set(h, texts ? texts[i] ?? h.text : h.text);
      refreshDirty(h);
    });
    if (baseline.size > 4000) {   // lines deleted since: their handles are detached
      for (const h of baseline.keys()) if (editor.getLineNumber(h) == null) { baseline.delete(h); dirty.delete(h); }
    }
  }
  function refreshDirty(h) {
    if (editor.getLineNumber(h) == null) { dirty.delete(h); return; }
    const isDirty = baseline.has(h) && baseline.get(h) !== h.text;
    if (isDirty && !dirty.has(h)) { dirty.add(h); editor.addLineClass(h, "wrap", "wt-line-dirty"); }
    else if (!isDirty && dirty.has(h)) { dirty.delete(h); editor.removeLineClass(h, "wrap", "wt-line-dirty"); }
  }
  let touched = new Set(), touchTimer = null;
  editor.on("changes", (cm, changes) => {
    for (const c of changes) {
      const end = c.from.line + c.text.length - 1;
      for (let l = c.from.line; l <= end && l < cm.lineCount(); l++) touched.add(cm.getLineHandle(l));
    }
    if (!touchTimer) touchTimer = setTimeout(() => {
      touchTimer = null;
      const list = touched; touched = new Set();
      editor.operation(() => list.forEach((h) => { if (baseline.has(h)) refreshDirty(h); }));
    }, 150);
  });

  // ── errors ─────────────────────────────────────────────────────────────────────────
  function clearErrors(from, to) {
    for (const h of handlesOf(from, to)) {
      const bm = errors.get(h);
      if (!bm) continue;
      bm.clear();
      errors.delete(h);
      editor.removeLineClass(h, "wrap", "wt-line-error");
    }
  }
  function onEvalError({ evalId, line, message }) {
    const s = sent.get(evalId);
    if (!s) return;   // someone else's evaluation
    const from = editor.getLineNumber(s.from), to = editor.getLineNumber(s.to);
    if (from == null || to == null) return;
    const n = Math.min(Math.max(from + (parseInt(line, 10) || 1) - 1, from), to);
    const h = editor.getLineHandle(n);
    clearErrors(n, n);
    // only a red edge (a message in the code distracts); the message on hover, the traceback in the log
    errors.set(h, editor.markText({ line: n, ch: 0 }, { line: n, ch: h.text.length }, { title: String(message || "error") }));
    editor.addLineClass(h, "wrap", "wt-line-error");
  }

  // ── an evaluation of yours went out ───────────────────────────────────────────────
  function evaluated(from, to, evalId = newId(), texts = null) {
    editor.operation(() => {
      clearErrors(from, to);
      setBaseline(from, to, texts);
    });
    const hs = handlesOf(from, to);
    if (hs.length) {
      sent.set(evalId, { from: hs[0], to: hs[hs.length - 1] });
      if (sent.size > 64) sent.delete(sent.keys().next().value);
    }
    return evalId;
  }

  // ── a collaborator evaluated ──────────────────────────────────────────────────────
  // (each client's flash is seen once: by its timestamp, not by comparing clocks across machines)
  const seenFlash = new Map();
  function onAwareness({ added = [], updated = [] }) {
    const states = awareness.getStates();
    for (const id of [...added, ...updated]) {
      const st = states.get(id);
      if (!st || !st.flash) continue;
      const { lineStart, lineEnd, timestamp } = st.flash;
      const first = !seenFlash.has(id);
      if (seenFlash.get(id) === timestamp) continue;
      seenFlash.set(id, timestamp);
      if (first && id !== awareness.clientID) continue;   // an old flash, there when we joined
      if (id === awareness.clientID) flashSelf(lineStart, lineEnd);
      else if (st.user?.name !== "Spectator") flashRemote(lineStart, lineEnd, st.user);
    }
  }
  function flashSelf(from, to) {
    editor.operation(() => {
      for (let i = from; i <= to && i < editor.lineCount(); i++) {
        const m = editor.markText({ line: i, ch: 0 }, { line: i, ch: editor.getLine(i).length }, { className: "flash-highlight" });
        setTimeout(() => m.clear(), 200);
      }
    });
  }
  function flashRemote(from, to, user = {}) {
    if (from == null || to == null || from >= editor.lineCount()) return;
    to = Math.min(to, editor.lineCount() - 1);
    const color = /^#[0-9a-f]{3,8}$|^rgb|^hsl/i.test(user.color || "") ? user.color : "#888";
    const marks = [];
    editor.operation(() => {
      for (let i = from; i <= to; i++) {
        marks.push(editor.markText({ line: i, ch: 0 }, { line: i, ch: editor.getLine(i).length },
          { className: "wt-remote-flash", css: `--rf: ${color}` }));
      }
      const tag = document.createElement("span");
      tag.className = "wt-remote-tag";
      tag.style.setProperty("--rf", color);
      tag.textContent = user.name || "?";
      marks.push(editor.setBookmark({ line: from, ch: editor.getLine(from).length }, { widget: tag }));
      setBaseline(from, to);   // that is what plays now
    });
    setTimeout(() => editor.operation(() => marks.forEach((m) => m.clear())), 1600);
  }

  // ── queued until the next N-beat boundary ─────────────────────────────────────────
  let lastBeat = null;
  const barEl = (q) => document.getElementById(`beat-${q}`);
  function refreshBars() {
    for (const q of [8, 16, 32, 64]) barEl(q)?.classList.toggle("wt-q-pending", pending.some((p) => p.quant === q));
  }
  function unmark(p) {
    editor.operation(() => {
      for (const h of p.handles) editor.removeLineClass(h, "wrap", "wt-line-queued");
      p.tag.clear();
    });
  }
  // Toggle: queue the block, or (same block, not yet sent to FoxDot) take it back.
  function queue(from, to, code, q = quant) {
    const hit = pending.findIndex((p) => {
      const a = editor.getLineNumber(p.handles[0]), b = editor.getLineNumber(p.handles[p.handles.length - 1]);
      return a != null && b != null && from <= b && to >= a;
    });
    if (hit >= 0) {
      const p = pending[hit];
      if (!p.sent) { unmark(p); pending.splice(hit, 1); refreshBars(); }
      return null;
    }
    const b = lastBeat ?? 0;
    let target = (Math.floor(b / q) + 1) * q;
    if (target - b < 0.25) target += q;   // too close to make it: the boundary after
    const handles = handlesOf(from, to);
    const w = document.createElement("span");
    w.className = "wt-q-tag";
    const p = { id: newId(), handles, code, texts: handles.map((h) => h.text), quant: q, target, sent: false, left: null, w };
    p.tag = editor.setBookmark({ line: to, ch: editor.getLine(to).length }, { widget: w });
    editor.operation(() => handles.forEach((h) => editor.addLineClass(h, "wrap", "wt-line-queued")));
    pending.push(p);
    refreshBars();
    tick(b);
    return p;
  }
  function tick(b) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const p = pending[i];
      if (b < p.target - p.quant - 1) { unmark(p); pending.splice(i, 1); continue; }   // the clock went back (Clock.clear...)
      if (!p.sent && b >= p.target - 1) {   // one beat ahead: FoxDot schedules it on the exact beat
        p.sent = true;
        const from = editor.getLineNumber(p.handles[0]);
        if (from != null) evaluated(from, from + p.handles.length - 1, p.id, p.texts);
        sendQueued?.(p);
      }
      const left = Math.max(0, Math.ceil(p.target - b));
      if (left !== p.left) { p.left = left; p.w.textContent = `⏱ ${left}`; p.w.title = `plays at beat ${p.target} (every ${p.quant})`; }
      if (b >= p.target) {
        unmark(p);
        pending.splice(i, 1);
        onFire?.(p);
      }
    }
    refreshBars();
  }
  EventEmitter.on("beat", (b) => {
    lastBeat = b;
    if (pending.length) tick(b);
  });

  return { evaluated, onEvalError, onAwareness, queue, newId };
}
