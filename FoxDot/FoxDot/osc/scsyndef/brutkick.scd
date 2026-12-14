// brutkick: the darksynth kick (Carpenter Brut, Perturbator): a sine body thrown up and diving fast onto its note, a
// hard click on top, a short saturated tail, the 808-ish weight under it. Plays the note: degree 0 at oct 2 is the
// root around 33-62 Hz, so it is tuned to the song (tune shifts it in semitones).
// Params: tune (semitones), punch (semitones the pitch starts above), ptime (s, the dive), click 0..1, tail (s),
// heat 0..1 (saturation), body 0..1 (the 2nd harmonic).
SynthDef.new(\brutkick,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, tune=0, punch=30, ptime=0.03, click=0.6, tail=0.35, heat=0.5, body=0.3, rel=0.02|
	var f0, pf, b, c, sig, env;
	freq = In.kr(bus, 1);
	f0 = freq * (2 ** (tune / 12));
	pf = f0 * (2 ** ((punch / 12) * EnvGen.ar(Env([1, 0], [ptime.max(0.002)], -6))));
	b = SinOsc.ar(pf, 0.5pi) + (SinOsc.ar(pf * 2) * body * 0.4);
	b = b * EnvGen.ar(Env([0, 1, 0.6, 0], [0.0005, tail * 0.3, tail * 0.7], [0, -2, -4]));
	c = (HPF.ar(WhiteNoise.ar, 2500) + (Impulse.ar(0) * 3)) * EnvGen.ar(Env.perc(0.0003, 0.008)) * click;
	sig = ((b + c) * (1 + (heat * 4))).tanh / (1 + heat).sqrt;
	sig = LeakDC.ar(BLowShelf.ar(sig, 80, 1, 2));
	env = EnvGen.ar(Env([1, 1, 0], [tail.max(sus.min(tail)), rel]), doneAction: 0);
	sig = Pan2.ar(sig * env * amp * 0.6, pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Darksynth kick: tuned sine body with a fast pitch dive, hard click, saturated short tail",
	category: \drums,
	tags: [\kick, \synthwave, \darksynth]
	)
).add;
