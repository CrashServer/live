// One dot by the CPU: is the sound engine there? Green: SuperCollider answers and FoxDot beats. Amber: SuperCollider
// answers but FoxDot has sent no beat for 3 s (hung or stopped). Red: SuperCollider doesn't answer (server.js asks it
// /status every 2 s, crashlog.js). Grey: not known yet. Redrawn only when the state changes: a class and a title.
const TEXT = {
  ok: "SuperCollider and FoxDot running",
  foxdot: "FoxDot not responding (SuperCollider is running)",
  down: "SuperCollider not responding",
  unknown: "Connecting…",
};
let scUp = null, lastBeat = 0, shown = "", el = null;

const draw = () => {
  const state = scUp === null ? "unknown" : !scUp ? "down" : Date.now() - lastBeat > 3000 ? "foxdot" : "ok";
  if (state === shown) return;
  shown = state;
  el = el || document.getElementById("scDot");
  if (!el) return;
  el.className = "sc-dot sc-" + state;
  el.title = TEXT[state];
};

export const setSc = (up) => { scUp = !!up; draw(); };
export const beat = () => { const was = Date.now() - lastBeat > 3000; lastBeat = Date.now(); if (was) draw(); };
setInterval(draw, 1000);
