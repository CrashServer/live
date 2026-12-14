// merz: harsh noise wall (Merzbow / Masonna). Chaotic maps (mapk 0-5 crossfades: Latoocarfian, Henon, Gbman, Cusp,
// Standard, Crackle) sampled at a rate tied to the note (speed), fed back through heavy distortion (fbk, grind),
// two wandering resonant bandpasses that howl (howl), white hiss (hiss), and random hard cut-ups (tear 0..1).
SynthDef.new(\merz,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, mapk=0, chaos=0.5, speed=1, fbk=0.5, howl=0.5, grind=0.6, hiss=0.15, tear=0, atk=0.005, rel=0.05, wide=0.8|
	var sr, src, sig, fb, bp, env, cut;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	sr = (freq * 8 * speed).clip(40, 20000);
	src = SelectX.ar(mapk.clip(0, 5), [
		LatoocarfianN.ar(sr, 1 + chaos, 3 - chaos, 0.5 + chaos, 0.5),
		HenonN.ar(sr, 1.2 + (chaos * 0.2), 0.3),
		GbmanN.ar(sr),
		CuspN.ar(sr, 1, 1.5 + (chaos * 0.4)),
		StandardN.ar(sr, 0.5 + (chaos * 1.5)),
		Crackle.ar(1.5 + (chaos * 0.49))
	]) * 0.5;
	src = src + WhiteNoise.ar(hiss);
	fb = LocalIn.ar(2);
	sig = src + (fb * fbk.clip(0, 0.97));
	sig = (sig * (1 + (grind * 20))).tanh;
	bp = BPF.ar(sig, LFNoise1.kr([0.3, 0.37] * speed).exprange(150, 6000), 0.04) * howl * 10;
	sig = (sig + bp).softclip;
	LocalOut.ar(LPF.ar(HPF.ar(sig, 30), 9000) * [1, -1]);
	cut = Select.kr(tear > 0, [DC.kr(1), Lag.kr(LFNoise0.kr(3 + (tear * 45)) > ((tear * 0.8) - 0.4), 0.002)]);
	env = EnvGen.ar(Env([0, 1, 1, 0], [atk.max(0.001), sus.max(0.01), rel]), doneAction: 0);
	sig = (LeakDC.ar(sig) * cut * env * amp * 0.3).tanh;
	sig = Balance2.ar(sig[0] + (sig[1] * (1 - wide)), sig[1] + (sig[0] * (1 - wide)), pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Harsh noise wall: chaotic maps through feedback distortion, howling bandpasses, hiss, random cut-ups (Merzbow)",
	category: \noise,
	tags: [\noise, \harsh, \merzbow, \experimental]
	)
).add;
