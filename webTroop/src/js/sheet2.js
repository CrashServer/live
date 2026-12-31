// Sheet 2: a second shared sheet beside the composition, to prepare and test (Ctrl+Alt+2 or the "2" button).
// Its own Yjs room ("webtroop-sheet2": its own document, saved in dbDir like the main one, and its own presence,
// so cursors and flashes stay on their sheet). It is evaluated exactly as the main sheet: same keys, same
// autocomplete; Alt+C copies the line / block / selection into the composition, under its cursor.
// Created the first time it is opened: nothing runs while it has never been shown.
import CodeMirror from "codemirror";
import { CodemirrorBinding } from "y-codemirror";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { Awareness } from "y-protocols/awareness";
import { setupLiveMarks } from "./liveMarks.js";
import { playersList } from "./functionUtils.js";

const KEY = "wt-sheet2-open";

export function setupSheet2({ editor, mainAwareness, config, register, liveMarkOpts, copyBlock }) {
  const wrap = document.getElementById("main-editor-wrapper");
  const host = document.getElementById("sheet2");
  const handle = document.getElementById("sheet2-handle");
  const button = document.getElementById("sheet2Button");
  let cm = null, open = false;

  function create() {
    const ydoc = new Y.Doc();
    const awareness = new Awareness(ydoc);
    new WebsocketProvider(`ws://${config.HOST_IP}:4444`, "webtroop-sheet2", ydoc, { awareness });
    const ytext = ydoc.getText("webtroop");
    cm = CodeMirror(host, {
      mode: "python",
      theme: editor.getOption("theme"),
      lineNumbers: true,
      gutters: editor.getOption("gutters"),
      foldGutter: editor.getOption("foldGutter"),
      foldOptions: editor.getOption("foldOptions"),
      matchBrackets: true,
      autoCloseBrackets: editor.getOption("autoCloseBrackets"),
      lineWrapping: true,
      styleActiveLine: true,
      keyMap: "sublime",
    });
    const undo = new Y.UndoManager(ytext, { trackedOrigins: new Set([]) });
    new CodemirrorBinding(ytext, cm, awareness, { yUndoManager: undo });

    // the same name and colour as on the main sheet, kept in step when they change
    const syncUser = () => {
      const u = mainAwareness.getLocalState()?.user;
      if (u && JSON.stringify(u) !== JSON.stringify(awareness.getLocalState()?.user)) awareness.setLocalStateField("user", u);
    };
    syncUser();
    mainAwareness.on("change", syncUser);

    const liveMarks = setupLiveMarks(cm, awareness, liveMarkOpts(cm, awareness));
    awareness.on("change", (changes) => liveMarks.onAwareness(changes));
    register(cm, { awareness, liveMarks, undo });

    // the main sheet's keys and autocomplete, plus Alt+C: into the composition
    const keys = Object.assign({}, editor.getOption("extraKeys"), { "Alt-C": (c) => copyBlock(c) });
    cm.setOption("extraKeys", keys);
    cm.setOption("hintOptions", editor.getOption("hintOptions"));

    // follow the main sheet's editor theme and font (set on its wrapper by the settings panel)
    const mainWrap = editor.getWrapperElement(), w = cm.getWrapperElement();
    const follow = () => {
      if (cm.getOption("theme") !== editor.getOption("theme")) cm.setOption("theme", editor.getOption("theme"));
      w.style.fontFamily = mainWrap.style.fontFamily;
      w.style.fontSize = mainWrap.style.fontSize;
    };
    follow();
    new MutationObserver(follow).observe(mainWrap, { attributes: true, attributeFilter: ["class", "style"] });

    // a player of this sheet that is already playing is underlined: evaluating it replaces what plays
    let shownPlaying = "", marks = [];
    const markPlaying = () => {
      if (!open) return;
      const key = playersList.join(",") + "|" + cm.changeGeneration();
      if (key === shownPlaying) return;
      shownPlaying = key;
      marks.forEach((m) => m.clear());
      marks = [];
      const playing = new Set(playersList);
      if (!playing.size) return;
      cm.eachLine((h) => {
        const m = /^(\w+)\s*>>/.exec(h.text);
        if (m && playing.has(m[1])) {
          const n = cm.getLineNumber(h);
          marks.push(cm.markText({ line: n, ch: 0 }, { line: n, ch: m[1].length },
            { className: "wt-sheet2-playing", title: m[1] + " is playing: evaluating this replaces it" }));
        }
      });
    };
    setInterval(markPlaying, 1000);
  }

  function show(on) {
    open = on;
    if (on && !cm) create();
    wrap.classList.toggle("sheet2-open", on);
    button?.classList.toggle("active", on);
    localStorage.setItem(KEY, on ? "1" : "0");
    setTimeout(() => { editor.refresh(); cm?.refresh(); }, 0);
  }

  // drag the bar between the two sheets
  handle?.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const box = wrap.getBoundingClientRect();
    const move = (ev) => {
      const share = Math.min(0.8, Math.max(0.2, (box.right - ev.clientX) / box.width));
      wrap.style.setProperty("--sheet2-w", (share * 100).toFixed(1) + "%");
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      localStorage.setItem(KEY + "-w", wrap.style.getPropertyValue("--sheet2-w"));
      editor.refresh(); cm?.refresh();
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  });
  const w = localStorage.getItem(KEY + "-w");
  if (w) wrap.style.setProperty("--sheet2-w", w);

  button?.addEventListener("click", () => show(!open));
  if (localStorage.getItem(KEY) === "1") show(true);

  return {
    toggle: () => { show(!open); (open ? cm : editor).focus(); },
    get cm() { return cm; },
  };
}
