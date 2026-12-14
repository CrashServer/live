// dxbass: a DX7-style FM bass (the 80s E.Bass / synthwave slap bass): a feedback sine modulator (ratio x the note)
// phase-modulating the carrier, the modulation index falling fast after the attack (that is the pluck and the bite,
// no filter), a quieter carrier an octave up, a sine sub, a little heat. Params: index (radians at the attack), ratio,
// mdec (s, the index decay), fb 0..1 (modulator feedback: grit), sub 0..1, heat 0..1, dec (s, the amp decay to its
// sustain), rel.
SynthDef.new(\dxbass,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, index=4, ratio=1, mdec=0.15, fb=0.3, sub=0.3, heat=0.2, dec=0.4, rel=0.05|
	var me, mo, car, sig, env;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	me = EnvGen.ar(Env([index, index * 0.12], [mdec.max(0.005)], -5));
	mo = SinOscFB.ar(freq * ratio, fb) * me;
	car = SinOsc.ar(freq, mo) + (SinOsc.ar(freq * 2.003, mo * 0.6) * 0.3);
	sig = car + (SinOsc.ar(freq) * sub);
	sig = LeakDC.ar((sig * (1 + (heat * 4))).tanh / (1 + heat).sqrt);
	env = EnvGen.ar(Env([0, 1, 0.45, 0.45, 0], [0.001, dec.max(0.01), sus.max(0.01), rel], [0, -4, 0, -4]), doneAction: 0);
	sig = Pan2.ar(sig * env * amp * 0.45, pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "DX7-style FM bass: feedback sine modulator with a fast falling index (pluck and bite), octave carrier, sub",
	category: \bass,
	tags: [\synthwave, \fm, \dx7, \bass]
	)
).add;
