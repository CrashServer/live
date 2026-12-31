"""
    Filter Effects
    --------------

    Effects are added to Player objects as keywords instructions like `dur`
    or `amp` but are a little more tricky. Each effect has a "title" keyword,
    which requires a nonzero value to add the effect to a Player. Effects
    also have other attribute keywords which can be any value and may have
    a default value which is set when a Player is created.

    ::
        # Example. Reverb effect "title" is `room` and attribute is `mix`, which
        # defaults to 0.25. The following adds a reverb effect

        p1 >> pads(room=0.5)

        # This still adds the effect, but a mix of 0 doesn't actually do anything

        p1 >> pads(room=0.5, mix=0)

        # This effect is not added as the "title" keyword, room, is 0

        p1 >> pads(room=0, mix=0.5)

    Other effects are outlined below:

    *High Pass Filter* - Title keyword: `hpf`, Attribute keyword(s): `hpr`
    Only frequences **above** the value of `hpf` are kept in the final signal. Use `hpr` to set the resonance (usually a value between 0 and 1)

    *Low Pass Filter* - Title keyword: `lpf`, Attribute keyword(s): `lpr`
    Only frequences **below** the value of `lpf` are kept in final signal. Use `lpr` to set the resonance (usually a value between 0 and 1)

    *Bitcrush* - Title keyword: `bits`, Attribute keyword(s): `crush`
    The bit depth, in number of `bits`, that the signal is reduced to; this is a value between 1 and 24 where other values are ignored. Use `crush` to set the amount of reduction to the bitrate (defaults to 8)

    *Reverb* - Title keyword: `room`, Attribute keyword(s): `mix`
    The `room` argument specifies the size of the room and `mix` is the dry/wet mix of reverb; this should be a value between 0 and 1 (defalts to 0.25)

    *Chop* - Title keyword: `chop`, Attribute keyword(s): `sus`
    'Chops' the signal into chunks using a low frequency pulse wave over the sustain of a note.

    *Slide To* - Title keyword: `slide`, Attribute keyword(s):
    Slides' the frequency value of a signal to `freq * (slide+1)` over the  duration of a note (defaults to 0)

    *Slide From* - Title keyword: `slidefrom`, Attribute keyword(s):
    Slides' the frequency value of a signal from `freq * (slidefrom)` over the  duration of a note (defaults to 1)

    *Comb delay (echo)* - Title keyword: `echo`, Attribute keyword(s): `decay`
    Sets the decay time for any echo effect in beats, works best on Sample Player (defaults to 0)

    *Panning* - Title keyword: `pan`, Attribute keyword(s):
    Panning, where -1 is far left, 1 is far right (defaults to 0)

    *Vibrato* - Title keyword: `vib`, Attribute keyword(s):
    Vibrato (defaults to 0)

    Undocumented: Spin, Shape, Formant, BandPassFilter, Echo


"""

from __future__ import absolute_import, division, print_function

import os.path
from ..Settings import EFFECTS_DIR, SC3_PLUGINS
from ..ServerManager import Server

# Each fx parameter gets ramp (x_, x_d) and LFO (xlfo, xlfomul, xlfoadd, xlfophase) controls
_CTRL_SUFFIXES = ("_", "_d", "lfo", "lfomul", "lfoadd", "lfophase")

def _is_base_arg(arg):
    """ A parameter of the effect itself, not one of the controls generated for it """
    return not arg.endswith(_CTRL_SUFFIXES)

class Effect:
    server=Server
    def __init__(self, foxdot_name, synthdef, args={}, control=False, tag="", useControl=True):
        self.name      = foxdot_name
        self.synthdef  = synthdef
        self.filename  = EFFECTS_DIR + "/{}.scd".format(self.synthdef)
        self.vars      = ["osc"]
        self.useControl = useControl
        self.ctrlArgs  = self.setControlArgs(args) if self.useControl else ""
        self.args      = self.ctrlArgs.keys() if self.useControl else args.keys()
        self.defaults  = self.ctrlArgs if self.useControl else args
        self.effects   = []
        self.control   = control
        self.tag       = tag
        # True once save() has written this effect's .scd from __str__ (with its `_m` variant);
        # effects only load()ed use a hand-written .scd: one SynthDef, sent every arg as before
        self.generated = False

        self.suffix    = "kr" if self.control else "ar"
        self.channels  = 1 if self.control else 2

        self.input     = "osc = In.{}(bus, {});\n".format(self.suffix, self.channels)
        self.output    = "ReplaceOut.{}".format(self.suffix)

    @classmethod
    def set_server(cls, server):
        cls.server = server

    def __repr__(self):
        # return "<Fx '{}' -- args: {}>".format(self.synthdef, ", ".join(self.args))
        other_args = ['{}'.format(arg) for arg in self.args if arg != self.name]
        other_args = ", other args={}".format(other_args) if other_args else ""
        return "<'{}': keyword='{}'{}>".format(self.synthdef, self.name, other_args)

    @property
    def base_args(self):
        """ The effect's own parameters (plus sus), without the ramp/LFO controls """
        return [a for a in self.args if _is_base_arg(a)]

    @property
    def split(self):
        """ Has a plain SynthDef and a `_m` one (generated by save(), with ramp/LFO controls) """
        return self.useControl and self.generated

    @property
    def mod_synthdef(self):
        """ Name of the variant with the ramp/LFO controls (see __str__) """
        return self.synthdef + "_m" if self.split else self.synthdef

    def _def(self, name, args, control):
        s  = "SynthDef.new(\\{},\n".format(name)
        s += "{" + f"|bus, {', '.join(args)}|" + "\n"
        s += "var {};\n".format(",".join(self.vars))
        s += self.input
        s += self.add_control() if control else "\n"
        s += self.list_effects()
        s += self.output
        s += "(bus, osc)}).add;"
        return s

    def __str__(self):
        if not self.useControl:
            return self._def(self.synthdef, self.args, False)
        # Two SynthDefs per effect: the plain one (no ramp/LFO UGens, used by most notes) and `<name>_m`
        # with the ramp (x_, x_d) and LFO (xlfo…) controls, used only when a note sets one of them
        # (ServerManager.fx_synthdef). With no ramp/LFO both sound the same; the plain one skips ~10 UGens a param.
        return self._def(self.synthdef, self.base_args, False) + "\n\n" \
            + self._def(self.synthdef + "_m", list(self.args), True)

    def add(self, string):
        self.effects.append(string)
        return

    def doc(self, string):
        """ Set a docstring for the effects"""
        return

    def list_effects(self):
        s = ""
        for p in self.effects:
            s += p + ";\n"
        return s

    def setControlArgs(self, args={}):
        for arg in args.copy().keys():
            if arg not in ["sus"] and _is_base_arg(arg):
                args.update({str(arg + "_"): 0})
                args.update({str(arg + "_d"): 1})
                args.update({str(arg + "lfo"): 0})
                args.update({str(arg + "lfomul"): 1})
                args.update({str(arg + "lfoadd"): 1})
                args.update({str(arg + "lfophase"): 0})
        args.update({"sus": 1})
        return args

    def add_control(self):
        s = ""
        for a in self.args:
            if a not in ["sus"] and _is_base_arg(a):
                s += f"{a} = if({a}_<=0, {a}, Line.kr({a}, {a}_, sus*{a}_d));" + "\n"
                # {a}lfophase: where the sine is at this note's start (ServerManager.prepare_effect),
                # so an LFO slower than the notes keeps running across them instead of restarting at 0
                s += f"{a} = if({a}lfo<=0, {a}, {a} * SinOsc.kr({a}lfo, {a}lfophase, {a}lfomul, {a}lfoadd));" + "\n"
        return s

    def add_var(self, name):
        if name not in self.vars:
            self.vars.append(name)
        return

    def save(self):
        ''' writes to file and sends to server '''

        # 1. See if the file exists

        if os.path.isfile(self.filename):

            with open(self.filename) as f:

                contents = f.read()

        else:

            contents = ""

        # 2. If it does, check contents

        this_string = self.__str__()

        written = contents == this_string

        if not written:

            try:

                with open(self.filename, 'w') as f:

                    f.write(this_string)

                written = True

            except IOError:

                print("IOError: Unable to update '{}' effect.".format(self.synthdef))

        # the file on disk now has the `_m` variant too (if it couldn't be written, keep one SynthDef)
        self.generated = written

        # 3. Send to server

        self.load()

    def load(self):
        """ Load the Effect """
        if self.server is not None:
            self.server.loadSynthDef(self.filename)
        return

class In(Effect):
    def __init__(self):
        Effect.__init__(self, 'startSound', 'startSound')
        self.save()
    def __str__(self):
        s  = "SynthDef.new(\\startSound,\n"
        s += "{ arg bus, rate=1, sus; var osc;\n"
        s += "	ReplaceOut.kr(bus, rate)}).add;\n"
        return s

class Out(Effect):
    def __init__(self):
        self.max_duration = 8
        Effect.__init__(self, 'makeSound', 'makeSound')
        self.save()
    def __str__(self):
        s  = "SynthDef.new(\\makeSound,\n"
        s += "{ arg bus, sus; var osc;\n"
        s += "	osc = In.ar(bus, 2);\n"
        s += "  osc = EnvGen.ar(Env([1,1,0],[sus * {}, 0.1]), doneAction: 14) * osc;\n".format(self.max_duration)
        s += "	DetectSilence.ar(osc, amp:0.0001, time: 0.1, doneAction: 14);\n"
        #s += "	Out.ar(0, osc);\n"
        s += "OffsetOut.ar(0, osc[0]);\n"
        s += "OffsetOut.ar(1, osc[1]);\n"
        s += " }).add;\n"
        return s

class EffectManager(dict):
    def __init__(self):

        dict.__init__(self)
        self.kw=[]
        self.all_kw=[]
        self.defaults={}
        self.order={N:[] for N in range(3)}

    def __repr__(self):
        return "\n".join([repr(value) for value in self.values()])

    def values(self):
        return [self[key] for key in self.sort_by("synthdef")]

    def sort_by(self, attr):
        """ Returns the keys sorted by attribute name"""
        return sorted(self.keys(), key=lambda effect: getattr(self[effect], attr))

    def new(self, foxdot_arg_name, synthdef, args, order=2, tag="", useControl=True):
        self[foxdot_arg_name] = Effect(foxdot_arg_name, synthdef, args, order==0, tag, useControl)

        if order in self.order:

            self.order[order].append(foxdot_arg_name)

        else:

            self.order[order] = [foxdot_arg_name]

        # Store the main keywords together

        self.kw.append(foxdot_arg_name)

        # Store other sub-keys

        for arg in args:
            if arg not in self.all_kw:
                self.all_kw.append(arg)
                if arg not in ["sus"] and useControl and _is_base_arg(arg):
                    self.all_kw.append(arg + "_")
                    self.all_kw.append(arg + "_d")
                    self.all_kw.append(arg + "lfo")
                    self.all_kw.append(arg + "lfomul")
                    self.all_kw.append(arg + "lfoadd")
                    self.all_kw.append(arg + "lfophase")

            # Store the default value

            self.defaults[arg] = args[arg]

            if arg not in ["sus"] and useControl and _is_base_arg(arg):
                self.defaults[arg + "_"] = 0
                self.defaults[arg + "_d"] = 1
                self.defaults[arg + "lfo"] = 0
                self.defaults[arg + "lfomul"] = 1
                self.defaults[arg + "lfoadd"] = 1
                self.defaults[arg + "lfophase"] = 0

        return self[foxdot_arg_name]

    # def newNoControl(self, foxdot_arg_name, synthdef, args, order=2):
    #     self[foxdot_arg_name] = Effect(foxdot_arg_name, synthdef, args, order==0, False)

    #     if order in self.order:

    #         self.order[order].append(foxdot_arg_name)

    #     else:

    #         self.order[order] = [foxdot_arg_name]

    #     # Store the main keywords together

    #     self.kw.append(foxdot_arg_name)

    #     # Store other sub-keys

    #     for arg in args:
    #         if arg not in self.all_kw:
    #             self.all_kw.append(arg)

    #         # Store the default value

    #         self.defaults[arg] = args[arg]

    #     return self[foxdot_arg_name]

    def kwargs(self):
        """ Returns the title keywords for each effect """
        return tuple(self.kw)

    def all_kwargs(self):
        """ Returns *all* keywords for all effects """
        return tuple(self.all_kw)

    def __iter__(self):
        for key in self.kw:
            yield key, self[key]

    def reload(self):
        """ Re-sends each effect to SC """
        for kw, effect in self:
            effect.load()
        In(); Out();
        return


# -- TODO

# Have ordered effects e.g.
# 0. Process frequency / playback rate
# 1. Before envelope
# 2. Adding the envelope
# 3. After envelope

FxList = EffectManager()

Effects = FxList # Alias - to become default

# Frequency Effects

fx = FxList.new("vib", "vibrato", {"vib": 0, "vibdepth": 0.02}, order=0)
fx.add("osc = Vibrato.ar(osc, vib, depth: vibdepth)")
fx.save()

fx = FxList.new("slide", "slideTo", {"slide":0, "sus":1, "slidedelay": 0}, order = 0)
fx.add("osc = osc * EnvGen.ar(Env([1, 1, slide + 1], [sus*slidedelay, sus*(1-slidedelay)]))")
fx.save()

fx = FxList.new("slidefrom", "slideFrom", {"slidefrom": 0, "sus": 1, "slidedelay": 0}, order=0)
fx.add("osc = osc * EnvGen.ar(Env([slidefrom + 1, slidefrom + 1, 1], [sus*slidedelay, sus*(1-slidedelay)]))")
fx.save()

# fx = FxList.new("glide", "glissando", {"glide": 0, "glidedelay": 0.5, "sus": 1}, order=0)
# fx.add("osc = osc * EnvGen.ar(Env([1, 1, (1.059463**glide)], [sus*glidedelay, sus*(1-glidedelay)]))")
# fx.save()

fx = FxList.new("bend", "pitchBend", {"bend": 0, "sus": 1, "benddelay": 0}, order=0)
fx.add("osc = osc * EnvGen.ar(Env([1, 1, 1 + bend, 1], [sus * benddelay, (sus*(1-benddelay)/2), (sus*(1-benddelay)/2)]))")
fx.save()

fx = FxList.new("coarse", "coarse", {"coarse": 0, "sus": 1}, order=0)
fx.add("osc = osc * LFPulse.ar(coarse / sus)")
fx.save()

fx = FxList.new("striate", "striate", {"striate": 0, "sus": 1, "buf": 0, "rate": 1}, order=0)
fx.add("rate = (BufDur.kr(buf) / sus)")
fx.add("rate = Select.kr(rate > 1, [1, rate])")
fx.add("osc = osc * LFPulse.ar(striate / sus, width:  (BufDur.kr(buf) / rate) / sus) * rate")
fx.save()

fx = FxList.new("pshift", "pitchShift", {"pshift":0}, order=0)
fx.add("osc = osc * (1.059463**pshift)")
fx.save()

# fx = FxList.new("fm_sin", "FrequencyModulationSine", {"fm_sin":0, "fm_sin_i":1}, order=0)
# fx.add("osc = osc + (fm_sin_i * SinOsc.kr(osc * fm_sin))")
# fx.save()

# fx = FxList.new("fm_saw", "FrequencyModulationSaw", {"fm_saw":0, "fm_saw_i":1}, order=0)
# fx.add("osc = osc + (fm_saw_i * Saw.kr(osc * fm_saw))")
# fx.save()

# fx = FxList.new("fm_pulse", "FrequencyModulationPulse", {"fm_pulse":0, "fm_pulse_i":1}, order=0)
# fx.add("osc = osc + (fm_pulse_i * Pulse.kr(osc * fm_pulse))")
# fx.save()

# Signal effects

fx = FxList.new('swell','filterSwell', {'swell': 0, 'sus': 1, 'hpr': 1}, order=2, tag="filter")
fx.add_var("env")
fx.add("env = EnvGen.kr(Env([0,1,0], times:[(sus*0.25), (sus*0.25)], curve:\\sin))")
fx.add('osc = RHPF.ar(osc, env * swell * 2000, hpr)')
fx.save()

fx = FxList.new("bpf", "bandPassFilter", {"bpf": 0, "bpr": 1, "bpnoise": 0, "sus": 1}, order=2, tag="filter")
fx.add("bpnoise = bpnoise / sus")
fx.add("bpf = LFNoise1.kr(bpnoise).exprange(bpf * 0.5, bpf * 2)")
fx.add("bpr = LFNoise1.kr(bpnoise).exprange(bpr * 0.5, bpr * 2)")
fx.add("osc = BPF.ar(osc, bpf, bpr)")
fx.save()

if SC3_PLUGINS:

    fx = FxList.new('crush', 'bitcrush', {'bits': 8, 'sus': 1, 'amp': 1, 'crush': 0}, order=1, tag="distortion")
    fx.add("osc = Decimator.ar(osc, rate: 44100/crush, bits: bits)")
    fx.add("osc = osc * Line.ar(amp * 0.85, 0.0001, sus * 2)")
    fx.save()

    fx = FxList.new('dist', 'distortion', {'dist': 0, 'tmp': 0}, order=1, tag="distortion")
    fx.add("tmp = osc")
    fx.add("osc = CrossoverDistortion.ar(osc, amp:0.2, smooth:0.01)")
    fx.add("osc = osc + (0.1 * dist * DynKlank.ar(`[[60,61,240,3000 + SinOsc.ar(62,mul:100)],nil,[0.1, 0.1, 0.05, 0.01]], osc))")
    fx.add("osc = (osc.cubed * 8).softclip * 0.5")
    fx.add("osc = SelectX.ar(dist, [tmp, osc])")
    fx.save()

# Envelope -- just include in the SynthDef and use asdr?

# Post envelope effects

# fx = FxList.new('chop', 'chop', {'chop': 0, 'sus': 1}, order=2)
# fx.add("osc = osc * LFPulse.kr(chop / sus, add: 0.01)")
# fx.save()

# fx = FxList.new('tremolo', 'tremolo', {'tremolo': 0, 'beat_dur': 1}, order=2)
# fx.add("osc = osc * SinOsc.ar( tremolo / beat_dur, mul:0.5, add:0.5)")
# fx.save()

# fx = FxList.new('echo', 'combDelay', {'echo': 0, 'beat_dur': 1, 'echotime': 1}, order=2)
# fx.add('osc = osc + CombL.ar(osc, delaytime: echo * beat_dur, maxdelaytime: 2 * beat_dur, decaytime: echotime * beat_dur)')
# fx.save()

fx = FxList.new('spin', 'spinPan', {'spin': 0,'sus': 1}, order=2, tag="panning")
fx.add('osc = osc * [FSinOsc.ar(spin / 2, iphase: 1, mul: 0.5, add: 0.5), FSinOsc.ar(spin / 2, iphase: 3, mul: 0.5, add: 0.5)]')
fx.save()

fx = FxList.new("cut", "trimLength", {"cut": 0, "sus": 1}, order=2, tag="envelope")
fx.add("osc = osc * EnvGen.ar(Env(levels: [1,1,0.01], curve: 'linear', times: [sus * cut, 0.01]))")
fx.save()

fx = FxList.new('room', 'reverb', {'room': 0, 'mix': 0.1}, order=2, tag="reverb")
fx.add("osc = FreeVerb.ar(osc, mix, room)")
fx.save()

# --- Dark DnB Effects ---

# Gatecrush: Rhythmic gate + bitcrush for glitchy stutters
fx = FxList.new('gatecrush', 'gatecrush', {'gatecrush': 0, 'gcrate': 8, 'gcbits': 6, 'gcdepth': 0.5, 'beat_dur': 1}, order=2, tag="glitch")
fx.load()

# Darkverb: Dark filtered reverb for atmospherics
fx = FxList.new('darkverb', 'darkverb', {'darkverb': 0, 'dvdecay': 3, 'dvdamp': 0.8, 'dvcut': 2000}, order=2, tag="reverb")
fx.load()

# Resample: Granular pitch/time stretcher for glitchy textures
fx = FxList.new('resample', 'resample', {'resample': 0, 'rsrate': 0.5, 'rsgrains': 8, 'rsjitter': 0.1, 'beat_dur': 1}, order=2, tag="glitch")
fx.load()

# fx = FxList.new("formant", "formantFilter", {"formant": 0}, order=2)
# fx.add("formant = (formant % 8) + 1")
# fx.add("osc = Formlet.ar(osc, formant * 200, ((formant % 5 + 1)) / 1000, (formant * 1.5) / 600).tanh")
# fx.save()

# fx = FxList.new("shape", "wavesShapeDistortion", {"shape":0}, order=2)
# fx.add("osc = (osc * (shape * 50)).fold2(1).distort / 5")
# fx.save()

# fx = FxList.new("drive", "overdriveDistortion", {"drive":0}, order=2)
# fx.add("osc = (osc * (drive * 50)).clip(0,0.2).fold2(2)")
# fx.save()

In(); Out()
#Effect.server.setFx(FxList)
