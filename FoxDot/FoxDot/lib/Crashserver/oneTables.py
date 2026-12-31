"""
One's wavetables in FoxDot: the factory tables of One's Wavetable (one/src/modules/wave-units/tables.ts, written as
WAVs by one/foxdot/tables/gen.mjs), read into the server's buffers for one_wavetable, the synth that plays them.

    w1 >> one_wavetable([0, 3, 7], dur=1/2, tabA=5, posA=linvar([0, 1], 8), uniA=7, detA=0.3, ftype=2, fcut=900)
    wavetables()            # the tables by number (tabA= / tabB=)
    wavetables_reload()     # after the server restarted (its buffers are gone)

Each table is 8 buffers, one per band-limited level (512, 256 … 4 harmonics), at BUFBASE + 8 × table + level: the
numbers one_wavetable's bufbase (860) expects. They are marked as taken in FoxDot's sample buffers, so its samples are
never loaded over them. Installed by soundDesign/one/foxdot/install.sh with the WAVs (into lib/Crashserver/oneTables/).
"""
import json
import os
from ..ServerManager import Server
from ..Buffers import Samples, Buffer

BUFBASE = 860
_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "oneTables")

try:
    with open(os.path.join(_DIR, "tables.json")) as _f:
        _INFO = json.load(_f)
except (OSError, ValueError):
    _INFO = {"tables": [], "levels": 8}

TABLES = list(_INFO["tables"])
LEVELS = int(_INFO.get("levels", 8))


def _load():
    """ Reads every table's levels into their buffers (and keeps FoxDot's sample loader off them). """
    top = BUFBASE + LEVELS * len(TABLES)
    if top > Samples._max_buffers:
        print("oneTables: the server has {} buffers, the tables need {} (BUFBASE {}): not loaded".format(Samples._max_buffers, top, BUFBASE))
        return 0
    n = 0
    for t in range(len(TABLES)):
        for l in range(LEVELS):
            path = os.path.join(_DIR, "wt_{:02d}_{}.wav".format(t, l))
            if not os.path.isfile(path):
                continue
            num = BUFBASE + LEVELS * t + l
            Samples._buffers[num] = Buffer(path, num, 1)
            Server.bufferRead(path, num)
            n += 1
    return n


def wavetables():
    """ The tables one_wavetable plays, by number (tabA= / tabB=). """
    for i, name in enumerate(TABLES):
        print("{:2d}  {}".format(i, name))


def wavetables_reload():
    """ Reads the tables again (after the server restarted). """
    print("oneTables: {} buffers".format(_load()))


try:
    _load()
except Exception as _e:  # no server yet: wavetables_reload() once it runs
    print("oneTables: not loaded ({}); call wavetables_reload()".format(_e))
