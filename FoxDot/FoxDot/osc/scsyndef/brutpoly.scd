// brutpoly: a big analog polysynth (Jupiter-8 / OB-Xa style) for synthwave brass, stabs, pads and leads. Per side two
// detuned saws and a pulse, an octave-down saw for weight, a ladder filter with a brass envelope (the filter swells open
// over fatk, falls to fsus), a stereo ensemble (two modulated delays per side), and heat.
// Params: cutoff (Hz), res 0..1, fenv (x cutoff), fatk, fdec (s), fsus 0..1, detune (%), pw (pulse width), weight 0..1
// (the octave-down saw), ensemble 0..1, heat 0..1, bite (dB of presence at 1.2 / 2.5 kHz, after the heat: the
// distorted-guitar edge), atk, rel (s), wide 0..1.
// Brass: fatk=0.08, fenv=2. Stab: atk=0.002, fatk=0.002, fdec=0.25, rel=0.15. Pad: atk=1, rel=2, fenv=0.3. Lead: heat=0.7.
SynthDef.new(\brutpoly,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, cutoff=1400, res=0.15, fenv=2, fatk=0.08, fdec=0.5, fsus=0.4, detune=0.3, pw=0.4, weight=0.3, ensemble=0.6, heat=0.15, bite=0, atk=0.01, rel=0.4, wide=0.8|
	var env, fe, l, r, cut, ens, sig;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	fe = EnvGen.ar(Env([0, 1, fsus, fsus], [fatk.max(0.001), fdec.max(0.001), sus], [2, -4, 0]));
	cut = (cutoff * (1 + (fenv * fe))).clip(60, 16000);
	l = Saw.ar(freq * (1 + (detune * 0.01))) + Saw.ar(freq * (1 - (detune * 0.005))) + (Pulse.ar(freq * 1.001, pw) * 0.6) + (Saw.ar(freq * 0.5) * weight);
	r = Saw.ar(freq * (1 - (detune * 0.01))) + Saw.ar(freq * (1 + (detune * 0.005))) + (Pulse.ar(freq * 0.999, pw) * 0.6) + (Saw.ar(freq * 0.5 * 1.002) * weight);
	l = MoogFF.ar(l * 0.3, cut, res * 3.5);
	r = MoogFF.ar(r * 0.3, cut * 1.02, res * 3.5);
	ens = { |x, ph| (x + (DelayC.ar(x, 0.03, SinOsc.kr(0.6, ph).range(0.004, 0.012)) * ensemble) + (DelayC.ar(x, 0.03, SinOsc.kr(0.83, ph + 1.5).range(0.006, 0.017)) * ensemble)) / (1 + ensemble) };
	l = ens.(l, 0);
	r = ens.(r, 3.1);
	sig = [l, r];
	sig = LeakDC.ar((sig * (1 + (heat * 5))).tanh / (1 + heat).sqrt);
	sig = BPeakEQ.ar(BPeakEQ.ar(sig, 2500, 0.8, bite), 1200, 1, bite * 0.5);
	env = EnvGen.ar(Env([0, 1, 0.85, 0], [atk.max(0.001), sus, rel], [2, 0, -4]), doneAction: 0);
	sig = sig * env * amp * 0.45;
	sig = Balance2.ar(sig[0] + (sig[1] * (1 - wide)), sig[1] + (sig[0] * (1 - wide)), pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Big analog polysynth (Jupiter / OB style): detuned saws + pulse, ladder filter with brass envelope, stereo ensemble",
	category: \keys,
	tags: [\synthwave, \brass, \poly, \pad]
	)
).add;
