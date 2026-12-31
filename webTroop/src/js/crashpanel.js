import { EventEmitter } from './eventBus.js';
import { playersList, updatePlayersList, toggleRecording } from './functionUtils.js';
import { visualMode } from './visualMode.js';
import { beat as scBeat } from './scStatus.js';
import { patternLog } from './patternLog.js';

const configRequest = await fetch('../../crash_config.json' );
  if (!configRequest.ok) {
    throw new Error(`HTTP error! status: ${configRequest.status}`);
  }
const config = await configRequest.json();

// Toggle Crash Panel
const crashPanel = document.getElementById('crashPanel')
const crashPanelToggle = document.getElementById('crashPanelToggle');
const crashPanelTitle = document.getElementById('crashPanelTitle');
const todoList = document.querySelector('.todo-list');
const showTodo = config.showTodo ?? false;
const recordButton = document.getElementById('recording');

// Cached WS-update targets (queried once, not on every message)
const _elScale     = document.getElementById('scale');
const _elRoot      = document.getElementById('root');
const _elBpm       = document.getElementById('bpm');
const _elChrono    = document.getElementById('chrono');
const _elMasterFx  = document.getElementById('masterFx');
const _elHelp      = document.getElementById('help');
const _elCpu       = document.getElementById('cpu');
const _elSceneName = document.getElementById('sceneName');
const _elSceneTime = document.getElementById('sceneTime');
const _elPlayers   = document.getElementById('players');

let isResizing = false;
let startX;
let startWidth;
let sceneName = "";
let sceneIntervalId = null;
let tapTimes = [];
let calculatedBPM = 0;
let tapTimeout = null;
let isRecording = false;
const folder = config.RECORDING_PATH ?? null

recordButton.addEventListener('click', () => {
  isRecording = !isRecording;
    if (isRecording) {
      recordButton.classList.add('recording-active');
      recordButton.title = 'Rec audio: recording… click to stop';   // icon button: state in the tooltip
      toggleRecording(wsServer, true, folder);
    } else {
      recordButton.classList.remove('recording-active');
      recordButton.title = 'Rec audio: record the master output to a .wav (click to start / stop)';
      toggleRecording(wsServer, false);
    }
});

// Video window - opened via FoxDot command
if (!showTodo) {
    todoList.style.display = 'none';
}

crashPanel.addEventListener('mousedown', function(e) {
    const rect = crashPanel.getBoundingClientRect();
    if (e.clientX > rect.right - 10 && e.clientX < rect.right) {
        isResizing = true;
        startX = e.clientX;
        startWidth = rect.width;
    }
});

document.addEventListener('mousemove', function(e) {
    if (!isResizing) return;
    const width = startWidth + (e.clientX - startX);
    crashPanel.style.width = `${width}px`;
}, { passive: true });

document.addEventListener('mouseup', function() {
    if (isResizing) {
        // Sauvegarder la largeur finale dans localStorage
        localStorage.setItem('crashPanelWidth', crashPanel.style.width);
    }
    isResizing = false;
});

crashPanelToggle.addEventListener('change', () => {
  if (crashPanelToggle.checked) {
    crashPanel.style.display = 'block';
    localStorage.setItem('crashPanelVisible', 'true');
  }
  else {
    crashPanel.style.display = 'none';
    localStorage.setItem('crashPanelVisible', 'false');
  }
})

const crashPanelVisible = localStorage.getItem('crashPanelVisible');
if (crashPanelVisible === 'true') {
    crashPanel.style.display = 'block';
    crashPanelToggle.checked = true;
} else {
    crashPanel.style.display = 'none';
    crashPanelToggle.checked = false;
}

// Restaurer la largeur sauvegardée
const savedWidth = localStorage.getItem('crashPanelWidth');
if (savedWidth) {
    crashPanel.style.width = savedWidth;
}

// Reconnecting WebSocket wrapper with exponential backoff.
// Starts at 2 s, caps at 30 s.  Proxy keeps .send() / .readyState safe to call
// even while the underlying socket is down.
function makeReconnectingWs(url, onmessage, label) {
    let socket = null;
    let delay = 2000;

    const proxy = {
        get readyState() { return socket ? socket.readyState : WebSocket.CLOSED; },
        send(data) {
            if (socket && socket.readyState === WebSocket.OPEN) socket.send(data);
        },
    };

    function connect() {
        socket = new WebSocket(url);
        socket.onopen    = () => { delay = 2000; };
        socket.onmessage = onmessage;
        socket.onclose   = () => setTimeout(connect, delay = Math.min(delay * 1.5, 30000));
        socket.onerror   = () => socket.close();
    }
    connect();
    return proxy;
}

// FoxDot WebSocket (port 20000) — BPM, CPU, beat, players, root, scale, etc.
const ws = makeReconnectingWs(
    `ws://${config.HOST_IP}:20000`,
    function(event) {
        const data = JSON.parse(event.data);
        switch (data.type) {
            case 'scale':
                _elScale.textContent = data.scale;
                updatePianoKeys(data.scale, _elRoot.textContent);
                break;
            case 'root':
                _elRoot.textContent = data.root;
                updatePianoKeys(_elScale.textContent, data.root);
                break;
            case 'cpu':
                updateCpu(data.cpu);
                wsServer.send(JSON.stringify({ type: 'cpu_data', cpu: data.cpu }));
                break;
            case 'bpm':
                EventEmitter.emit('foxdot_bpm', data.bpm);
                visualMode.setBpm(data.bpm);
                _elBpm.textContent = data.bpm;
                break;
            case 'serverState':
                updateCrashPanelTitle(data.serverState);
                break;
            case 'beat':
                scBeat();
                EventEmitter.emit('foxdot_beat', data.beat);
                updateBeat(data.beat);
                patternLog.setBeat(data.beat);
                visualMode.setBeat(data.beat, data.playerNext, data.lat);
                if (data.playerSteps) {
                    visualMode.setPlayerSteps(data.playerSteps);
                    patternLog.setPlayerSteps(data.playerSteps);
                }
                break;
            case 'chrono':
                _elChrono.textContent = formatTime(data.chrono);
                break;
            case 'players':
                formatPlayers(data.players);
                // Forward parsed player data to visual mode
                try {
                    const parsedPlayers = {};
                    for (const ply of data.players) {
                        const p = JSON.parse(ply);
                        parsedPlayers[p.player] = p;
                    }
                    visualMode.setPlayers(parsedPlayers);
                    EventEmitter.emit('foxdot_players', Object.values(parsedPlayers));
                    patternLog.setPlayers(Object.values(parsedPlayers));
                } catch (_) {}
                break;
            case 'masterFx': {
                const off = new Set(data.masterFxOff || []);
                _elMasterFx.innerHTML = '';
                const frag = document.createDocumentFragment();
                Object.keys(data.masterFx).forEach(fx => {
                    const fxDiv = document.createElement('span');
                    fxDiv.className = 'master-fx-item' + (off.has(fx) ? ' off' : '');
                    fxDiv.dataset.fx = fx;
                    fxDiv.textContent = fx;
                    fxDiv.title = off.has(fx)
                        ? `${fx} (bypassed): click to turn back on, shift-click to remove`
                        : `${fx}: click to bypass, shift-click to remove`;
                    frag.appendChild(fxDiv);
                });
                _elMasterFx.appendChild(frag);
                break;
            }
            case 'help': {
                _elHelp.textContent = data.help;
                _elHelp.style.height = _elHelp.scrollHeight + 'px';
                break;
            }
            case 'sceneName':
                formatSceneName(data.sceneName);
                break;
            default:
                break;
        }
    }
);

let videoWindow = null;

function openVideoWindow(videoId) {
    if (!videoWindow || videoWindow.closed) {
        const url = videoId ? `/video.html?v=${videoId}` : '/video.html';
        videoWindow = window.open(url, 'crashtroop-video', 'width=640,height=400,resizable=yes');
    } else {
        videoWindow.focus();
    }
}

// webTroop main server (port 1234) — forwards CPU data to Arduino, receives yt_ video commands
// Master FX: click = bypass / restore (settings kept), shift-click = remove.
// The list is rebuilt every refresh, so the click is handled once on the container.
_elMasterFx.addEventListener('click', (e) => {
    const item = e.target.closest('.master-fx-item');
    if (!item || !item.dataset.fx) return;
    const name = item.dataset.fx.replace(/[^\w:]/g, '');
    const code = e.shiftKey ? `masterFx("${name}", remove=True)` : `masterFx("${name}")`;
    wsServer.send(JSON.stringify({ type: 'evaluate_code', code }));
    item.classList.toggle('off', !e.shiftKey && !item.classList.contains('off'));   // instant feedback until the next refresh
    if (e.shiftKey) item.remove();
});

const wsServer = makeReconnectingWs(
    `ws://${config.HOST_IP}:1234`,
    function(event) {
        try {
            const data = JSON.parse(event.data);
            if (data.type === 'yt_open_window') openVideoWindow(data.videoId);
        } catch (_) {}
    }
);

const _elPianoRoll = document.getElementById('piano-roll');
_elRoot.addEventListener('click', () => {
    _elPianoRoll.classList.toggle('hidden');
});


function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
    const remainingSeconds = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${minutes}:${remainingSeconds}`;
}

// Each #beat-N holds a label and a fill bar (built once). Only the bar's transform and the label's
// text change, and only when the whole-beat value changes: no gradient repaint at every tick.
const _beatEls = {};
function _beatEl(n) {
    if (_beatEls[n] !== undefined) return _beatEls[n];
    const div = document.getElementById(`beat-${n}`);
    if (!div) return (_beatEls[n] = null);
    div.textContent = '';
    const label = document.createElement('span'); label.className = 'beat-label';
    const fill = document.createElement('span'); fill.className = 'beat-fill';
    div.append(label, fill);
    return (_beatEls[n] = { label, fill, last: -1 });
}
function updateBeat(actualbeat) {
    // Publish the raw fractional beat. The DOM readout below rounds it to
    // whole beats for display; consumers that need real timing (the Alt+T
    // automation recorder) must not have to scrape that back out.
    EventEmitter.emit('beat', actualbeat);
    for (const beatInter of [8, 16, 32, 64]) {
        const el = _beatEl(beatInter);
        if (!el) continue;
        const beat = Math.ceil(actualbeat % beatInter);
        if (beat === el.last) continue;
        el.last = beat;
        el.fill.style.transform = `scaleX(${beat / beatInter})`;
        el.label.textContent = `${beat}/${beatInter}`;
    }
}

function updateCpu(usagePercent){
    const cpuDiv = _elCpu;
    // Définir les couleurs de la plage
    const green = "#515b54";
    const orange = "#FFAA44";
    const redWarm = "#FF5544";
    const redBright = "#FF0000"

    let borderColor;

    // Interpolation basée sur les plages
    if (usagePercent <= 30) {
        // calm: the theme's own "ok" colour (a fixed grey-green is unreadable on half the themes)
        borderColor = '';
    } else if (usagePercent <= 50) {
        // Entre orange et rouge
        borderColor = interpolateColor(orange, redWarm, (usagePercent - 30) / 20);
    } else {
        // Au-delà de 50%, rouge fixe
        borderColor = interpolateColor(redWarm, redBright, (usagePercent - 50) / 50);
    }

    // Mettre à jour la bordure et le texte
    // (only when it changes: a root custom property restyles the whole page, CodeMirror lines included)
    if (borderColor !== _lastCpuBorder) {
        _lastCpuBorder = borderColor;
        // on the panel only (its border and the CPU figure), not on :root: a root property
        // restyles the whole page, editors included, at every CPU report
        if (_elTopbar) {
            if (borderColor) _elTopbar.style.setProperty('--wt-cpu', borderColor);
            else _elTopbar.style.removeProperty('--wt-cpu');
        }
    }
    const cpuText = `${usagePercent}%`;
    if (cpuDiv.textContent !== cpuText) cpuDiv.textContent = cpuText;
}

let _lastCpuBorder = null;
const _elTopbar = document.getElementById('crashPanel');   // its border and the CPU figure

function interpolateColor(color1, color2, factor) {
    const c1 = parseInt(color1.slice(1), 16);
    const c2 = parseInt(color2.slice(1), 16);

    const r1 = (c1 >> 16) & 0xff, g1 = (c1 >> 8) & 0xff, b1 = c1 & 0xff;
    const r2 = (c2 >> 16) & 0xff, g2 = (c2 >> 8) & 0xff, b2 = c2 & 0xff;

    const r = Math.round(r1 + factor * (r2 - r1));
    const g = Math.round(g1 + factor * (g2 - g1));
    const b = Math.round(b1 + factor * (b2 - b1));

    return `#${(r << 16 | g << 8 | b).toString(16).padStart(6, '0')}`;
  }

// Stocker l'état précédent des players
let previousPlayersState = new Map();

function formatPlayers(message) {
    const players = message.map(ply => {
    const { player: id, name: synth, duration: duration, solo: solo } = JSON.parse(ply);

    // Convertir "MM:SS" en minutes
    const [minutes, seconds] = duration.split(':').map(Number);
    const totalMinutes = minutes + seconds/60;
    const durationColor = getDurationColor(totalMinutes);

    return {
    id,
    synth,
    duration,
    durationColor,
    solo
    };
    }).filter(p => p !== null);

    updatePlayersList(players.map(p => p.id));

    // Vérifier si un ou plusieurs joueurs ont `solo` à `true`
    const hasSolo = players.some(p => p.solo);

    const playersDiv = _elPlayers;
    const currentPlayerIds = new Set(players.map(p => p.id));
    const previousPlayerIds = new Set(previousPlayersState.keys());

    // Vérifier si la structure a changé (nouveaux joueurs, joueurs supprimés, ou changement de solo)
    const structureChanged =
        currentPlayerIds.size !== previousPlayerIds.size ||
        ![...currentPlayerIds].every(id => previousPlayerIds.has(id)) ||
        players.some(p => {
            const prev = previousPlayersState.get(p.id);
            return !prev || prev.synth !== p.synth || prev.solo !== p.solo;
        });

    if (structureChanged) {
        // Recréer tout le HTML si la structure a changé
        playersDiv.innerHTML = players.map(p => `
            <div class="player-line ${hasSolo && !p.solo ? 'player-solo' : ''}" data-player-id="${p.id}">
                <span class="player-id">${p.id}</span>
                <span class="player-synth" title="${p.synth}">${p.synth}</span>
                <span class="player-duration" style="color: ${p.durationColor}">${p.duration}</span>
            </div>
        `).join('');

        // Réattacher les event listeners
        playersDiv.querySelectorAll('.player-line').forEach(line => {
            line.addEventListener('click', (e) => {
                const playerId = e.currentTarget.dataset.playerId;
                EventEmitter.emit('send_foxdot', `${playerId}.stop()`);
            });
        });
    } else {
        // Mettre à jour uniquement les durées
        players.forEach(p => {
            const prev = previousPlayersState.get(p.id);
            if (!prev || prev.duration !== p.duration || prev.durationColor !== p.durationColor) {
                const playerLine = playersDiv.querySelector(`[data-player-id="${p.id}"]`);
                if (playerLine) {
                    const durationSpan = playerLine.querySelector('.player-duration');
                    if (durationSpan) {
                        durationSpan.textContent = p.duration;
                        durationSpan.style.color = p.durationColor;
                    }
                }
            }
        });
    }

    // Mettre à jour l'état précédent
    previousPlayersState.clear();
    players.forEach(p => {
        previousPlayersState.set(p.id, {
            synth: p.synth,
            duration: p.duration,
            durationColor: p.durationColor,
            solo: p.solo
        });
    });
}

// Déterminer la couleur en fonction de la durée
function getDurationColor(totalMinutes) {
    // Définir les seuils et couleurs
    const green = '#4caf50';
    const orange = '#ff9800';
    const red = '#f44336';

    // Calculer la couleur
    if (totalMinutes <= 1) {
        return green;
    } else if (totalMinutes <= 5) {
        // Interpoler entre 1-5 minutes
        const factor = (totalMinutes - 1) / 4; // 4 = (5-1)
        return interpolateColor(green, red, factor);
    }
    return red;
}

// Update the title of the crash panel
function updateCrashPanelTitle (serverState) {
    const isActive = document.getElementById('crashPanelTitle').classList.contains('server-active');
    
    if (serverState && !isActive) {
      crashPanelTitle.textContent = 'Server Activated';
      crashPanelTitle.classList.add('server-active');
    } else if (!serverState && isActive) {
        crashPanelTitle.textContent = 'CRASHPANEL';
        crashPanelTitle.classList.remove('server-active');
    }
  };

const checkboxes = document.querySelectorAll('.todo-checkbox');
checkboxes.forEach(checkbox => {
    checkbox.addEventListener('change', () => {
        // Vérifier si toutes les checkboxes sont cochées
        checkAllTodos();
    });
  });

resetTodos();

function resetTodos() {
    checkboxes.forEach(checkbox => {
        checkbox.checked = false;
    })
}

document.querySelector("#todoTitle").addEventListener('click', ()=> {
    checkboxes.forEach(checkbox => {
        checkbox.checked = true;
    } )
    checkAllTodos();
})

function checkAllTodos() {
    const todoSection = document.querySelector('.todo-list');
    const checkboxes = document.querySelectorAll('.todo-checkbox');
    const allChecked = Array.from(checkboxes).every(checkbox => checkbox.checked);

    if (allChecked && checkboxes.length > 0) {
        todoSection.style.display = 'none';
    } else {
        todoSection.style.display = 'block';
    }
}



function formatSceneName(nameScene) {
    if (nameScene !== sceneName) {
        sceneName = nameScene;
        _elSceneName.textContent = nameScene;
        if (sceneIntervalId !== null) {
            clearInterval(sceneIntervalId);
        }

        let startTime = Date.now();
        sceneIntervalId = setInterval(() => {
            const elapsedTime = Math.floor((Date.now() - startTime) / 1000);
            const color = getDurationColor(elapsedTime/60);
            _elSceneTime.style.color = color;
            _elSceneTime.textContent = formatTime(elapsedTime);
        }, 1000);
    }
}

// Create a table to represent the game data
// function createGameTable(gameData){
//     const gameDataContainer = document.getElementById('gameData')
//     gameDataContainer.innerHTML = ''; // Clear previous content

//     const table = document.createElement('table');
//     table.style.borderCollapse = 'collapse';
//     table.style.width = '100%';

//     gameData.forEach(row => {
//         const tr = document.createElement('tr');
//         row.forEach(cell => {
//             const td = document.createElement('td');
//             td.textContent = cell;
//             td.style.border = '1px solid black';
//             td.style.padding = '10px';
//             td.style.textAlign = 'center';
//             tr.appendChild(td);
//         });
//         table.appendChild(tr);
//     });
//     gameDataContainer.appendChild(table);
// }

// piano stuff
const scales = {
    chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    major: [0, 2, 4, 5, 7, 9, 11],
    majorPentatonic: [0, 2, 4, 7, 9],
    minor: [0, 2, 3, 5, 7, 8, 10],
    aeolian: [0, 2, 3, 5, 7, 8, 10],
    minorPentatonic: [0, 3, 5, 7, 10],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    melodicMinor: [0, 2, 3, 5, 7, 9, 11],
    melodicMajor: [0, 2, 4, 5, 7, 8, 11],
    harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
    harmonicMajor: [0, 2, 4, 5, 7, 8, 11],
    justMajor: [0, 2, 4, 5, 7, 9, 11],
    justMinor: [0, 2, 3, 5, 7, 8, 10],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    dorian2: [0, 1, 3, 5, 6, 8, 9, 11],
    diminished: [0, 1, 3, 4, 6, 7, 9, 10],
    egyptian: [0, 2, 5, 7, 10],
    yu: [0, 3, 5, 7, 10],
    zhi: [0, 2, 5, 7, 9],
    phrygian: [0, 1, 3, 5, 7, 8, 10],
    prometheus: [0, 2, 4, 6, 11],
    indian: [0, 4, 5, 7, 10],
    locrian: [0, 1, 3, 5, 6, 8, 10],
    locrianMajor: [0, 2, 4, 5, 6, 8, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11],
    lydianMinor: [0, 2, 4, 6, 7, 8, 10],
    custom: [0, 2, 3, 5, 6, 9, 10],
    hungarianMinor: [0, 2, 3, 6, 7, 8, 11],
    romanianMinor: [0, 2, 3, 6, 7, 9, 10],
    chinese: [0, 4, 6, 7, 11],
    wholeTone: [0, 2, 4, 6, 8, 10],
    halfWhole: [0, 1, 3, 4, 6, 7, 9, 10],
    wholeHalf: [0, 2, 3, 5, 6, 8, 9, 11],
    bebopMaj: [0, 2, 4, 5, 7, 8, 9, 11],
    bebopDorian: [0, 2, 3, 4, 5, 9, 10],
    bebopDom: [0, 2, 4, 5, 7, 9, 10, 11],
    bebopMelMin: [0, 2, 3, 5, 7, 8, 9, 11],
    blues: [0, 3, 5, 6, 7, 10],
    minMaj: [0, 2, 3, 5, 7, 9, 11],
    susb9: [0, 1, 3, 5, 7, 9, 10],
    lydianAug: [0, 2, 4, 6, 8, 9, 11],
    lydianDom: [0, 2, 4, 6, 7, 9, 10],
    melMin5th: [0, 2, 4, 5, 7, 8, 10],
    halfDim: [0, 2, 3, 5, 6, 8, 10],
    altered: [0, 1, 3, 4, 6, 8, 10]
};

function updatePianoKeys(scale, root) {
    const notes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const scalePattern = scales[scale];
    const rootIndex = parseInt(root, 10);

    // Clear previous notes
    document.querySelectorAll('#piano-roll .piano-key li').forEach(key => {
        key.textContent = '';
    });

    // Update keys with scale notes
    if (!scalePattern) {
        return;
    }
    scalePattern.forEach((interval, index) => {
        const noteIndex = (rootIndex + interval) % 12;
        const note = notes[noteIndex];
        const key = document.querySelector(`#piano-roll .piano-key li[data-note="${note}"]`);
        if (key) {
            key.innerHTML = `${note}<br>${index}`;
            key.dataset.index = index;
        }
    });

}

function initTapTempo() {
    const bpmElement = document.getElementById('bpm');

    // Créer un élément tooltip pour afficher le BPM calculé
    const tooltip = document.createElement('div');
    tooltip.className = 'tap-tempo-tooltip';
    tooltip.style.display = 'none';
    tooltip.style.position = 'absolute';
    tooltip.style.backgroundColor = 'rgba(0, 0, 0, 0.7)';
    tooltip.style.color = 'white';
    tooltip.style.padding = '5px 10px';
    tooltip.style.borderRadius = '4px';
    tooltip.style.zIndex = '1000';
    tooltip.style.fontSize = '14px';
    document.body.appendChild(tooltip);

    // Écouter les clics sur l'élément BPM
    bpmElement.addEventListener('click', function(e) {
        e.preventDefault();
        const now = Date.now();

        // Réinitialiser si plus de 2 secondes depuis le dernier tap
        if (tapTimes.length > 0 && now - tapTimes[tapTimes.length - 1] > 2000) {
            tapTimes = [];
        }

        // Ajouter le timestamp actuel
        tapTimes.push(now);

        // Garder seulement les 8 derniers taps pour un calcul plus précis et réactif
        if (tapTimes.length > 8) {
            tapTimes.shift();
        }

        // Calculer le BPM si nous avons au moins 2 taps
        if (tapTimes.length > 1) {
            // Calculer les intervalles entre les taps
            let intervals = [];
            for (let i = 1; i < tapTimes.length; i++) {
                intervals.push(tapTimes[i] - tapTimes[i - 1]);
            }

            // Calculer l'intervalle moyen en millisecondes
            const avgInterval = intervals.reduce((sum, val) => sum + val, 0) / intervals.length;

            // Convertir en BPM : (60 secondes * 1000 ms) / intervalle en ms
            calculatedBPM = Math.round(60000 / avgInterval);

            // Ajouter un effet visuel de feedback
            bpmElement.classList.add('tapped');
            setTimeout(() => {
                bpmElement.classList.remove('tapped');
            }, 100);

            // Afficher temporairement le BPM calculé
            bpmElement.setAttribute('data-tapped-bpm', calculatedBPM);

            // Effacer le tableau de taps après 3 secondes d'inactivité
            clearTimeout(tapTimeout);
            tapTimeout = setTimeout(() => {
                tapTimes = [];
            }, 3000);
        }
    });

    // Gérer l'affichage du tooltip au survol
    bpmElement.addEventListener('mousemove', function(e) {
        if (calculatedBPM > 0) {
            tooltip.textContent = `Tap BPM: ${calculatedBPM}`;
            tooltip.style.display = 'block';
            tooltip.style.left = `${e.pageX + 10}px`;
            tooltip.style.top = `${e.pageY + 10}px`;
        }
    });

    bpmElement.addEventListener('mouseleave', function() {
        tooltip.style.display = 'none';
    });

    // Ajouter un curseur de type "pointer" pour indiquer que l'élément est cliquable
    bpmElement.style.cursor = 'pointer';

    // Ajouter une petite indication visuelle pour montrer que c'est cliquable
    bpmElement.setAttribute('title', 'Cliquez pour le tap tempo');
}

function addTapTempoStyles() {
    const style = document.createElement('style');
    style.textContent = `
        #bpm.tapped {
            background-color: var(--border-col-2);
            transition: background-color 0.1s;
        }

        #bpm:hover::after {
            content: "⏱️";
            margin-left: 5px;
            font-size: 0.8em;
            opacity: 0.7;
        }
    `;
    document.head.appendChild(style);
}

initTapTempo();
addTapTempoStyles();
