// The room in webTroop: the World's MUD (FONT/world/mud, started by FONT's ./run.sh), the audience on their phones.
// Its line (ws://<host>:4800/world, the one the World uses) gives the room every 250 ms and what happens as it happens.
// Shown over the editor, for the performers:
//   - the reactions (🔥 ❤️ 👏 🤘 🌀 💀 🚀 😵) rising over the code, the hype, how many are here
//   - the queue: requests (an idea, a shout-out) and code proposals the phones sent. "take" writes it into the code as
//     a comment under the cursor (never run: you choose what to type) and tells its sender; "×" sets it aside (told too)
//   - the vote while it is open (and its result a while after)
//   - ❄ the freeze switch (as X in the World): the audience's reactions, votes and requests refused until pressed again
// Config (crash_config.json): "MUD": 1 turns it on (off by default, main.js only loads this file then);
// MUD_URL (optional, default ws://<this page's host>:4800/world).
// The MUD lets only its own machine on this line: the panel works in the webTroop open on the laptop running the MUD.
// Nothing is kept: the panel holds only what the MUD sends now.
import "../css/mudPanel.css";

const REACT = { fire: "🔥", heart: "❤️", clap: "👏", horns: "🤘", spiral: "🌀", skull: "💀", rocket: "🚀", dizzy: "😵" };
const POLL_AFTER = 20000;   // a closed vote stays this long

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function setupMudPanel(editor, config = {}) {
  if (config.MUD === 0 || config.MUD === false) return;
  const base = config.MUD_URL || `ws://${location.hostname || "127.0.0.1"}:4800/world`;
  const url = base;
  const host = document.getElementById("main-editor-wrapper") || document.body;
  if (getComputedStyle(host).position === "static") host.style.position = "relative";

  // The reactions rising over the code (never in the way: no pointer).
  const float = el("div", "mud-float");
  // The panel: its head always, the rest folded on a click on the head.
  const box = el("div", "mud-panel mud-off");
  const head = el("div", "mud-head");
  const dot = el("span", "mud-dot"), title = el("span", "mud-title", "SALLE"), count = el("span", "mud-n", "–");
  const hype = el("span", "mud-hype"), hypeBar = el("span", "mud-hype-bar"); hype.append(hypeBar);
  const freeze = el("button", "mud-btn mud-freeze", "❄"); freeze.title = "freeze: the audience's reactions, votes and requests paused (again: resumed)";
  const fold = el("button", "mud-btn", "▾"); fold.title = "fold / unfold";
  head.append(dot, title, count, hype, freeze, fold);
  const poll = el("div", "mud-poll"), queue = el("div", "mud-queue");
  // The World's fight (the room against the server; every evaluation hits the server): shown even folded.
  const fight = el("div", "mud-fight"), fightTop = el("div", "mud-fight-top"), fightBar = el("div", "mud-fight-bar"), fightRoom = el("span", "mud-fight-room");
  fightBar.append(fightRoom); fight.append(fightTop, fightBar);
  box.append(head, fight, poll, queue);
  host.append(float, box);

  let ws = null, state = null, folded = false, lastQueue = "", lastPoll = "", pollClosedAt = 0;
  const send = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  fold.onclick = (e) => { e.stopPropagation(); folded = !folded; box.classList.toggle("mud-folded", folded); fold.textContent = folded ? "▸" : "▾"; };
  head.onclick = () => fold.onclick(new Event("click"));
  freeze.onclick = (e) => { e.stopPropagation(); if (state) send({ type: "freeze", on: !state.frozen }); };

  const rise = (emoji) => {
    if (float.childElementCount > 40) return;
    const s = el("span", "mud-rise", emoji);
    s.style.left = `${5 + Math.random() * 85}%`;
    s.style.fontSize = `${1.4 + Math.random() * 1.4}rem`;
    s.style.animationDuration = `${2 + Math.random() * 1.5}s`;
    s.onanimationend = () => s.remove();
    float.append(s);
  };

  // Taken: into the code as a comment under the cursor's line (the collaborators see it too), never run.
  const take = (r) => {
    const lines = r.kind === "code"
      ? [`# ── proposition de ${r.from} (la salle) ──`, ...String(r.text).split("\n").map((l) => `# ${l}`)]
      : [`# 📡 ${r.from} : ${String(r.text).replace(/\n/g, " ")}`];
    const at = editor.getCursor().line;
    editor.replaceRange(`\n${lines.join("\n")}`, { line: at, ch: editor.getLine(at).length });
    send({ type: "take", id: r.id });
  };

  const drawQueue = (reqs) => {
    const key = reqs.map((r) => r.id).join(",");
    if (key === lastQueue) return;
    lastQueue = key;
    queue.replaceChildren(...reqs.map((r) => {
      const row = el("div", `mud-req mud-${r.kind}`);
      const top = el("div", "mud-req-top");
      top.append(el("span", "mud-kind", r.kind === "code" ? "⌨" : "📡"), el("span", "mud-from", r.from));
      const ok = el("button", "mud-btn", "take"); ok.title = "into the code as a comment (never run); its sender is told";
      const no = el("button", "mud-btn", "×"); no.title = "set aside; its sender is told";
      ok.onclick = () => take(r); no.onclick = () => send({ type: "dismiss", id: r.id });
      top.append(ok, no);
      row.append(top, el(r.kind === "code" ? "pre" : "div", "mud-text", r.text));
      return row;
    }));
  };

  const drawPoll = (p) => {
    const show = p && (p.open || Date.now() - pollClosedAt < POLL_AFTER);
    const key = show ? JSON.stringify(p) : "";
    if (key === lastPoll) return;
    lastPoll = key;
    if (!show) { poll.replaceChildren(); return; }
    const votes = p.options.reduce((s, o) => s + o.votes, 0);
    const rows = p.options.map((o, i) => {
      const r = el("div", `mud-opt${!p.open && i === p.won ? " mud-won" : ""}`);
      const bar = el("span", "mud-opt-bar"); bar.style.width = `${votes ? (o.votes / votes) * 100 : 0}%`;
      r.append(bar, el("span", "mud-opt-text", `${o.text} · ${o.votes}`));
      return r;
    });
    poll.replaceChildren(el("div", "mud-q", `${p.open ? "🗳" : "✔"} ${p.q}`), ...rows);
  };

  const draw = () => {
    if (!state) return;
    count.textContent = `${state.n}${state.simulated ? " (sim)" : ""}`;
    hypeBar.style.width = `${Math.round((state.hype || 0) * 100)}%`;
    box.classList.toggle("mud-frozen", !!state.frozen);
    drawQueue([...(state.requests || [])].filter((r) => r.kind === "request" || r.kind === "code").sort((a, b) => b.ts - a.ts));
    drawPoll(state.poll);
    drawFight(state.fight);
  };

  const drawFight = (f) => {
    fight.hidden = !f;
    if (!f) return;
    fightTop.textContent = f.result === "room" ? `⚔ la salle gagne · ${f.score.room}–${f.score.server}`
      : f.result === "server" ? `⚔ le serveur gagne · ${f.score.room}–${f.score.server}` : `⚔ ${f.name} · ${f.left}s · évaluez : ça frappe le serveur`;
    fightRoom.style.width = `${Math.round(f.room * 100)}%`;
    fight.classList.toggle("mud-fight-on", !!f.on);
  };

  const connect = () => {
    try { ws = new WebSocket(url); } catch { setTimeout(connect, 3000); return; }
    ws.onopen = () => box.classList.remove("mud-off");
    ws.onclose = () => { box.classList.add("mud-off"); ws = null; setTimeout(connect, 3000); };
    ws.onerror = () => {};
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === "state") { state = m; draw(); }
      else if (m.type === "event") {
        if (m.kind === "react") rise(REACT[m.reaction] || m.reaction || "✨");
        if (m.kind === "poll-closed") pollClosedAt = Date.now();
      }
    };
  };
  connect();
  setInterval(() => { if (state?.poll && !state.poll.open) drawPoll(state.poll); }, 1000);   // a closed vote fades out
}
