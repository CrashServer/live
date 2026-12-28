SynthDef.new(\brutbass,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, cutoff=700, res=0.3, fenv=3, fdec=0.1, sub=0.6, heat=0.4, bite=0, detune=0.15, rel=0.04|
	var env, fe, osc, sig;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	freq = freq/2;
	fe = EnvGen.ar(Env.perc(0.001, fdec, 1, -6));
	osc = (Saw.ar(freq * [1, 1 + (detune * 0.01)]).sum * 0.5) + (Saw.ar(freq * 2 * (1 - (detune * 0.006))) * 0.4);
	sig = MoogFF.ar(osc, (cutoff * (1 + (fenv * fe))).clip(40, 16000), res * 3.5);
	sig = sig + (SinOsc.ar(freq) * sub * 0.6);
	sig = LeakDC.ar((sig * (1 + (heat * 6))).tanh / (1 + heat).sqrt);
	sig = BPeakEQ.ar(sig, 1800, 0.9, bite);
	env = EnvGen.ar(Env([0, 1, 1, 0], [0.002, sus, rel], [0, 0, -4]), doneAction: 0);
	sig = Pan2.ar(sig * env * amp * 0.5, pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Synthwave / darksynth bass: detuned saws + octave saw, ladder filter with snappy envelope, sine sub, drive",
	category: \bass,
	tags: [\synthwave, \darksynth, \bass]
	)
).add;
// brutbass: the synthwave / darksynth bass (Carpenter Brut, Perturbator): two detuned saws plus a saw an octave up into
// a ladder filter with a fast snappy envelope, a sine sub, and some heat. Played in 16ths, the octaves in the pattern
// itself ([0, 7, 0, 7] in a minor scale); the sidechain pump comes from an amp pattern ([0.45, 0.75, 0.9, 1]).
// Params: cutoff (Hz), res 0..1, fenv (how far the envelope opens the filter, x cutoff), fdec (s), sub 0..1,
// heat 0..1 (drive), bite (dB at 1.8 kHz, the growl that cuts through), detune (% between the saws), rel.
