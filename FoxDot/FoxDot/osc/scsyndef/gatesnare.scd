SynthDef.new(\gatesnare,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, tone=190, body=0.7, snap=0.8, punch=0.5, size=0.95, damp=0.35, gtime=0.32, verb=1, rel=0.03|
	var b, n, dry, wet, g, sig;
	sus = sus * blur;
	b = SinOsc.ar(EnvGen.ar(Env([tone * 2.2, tone], [0.03], -4))) * EnvGen.ar(Env.perc(0.001, 0.12)) * body;
	n = (HPF.ar(WhiteNoise.ar, 1500) + (BPF.ar(WhiteNoise.ar, 5000, 1) * 0.5)) * EnvGen.ar(Env.perc(0.001, 0.2, 1, -5)) * snap;
	dry = ((b + n) * (1.5 + (3 * punch))).tanh;
	wet = FreeVerb2.ar(dry, DelayN.ar(dry, 0.02, 0.009), 1, size, damp) * 3 * verb;
	g = EnvGen.ar(Env([1, 1, 0], [gtime, 0.015]));
	sig = ([dry, dry] * 0.7) + (wet * g);
	sig = sig * EnvGen.ar(Env([1, 1, 0], [sus.max(gtime + 0.02), rel]), doneAction: 0);
	sig = Balance2.ar(sig[0], sig[1], pan, amp * 0.5);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "80s gated-reverb snare: tuned body + noise snap into a big stereo reverb cut dead after gtime",
	category: \drums,
	tags: [\snare, \synthwave, \gated, \eighties]
	)
).add;
// gatesnare: the 80s gated-reverb snare (synthwave, darksynth): a tuned body thump and a noise snap, pushed, into a big
// stereo reverb that is cut dead after gtime seconds. Let sus be at least gtime (sus=1 at most tempos is fine).
// Params: tone (Hz, the body), body 0..1, snap 0..1 (the noise), punch 0..1 (drive), size 0..1 and damp 0..1 (the room),
// gtime (s, when the gate shuts), verb 0..2 (reverb level).
