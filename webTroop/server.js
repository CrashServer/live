import { WebSocketServer, WebSocket } from 'ws';
import { spawn } from 'child_process';
import * as crashlog from './crashlog.js';   // logs/live-AAAAMMJJ.log : stderr de FoxDot, sa sortie, scsynth qui tombe, le code joué
import path from 'path';
import { promises as fs, existsSync } from 'fs';
import { SerialPort } from 'serialport';

// Fonction pour charger le fichier de configuration
async function loadConfig(){
  try {
    const configPath = path.resolve('./crash_config.json');
    const configFile = await fs.readFile(configPath, 'utf-8');
    return JSON.parse(configFile);
    // return config
  } catch(error) {
    throw new Error("Erreur dans la récupération du fichier de config", error.message)
  }
}

// Fonction pour initialiser la connexion série Arduino
async function initArduino() {
  try {
    // Lister les ports série disponibles
    const ports = await SerialPort.list();

    // Chercher l'Arduino (souvent /dev/ttyUSB* ou /dev/ttyACM* sur Linux)
    let arduinoPort = ports.find(port =>
      port.path.includes('ttyUSB') ||
      port.path.includes('ttyACM') ||
      port.manufacturer?.includes('Arduino') ||
      port.manufacturer?.includes('Arduino')
    );

    if (!arduinoPort) {
      console.log('Arduino non trouvé automatiquement. Essai avec /dev/ttyUSB0...');
      arduinoPort = { path: '/dev/ttyUSB0' };
    }

    const arduino = new SerialPort({
      path: arduinoPort.path,
      baudRate: 115200,
      autoOpen: false
    });

    return new Promise((resolve, reject) => {
      arduino.open((err) => {
        if (err) {
          console.error('Erreur de connexion Arduino:', err.message);
          resolve(null); // Continuer sans Arduino
        } else {
          console.log('Arduino connecté avec succès!');
          resolve(arduino);
        }
      });
    });

  } catch (error) {
    console.error('Erreur lors de l\'initialisation Arduino:', error.message);
    return null;
  }
}

// Variables pour le cooldown Arduino
let lastArduinoSend = 0;
const ARDUINO_COOLDOWN = 300; // 300ms de cooldown entre les envois
let arduino = null;

// Fonction pour envoyer un caractère à l'Arduino avec cooldown simple
function sendToArduino(arduino, character) {
  const now = Date.now();

  // Vérifier le cooldown - ignorer si trop récent
  if (now - lastArduinoSend < ARDUINO_COOLDOWN) {
    return;
  }

  if (arduino && arduino.isOpen) {
    arduino.write(character, (err) => {
      if (err) {
        console.error('Erreur envoi Arduino:', err.message);
      } else {

        // Flush pour s'assurer que les données sont envoyées immédiatement
        arduino.flush((flushErr) => {
          if (flushErr) {
            console.error('Erreur flush Arduino:', flushErr.message);
          }
        });
      }
    });

    // Mettre à jour le timestamp du dernier envoi
    lastArduinoSend = now;
  }
}

// Fonction pour mapper les userNames aux caractères
function getUserCharacter(userName) {
  if (!userName) return null;

  const userMap = {
    'zbdm': 'v',
    'svdk': 'z',
    'server': 's'
  };

  return userMap[userName] || null;
}

// Fonction pour mapper le pourcentage CPU aux caractères Arduino
function getCpuCharacter(cpuPercent) {
  if (cpuPercent < 15) return 'a';      // 0-20%
  else if (cpuPercent < 25) return 'b'; // 20-40%
  else if (cpuPercent < 42) return 'c'; // 40-60%
  else if (cpuPercent < 60) return 'd'; // 60-80%
  else if (cpuPercent < 80) return 'e'; // 80-100%
  else return 'f';                       // 100%+
}

// Variables pour le CPU tracking
let lastCpuLevel = -1;
let lastCpuSend = 0;
const CPU_COOLDOWN = 1000; // 1 seconde entre les mises à jour CPU

// Variables pour la gestion du bouton Arduino
let buttonBuffer = '';
let writeFoxdotRef = () => false;   // set once FoxDot is started (writeFoxdot, in the startup below)
let serverState = false; // État actuel du serveur FoxDot
let lastButtonAction = 0;
const BUTTON_COOLDOWN = 2000; // 2 secondes entre les actions du bouton

// Recording state
let isRecording = false;
let recordingBpm = 120;
let recordingStartTime = 0;
let recordingEvents = [];
let recordingSectionGap = 4; // beats gap to split sections (1, 2, 4, 8)

// Fonction pour envoyer l'état CPU à l'Arduino
function sendCpuToArduino(arduino, cpuPercent) {
  const now = Date.now();
  const cpuChar = getCpuCharacter(cpuPercent);

  // Ne pas envoyer si même niveau ou si cooldown actif
  if (cpuChar === lastCpuLevel || now - lastCpuSend < CPU_COOLDOWN) {
    return;
  }

  if (arduino && arduino.isOpen) {
    arduino.write(cpuChar, (err) => {
      if (err) {
        console.error('Erreur envoi CPU Arduino:', err.message);
      } else {

        arduino.flush((flushErr) => {
          if (flushErr) {
            console.error('Erreur flush CPU Arduino:', flushErr.message);
          }
        });
      }
    });

    lastCpuLevel = cpuChar;
    lastCpuSend = now;
  }
}

// Fonction pour gérer les commandes du bouton Arduino
function handleButtonCommand(command) {
  const now = Date.now();

  // Vérifier le cooldown pour éviter les activations multiples
  if (now - lastButtonAction < BUTTON_COOLDOWN) {
    console.log(`Bouton ignoré (cooldown actif: ${BUTTON_COOLDOWN - (now - lastButtonAction)}ms restantes)`);
    return;
  }

  if (command === 'activate' && !serverState) {
    console.log('🟢 Activation du serveur FoxDot via bouton Arduino');
    if (!writeFoxdotRef('activateServer()' + '\n' + '\n')) return;
    serverState = true;
    lastButtonAction = now;
  } else if (command === 'deactivate' && serverState) {
    console.log('🔴 Désactivation du serveur FoxDot via bouton Arduino');
    if (!writeFoxdotRef('soff()' + '\n' + '\n')) return;
    serverState = false;
    lastButtonAction = now;
  } else {
    console.log(`Commande bouton '${command}' ignorée (état serveur: ${serverState ? 'activé' : 'désactivé'})`);
  }
}

// Fonction pour traiter les données série de l'Arduino
function processArduinoData(data) {
  const chars = data.toString();

  for (let char of chars) {
    // Filtrer seulement les caractères 's' et 'c' du bouton
    if (char === 's' || char === 'c') {
      buttonBuffer += char;

      // Détecter la séquence d'activation (10 's' consécutifs)
      if (buttonBuffer.endsWith('ssssssssss')) { // 10 's'
        console.log('🔘 Séquence d\'activation détectée du bouton Arduino');
        handleButtonCommand('activate');
        buttonBuffer = ''; // Reset buffer
      }
      // Détecter la séquence de désactivation (10 'c' consécutifs)
      else if (buttonBuffer.endsWith('cccccccccc')) { // 10 'c'
        console.log('🔘 Séquence de désactivation détectée du bouton Arduino');
        handleButtonCommand('deactivate');
        buttonBuffer = ''; // Reset buffer
      }

      // Limiter la taille du buffer pour éviter l'accumulation
      if (buttonBuffer.length > 20) {
        buttonBuffer = buttonBuffer.slice(-10); // Garder les 10 derniers caractères
      }
    }
    // Ignorer les autres caractères (users codes, etc.)
  }
}

// Les données CPU sont maintenant reçues via les messages WebSocket du crashPanel

(async () => {
  const config = await loadConfig();
  const PROJECT_ROOT = path.resolve(config.FOXDOT_PATH, '..');
  const isArduinoEnabled = config.ARDUINO;

  // Initialiser la connexion Arduino
  if (isArduinoEnabled){
    arduino = await initArduino();
  } else {
    arduino = null;
    console.log('Arduino désactivé dans la configuration.');
  }

  // Lancer FoxDot — use venv python if available, fallback to system python
  const __dirname = path.dirname(new URL(import.meta.url).pathname);
  const venvPython = process.platform === 'win32'
    ? path.join(__dirname, '..', 'venv', 'Scripts', 'python.exe')
    : path.join(__dirname, '..', 'venv', 'bin', 'python');
  const pythonExe = existsSync(venvPython) ? venvPython : 'python3';
  // FoxDot is started again when it exits. Before, a dead FoxDot left its stdin closed and the next
  // evaluate_code (or Arduino button) write threw an unhandled EPIPE 'error' event: Node exited and
  // every client lost the log, recording and YouTube relay.
  let foxdot = null;
  let foxdotAlive = false;
  let foxdotStartedAt = 0;
  let foxdotRetry = 1000;
  let shuttingDown = false;
  const startFoxDot = () => {
    const proc = spawn(pythonExe, ['-m', 'FoxDot', '-p'], {
      cwd: config.FOXDOT_PATH,
      env: {...process.env, PYTHONUNBUFFERED: '1'}
    });
    foxdot = proc;
    foxdotAlive = true;
    foxdotStartedAt = Date.now();
    console.log('FoxDot démarré', proc.pid);
    crashlog.watch(proc, (t) => broadcastLog(t));
    proc.stdin.on('error', (e) => console.error('FoxDot stdin :', e.message));
    proc.stdout.on('data', onFoxdotStdout);
    let gone = false;
    const onGone = (why) => {
      if (gone || foxdot !== proc) return;
      gone = true;
      foxdotAlive = false;
      flushFoxdotStdout();
      if (shuttingDown) return;
      // a FoxDot that ran a while restarts at once; one that dies at startup waits longer each time
      foxdotRetry = (Date.now() - foxdotStartedAt > 30000) ? 1000 : Math.min(foxdotRetry * 2, 15000);
      const msg = `FoxDot s'est arrêté (${why}) : redémarrage dans ${foxdotRetry / 1000} s\n`;
      console.error(msg.trim());
      broadcastLog(msg, 'red');
      setTimeout(startFoxDot, foxdotRetry);
    };
    proc.on('error', (e) => onGone(e.message));   // spawn failed: 'exit' may never come
    proc.on('exit', (code, sig) => onGone(sig ? `signal ${sig}` : `code ${code}`));
  };
  const writeFoxdot = (text) => {
    if (!foxdotAlive || !foxdot || !foxdot.stdin.writable) {
      broadcastLog("FoxDot ne tourne pas : code non envoyé (il redémarre)\n", 'red');
      return false;
    }
    foxdot.stdin.write(text);
    return true;
  };

  // ── evaluation feedback for the editor (src/js/liveMarks.js) ─────────────────────────
  // FoxDot runs the stdin blocks in order: a traceback that follows an evaluation within 2 s is that
  // evaluation's. Its sender gets the line (in the block) and the message: eval_error.
  // Queued code (Ctrl+Shift+Enter, data.quant) is scheduled by FoxDot itself on the beat (`at`), and
  // reports through one-line markers: __QOK__:id / __QERR__:id:line:message.
  let lastEval = null;          // { id, user, t }
  let errCapture = null;        // { ev, text, timer }
  let quietUntil = 0;           // a queued evaluation's traceback: already reported by its marker
  const queuedEvals = new Map(); // evalId -> { code, userName, userColor, quant } until FoxDot plays it
  let qHelperProc = null;       // the FoxDot process the helper below was sent to
  const Q_HELPER = [
    'def _wt_qrun(_c, _i):',
    '    _f = Clock.now_flag',
    '    Clock.now_flag = True',   // a player started here starts on this beat, not on the bar after
    '    try:',
    '        _r = str(execute(_c, verbose=False, verbose_error=False))',
    '    finally:',
    '        Clock.now_flag = _f',
    '    if _r.startswith("Traceback"):',
    '        _m = [_l for _l in _r.split("\\n") if _l.strip()]',
    '        _n = [_l for _l in _m if \'File "FoxDot", line \' in _l]',
    '        print("__QERR__:%s:%s:%s" % (_i, _n[0].split("line ")[1].split(",")[0].strip() if _n else 0, _m[-1].strip()))',
    '        print(_r)',
    '    else:',
    '        print("__QOK__:%s" % _i)',
    'def _wt_q(_c, _i, _at):',
    '    Clock.schedule(lambda: _wt_qrun(_c, _i), max(_at, Clock.now()), is_priority=True)',
  ].join('\n');
  const broadcastJson = (obj) => {
    const msg = JSON.stringify(obj);
    wss.clients.forEach((c) => { if (c.readyState === 1) c.send(msg); });
  };
  const sendEvalError = (evalId, user, line, message) =>
    broadcastJson({ type: 'eval_error', evalId, user, line, message });
  const finishErrCapture = () => {
    const cap = errCapture; errCapture = null;
    if (!cap) return;
    const lines = cap.text.split('\n').filter((l) => l.trim());
    const at = lines.find((l) => /File "FoxDot", line \d+/.test(l));   // the first: the evaluated block's frame
    sendEvalError(cap.ev.id, cap.ev.user, at ? +at.match(/line (\d+)/)[1] : 0, (lines[lines.length - 1] || 'error').trim());
  };
  const noteFoxdotOutput = (shown) => {
    if (errCapture) {
      errCapture.text += '\n' + shown;
      clearTimeout(errCapture.timer);
      errCapture.timer = setTimeout(finishErrCapture, 150);
      return;
    }
    const i = shown.indexOf('Traceback');
    if (i < 0 || Date.now() < quietUntil || !lastEval || Date.now() - lastEval.t > 2000) return;
    errCapture = { ev: lastEval, text: shown.slice(i), timer: setTimeout(finishErrCapture, 150) };
    lastEval = null;
  };
  // log, crashlog and code recording: when the code is played (at once, or on its beat if queued)
  const codePlayed = (code, userName, userColor, prefix = '') => {
    const attackRequest = (code.trim().startsWith('lost') || code.trim().startsWith("attack") || code.trim().startsWith('chaos') || code.trim().startsWith('compose')) ? userName : "";
    // Strip internal sequencing commands from log output
    const logCode = code.split('\n').filter(l => !l.trim().startsWith('_seq_')).join('\n').trim();
    if (logCode) {
      broadcastLog(`${(userName!=undefined) ? userName : ""}${prefix}: ${logCode}\n`, userColor, attackRequest);
    }
    crashlog.code(userName, code);
    // Capture code during recording - without the internal _seq_ lines (as in the log): #@ sections
    // add _seq_cancel()/_seq_schedule(beats, id), and replaying those stale ids from the recorded
    // script only left dead Clock callbacks
    if (isRecording && logCode) {
      recordingEvents.push({
        timeMs: Date.now() - recordingStartTime,
        code: logCode
      });
    }
  };
  const stopAll = () => {
    shuttingDown = true;
    try { foxdot?.kill(); } catch { /* déjà parti */ }
    process.exit(0);
  };
  writeFoxdotRef = writeFoxdot;
  process.on('SIGTERM', stopAll);
  process.on('SIGINT', stopAll);

// Écouter les données série de l'Arduino pour les commandes du bouton
if (arduino && arduino.isOpen) {
  arduino.on('data', (data) => {
    processArduinoData(data);
  });

  arduino.on('error', (err) => {
    console.error('Erreur série Arduino:', err.message);
  });

  console.log('Écoute des commandes bouton Arduino activée');
}

// Créer serveur WebSocket
const wss = new WebSocketServer({ port: 1234 });

// SuperCollider up or not (crashlog asks it /status every 2 s): sent when it changes, and to each new page
let scUp = null;
setInterval(() => {
  const up = crashlog.scsynthUp();
  if (up === scUp) return;
  scUp = up;
  const msg = JSON.stringify({ type: 'sc_status', up });
  wss.clients.forEach((c) => { if (c.readyState === 1) c.send(msg); });
}, 2000).unref();

wss.on('connection', (ws, req) => {
  console.log('Nouveau client connecté');
  if (scUp !== null) ws.send(JSON.stringify({ type: 'sc_status', up: scUp }));
  // Gérer les messages pour FoxDot
  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message.toString());
      if (data.type === 'evaluate_code' && typeof data.code === 'string') {
        const {code, userName, userColor} = data;
        const evalId = String(data.evalId || '').replace(/[^\w-]/g, '').slice(0, 40);
        const at = Number(data.at);
        if (data.quant && Number.isFinite(at)) {
          // queued: FoxDot plays it on beat `at`; logged and recorded then (__QOK__ / __QERR__)
          const id = evalId || `q${Date.now()}`;
          if (qHelperProc !== foxdot && writeFoxdot(Q_HELPER + '\n\n')) qHelperProc = foxdot;
          queuedEvals.set(id, { code, userName, userColor, quant: parseInt(data.quant, 10) || 0 });
          if (queuedEvals.size > 200) queuedEvals.delete(queuedEvals.keys().next().value);
          writeFoxdot(`_wt_q(${JSON.stringify(code)}, "${id}", ${at})\n\n`);
        } else {
          codePlayed(code, userName, userColor);
          lastEval = evalId ? { id: evalId, user: userName, t: Date.now() } : null;
          writeFoxdot(code + '\n' + '\n');
        }
      } else if (data.type === 'cpu_data' && arduino && arduino.isOpen) {
        // Recevoir les données CPU du crashPanel et les envoyer à l'Arduino
        const {cpu} = data;
        if (typeof cpu === 'number' ) {
          sendCpuToArduino(arduino, cpu);
        }
      } else if (data.type && data.type.startsWith('yt_')) {
        // Route YouTube commands to all connected clients (video popup + crashpanel)
        broadcastToClients(wss, message.toString());
      } else if (data.type === 'save_file') {
        console.log('Sauvegarde du fichier:', data.filename);
        const {filename, content} = data;
        const bank = path.join(PROJECT_ROOT, 'codeBank');
        const filePath = path.resolve(bank, String(filename || ''));
        if (!filePath.startsWith(bank + path.sep)) {      // no ../ out of codeBank
          broadcastLog(`Nom de fichier refusé: ${filename}\n`, 'red');
          return;
        }
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await fs.writeFile(filePath, content, 'utf-8');
        broadcastLog(`Fichier sauvegardé: ${filename}\n`, 'green');
      }
    } catch (e) {
      // Ignorer les messages non-JSON (messages Y.js)
    }
  });
  ws.on('close', () => {
    console.log('Client déconnecté');
  });
});

// Logs FoxDot : sa sortie lue ligne par ligne. Un morceau de stdout peut contenir plusieurs lignes, des
// marqueurs (__SEQ_NEXT__...) mêlés au log ou coupés en deux : traité en bloc, le premier marqueur
// trouvé faisait jeter tout le reste du morceau (lignes de log et déclenchements de sections perdus).
const handleFoxdotMarker = (line) => {
    // a queued evaluation was played on its beat (see Q_HELPER)
    const q = line.match(/^__Q(OK|ERR)__:([\w-]+)(?::(\d+):(.*))?$/);
    if (q) {
      const [, kind, id, ln, msg] = q;
      const e = queuedEvals.get(id);
      queuedEvals.delete(id);
      if (e) codePlayed(e.code, e.userName, e.userColor, ` ⏱${e.quant}`);
      if (kind === 'ERR') {
        quietUntil = Date.now() + 500;   // its traceback follows in the log: not another evaluation's
        sendEvalError(id, e?.userName, parseInt(ln, 10) || 0, msg);
      }
      return true;
    }

    // Detect section sequencing trigger marker from FoxDot
    const seqMatch = line.match(/__SEQ_NEXT__:(\d+)/);
    if (seqMatch) {
      const seqId = parseInt(seqMatch[1]);
      wss.clients.forEach(client => {
        if (client.readyState === 1) {
          client.send(JSON.stringify({
            type: 'seq_next',
            seqId: seqId
          }));
        }
      });
      return true; // a marker: not shown in the logs
    }

    // Detect compose start marker from FoxDot
    const composeMatch = line.match(/__COMPOSE_START__:(\w+)/);
    if (composeMatch) {
      const sectionName = composeMatch[1];
      wss.clients.forEach(client => {
        if (client.readyState === 1) {
          client.send(JSON.stringify({
            type: 'compose_start',
            section: sectionName
          }));
        }
      });
      return true;
    }

    // Detect recording start marker — format: __REC_START__:bpm or __REC_START__:bpm:gap
    const recStartMatch = line.match(/__REC_START__:(\d+)(?::(\d+))?/);
    if (recStartMatch) {
      isRecording = true;
      recordingBpm = parseInt(recStartMatch[1]);
      recordingSectionGap = recStartMatch[2] ? parseInt(recStartMatch[2]) : 4;
      recordingStartTime = Date.now();
      recordingEvents = [];
      console.log(`Recording started at ${recordingBpm} BPM, section gap: ${recordingSectionGap} beats`);
      wss.clients.forEach(c => {
        if (c.readyState === 1) c.send(JSON.stringify({ type: 'rec_state', recording: true, bpm: recordingBpm }));
      });
      return true;
    }

    // Detect recording stop marker
    const recStopMatch = line.match(/__REC_STOP__:(.*)/);
    if (recStopMatch !== null && isRecording) {
      isRecording = false;
      const rawName = recStopMatch[1].trim();
      processRecording(rawName, recordingBpm, recordingEvents);
      wss.clients.forEach(c => {
        if (c.readyState === 1) c.send(JSON.stringify({ type: 'rec_state', recording: false }));
      });
      return true;
    }

    // Detect stem-recording markers — format: __STEMS_START__:session:variation:Nb:Np
    const stemsStartMatch = line.match(/__STEMS_START__:([^:\s]+):([^:\s]+):(\d+)b:(\d+)p/);
    if (stemsStartMatch) {
      const [, session, variation, bars, players] = stemsStartMatch;
      wss.clients.forEach(c => {
        if (c.readyState === 1) c.send(JSON.stringify({
          type: 'stems_state', recording: true,
          session, variation, bars: parseInt(bars), players: parseInt(players),
        }));
      });
      return true;
    }
    const stemsStopMatch = line.match(/__STEMS_STOP__:([^:\s]+):([^:\s]+):(\d+)b/);
    if (stemsStopMatch) {
      const [, session, variation, bars] = stemsStopMatch;
      wss.clients.forEach(c => {
        if (c.readyState === 1) c.send(JSON.stringify({
          type: 'stems_state', recording: false,
          session, variation, bars: parseInt(bars),
        }));
      });
      return true;
    }

    return false;
};
const handleFoxdotText = (text) => {
  try {
    const shown = text.split('\n').filter((line) => !handleFoxdotMarker(line)).join('\n');
    if (shown.trim()) { noteFoxdotOutput(shown); broadcastLog(shown); }
  } catch (e) {
    console.error('Erreur lors de l\'envoi des logs:', e);
  }
};
let foxdotPartial = '';   // a line not finished yet
let foxdotPartialTimer = null;
const flushFoxdotStdout = () => {
  clearTimeout(foxdotPartialTimer);
  foxdotPartialTimer = null;
  if (foxdotPartial) { const t = foxdotPartial; foxdotPartial = ''; handleFoxdotText(t); }
};
const onFoxdotStdout = (data) => {
  const buf = foxdotPartial + data.toString();
  const cut = buf.lastIndexOf('\n');
  foxdotPartial = buf.slice(cut + 1);
  if (cut >= 0) handleFoxdotText(buf.slice(0, cut + 1));
  // a prompt or a print without a newline: shown after a short wait rather than held back
  clearTimeout(foxdotPartialTimer);
  foxdotPartialTimer = foxdotPartial ? setTimeout(flushFoxdotStdout, 80) : null;
};

startFoxDot();

// Logs de console de FoxDot
function broadcastLog(message, color=null, attackRequest="") {

  // Nettoyer le message (enlever les sauts de ligne, espaces inutiles)
  const cleanMessage = message.trim();

  // Regex plus flexible pour capturer différents formats
  const userLogMatch = cleanMessage.match(/(SERVER|zbdm|svdk)\s*:\s*(.+)/);

  if (userLogMatch) {
    const userName = userLogMatch[1];

    // Envoyer le caractère correspondant à l'Arduino
    const userChar = getUserCharacter(userName.toLowerCase());
    if (userChar && arduino && arduino.isOpen) {
      sendToArduino(arduino, userChar);
    }
  }

  const messageObj = {
    type: 'foxdot_log',
    data: message,
    color: color,
    attackRequestName: attackRequest
  };

  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(messageObj));
    }
  });
}

// Recording: quantize captured events into #@ script
async function processRecording(rawName, bpm, events) {
  if (events.length === 0) {
    broadcastLog('Recording empty, nothing saved\n', 'red');
    return;
  }

  const now = new Date();
  const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, '');
  const fileName = rawName || `recorded_${timeStr}`;

  const msPerBeat = 60000 / bpm;
  const beatEvents = events.map(e => ({
    beat: e.timeMs / msPerBeat,
    code: e.code
  }));

  // Group events into sections by gap
  const SECTION_GAP = recordingSectionGap;
  const sectionNames = ['intro', 'build', 'peak', 'break', 'drop', 'outro'];
  const sections = [];
  let currentSection = { codes: [beatEvents[0].code], startBeat: 0 };
  let sectionCounter = 0;

  for (let i = 1; i < beatEvents.length; i++) {
    const gap = beatEvents[i].beat - beatEvents[i - 1].beat;
    if (gap > SECTION_GAP) {
      const rawDur = beatEvents[i].beat - currentSection.startBeat;
      currentSection.dur = snapDuration(rawDur);
      currentSection.name = sectionCounter < sectionNames.length
        ? sectionNames[sectionCounter] : `part${sectionCounter + 1}`;
      sections.push(currentSection);
      sectionCounter++;
      currentSection = { codes: [], startBeat: beatEvents[i].beat };
    }
    currentSection.codes.push(beatEvents[i].code);
  }
  // Last section
  currentSection.dur = 16;
  currentSection.name = sectionCounter < sectionNames.length
    ? sectionNames[sectionCounter] : `part${sectionCounter + 1}`;
  sections.push(currentSection);

  // Build script
  let script = `# ${fileName}\n# recorded\n\n`;
  for (const sec of sections) {
    script += `#@${sec.name}(${sec.dur})\n`;
    script += sec.codes.join('\n') + '\n\n';
  }
  script += '#@endfade(16)\n';

  // Save file
  // const filePath = path.join(PROJECT_ROOT, 'codeBank', `${fileName}.py`);
  try {
    // await fs.writeFile(filePath, script, 'utf-8');
    // console.log(`Recording saved: ${filePath}`);
    // foxdot.stdin.write('storageAttack.compileAttack()\n\n');
    // broadcastLog(`Recording saved: ${fileName}.py\n`, 'green');

    // Send script to editor
    wss.clients.forEach(client => {
      if (client.readyState === 1) {
        client.send(JSON.stringify({
          type: 'rec_script',
          content: script
        }));
      }
    });
  } catch (err) {
    console.error('Error saving recording:', err.message);
    broadcastLog(`Error saving recording: ${err.message}\n`, 'red');
  }
}

function snapDuration(rawBeats) {
  const snaps = [4, 8, 16, 32, 64];
  let closest = snaps[0];
  let minDiff = Math.abs(rawBeats - snaps[0]);
  for (const s of snaps) {
    const diff = Math.abs(rawBeats - s);
    if (diff < minDiff) {
      minDiff = diff;
      closest = s;
    }
  }
  return closest;
}

function broadcastToClients(wss, rawMessage) {
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(rawMessage);
    }
  });
}

console.log('Serveur démarré sur le port 1234');
})();
