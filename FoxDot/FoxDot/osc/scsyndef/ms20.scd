// ms20 v4: built on svdk's own a_gesa chain (distort the oscillators first, resonant ladder after, EQ, compander),
// which is the Gesaffelstein sound; v1-v3 filtered first and distorted after, which screeched.
// heat = drive into the filter, snarl = 2 kHz bite + final saturation, res = ladder resonance.
SynthDef.new(\ms20,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, cutoff=900, res=0.5, hcut=40, hres=0.1, fenv=2.5, fdec=0.15, interval=0, pw=0.5, mix2=0.5, heat=0.4, snarl=0.3, atk=0.004, dec=0.3, rel=0.1, wide=0.3, kbd=0.3, sub1=0.35, age=1|
	var f, osc, sig, cut, env, fe;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	f = freq * Line.kr(Rand(0.99, 1.01), 1, 0.01) * (1 + (LFNoise2.kr(0.3) * 0.0015 * age));
	osc = Mix([
		VarSaw.ar(f * [1, 1.005], 0, LFNoise1.kr(2).range(0.15, 0.85) , 0.5).sum * 0.6,
		Pulse.ar(f * (2 ** (interval / 12)), pw.clip(0.1, 0.9), mix2 * 0.6),
		Pulse.ar(f * 0.5, LFTri.kr(0.3).range(0.25, 0.75), sub1),
		SinOsc.ar(f * 2, 0, 0.15)
	]);
	// drive the raw oscillators (band-limited first so the clipping stays clean)
	sig = (LPF.ar(osc, 7000) * (2 + (heat * 10))).tanh * 0.7;
	sig = RHPF.ar(sig, hcut.clip(20, 2000), (1 - hres.clip(0, 0.9)).max(0.1));
	env = EnvGen.ar(Env([0, 1, 0.85, 0.85, 0], [atk.max(0.001), dec.max(0.01), sus.max(0.01), rel], [0, -3, 0, -4]), doneAction: 0);
	fe = EnvGen.ar(Env([0, 1, 0], [0.003, fdec.max(0.005)], [0, -4]));
	cut = (cutoff * ((freq.max(20) / 261.6) ** kbd) * (2 ** (fenv * fe)) * env.max(0.05).pow(0.3)).clip(30, 16000);
	sig = VALadder.ar(sig, cut, (res * 0.85).clip(0, 0.9), 1, 0);
	sig = BLowShelf.ar(sig, 90, 1, -4);
	sig = BPeakEQ.ar(sig, 2000, 1.5, 2 + (snarl * 5));
	sig = Compander.ar(sig, sig, 0.4, 1, 0.3, 0.002, 0.06);
	sig = ((sig * (1 + snarl)).softclip) / (1 + (snarl * 0.3));
	sig = LeakDC.ar(sig) * env * amp * 0.75;
	sig = Pan2.ar(sig, (pan + (LFNoise1.kr(0.5) * 0.1 * wide)).clip(-1, 1));
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Gesaffelstein mono bass/lead on svdk's a_gesa chain: drifting VarSaw + pulse + sub driven hard, then resonant ladder with env and key tracking, 2 kHz bite, compander",
	category: \bass,
	tags: [\ms20, \gesaffelstein, \industrial, \techno]
	)
).add;
