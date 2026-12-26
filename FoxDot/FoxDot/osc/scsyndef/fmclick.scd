SynthDef.new(\fmclick,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, ratio=1.41, index=6, idec=0.02, pfall=12, ptime=0.03, noise=0.2, dec=0.12, wide=0.3|
	var f, me, mo, sig, env, n;
	freq = In.kr(bus, 1);
	f = freq * (2 ** (EnvGen.kr(Env([pfall, 0], [ptime.max(0.001)], -6)) / 12));
	me = EnvGen.ar(Env([index, index * 0.05], [idec.max(0.002)], -5));
	mo = SinOsc.ar(f * ratio * [1, 1.003]) * me;
	sig = SinOsc.ar(f * [1, 0.998], mo);
	n = HPF.ar(WhiteNoise.ar ! 2, 3000) * EnvGen.ar(Env.perc(0.0005, 0.008)) * noise * 2;
	env = EnvGen.ar(Env.perc(0.0008, dec.max(0.005), 1, -6), doneAction: 0);
	sig = ((sig * env) + n) * amp * 0.5;
	sig = Balance2.ar(sig[0] + (sig[1] * (1 - wide)), sig[1] + (sig[0] * (1 - wide)), pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Autechre-style FM percussion: ratio/index click, pitch zap, noise tick; pattern params per hit",
	category: \perc,
	tags: [\idm, \fm, \glitch, \perc]
	)
).add;
// fmclick: Autechre-style FM percussion. A sine carrier phase-modulated by a sine at ratio x the note (non-integer
// ratios give metal, integer ones wood), the index falling over idec s (the click), the pitch falling pfall semitones
// over ptime s (a zap), a noise tick. Every hit can sound different by patterning ratio/index/pfall. Params: ratio,
// index, idec, pfall, ptime, noise 0..1, dec (s, amp decay), wide.
