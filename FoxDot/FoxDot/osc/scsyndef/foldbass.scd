// foldbass: a grimy IDM bass (Gantz Graf / Draft era). A sine plus a little triangle, driven into a wavefolder (folds,
// with an envelope so the attack folds harder), asymmetric by sym, then sample-rate reduction (srate Hz, 0 = off)
// and a sine sub under it all. Params: folds 1..8, fenv (extra folds at the attack), fdec, sym -1..1, srate, sub, dec,
// rel.
SynthDef.new(\foldbass,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, folds=2, fenv=3, fdec=0.08, sym=0.2, srate=0, sub=0.5, dec=0.6, rel=0.05|
	var g, sig, env, cr;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	g = folds + (EnvGen.kr(Env([fenv, 0], [fdec.max(0.005)], -4)));
	sig = SinOsc.ar(freq) + (LFTri.ar(freq * 2) * 0.2) + sym;
	sig = (sig * g).fold2(1);
	sig = SinOsc.ar(0, sig * pi * 0.5);
	cr = Latch.ar(sig, Impulse.ar(srate.max(50)));
	sig = Select.ar(srate > 0, [sig, cr]);
	sig = LeakDC.ar(sig * 0.7) + (SinOsc.ar(freq) * sub);
	env = EnvGen.ar(Env([0, 1, 0.5, 0.5, 0], [0.002, dec.max(0.01), sus.max(0.01), rel], [0, -4, 0, -4]), doneAction: 0);
	sig = Pan2.ar(sig.tanh * env * amp * 0.5, pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "IDM bass: wavefolded sine with fold envelope, asymmetry, sample-rate crush, sine sub",
	category: \bass,
	tags: [\idm, \wavefold, \bass, \glitch]
	)
).add;
