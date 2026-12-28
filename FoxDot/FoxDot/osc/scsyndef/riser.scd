SynthDef.new(\riser,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, up=1, lo=200, hi=9000, reso=0.5, tonal=0.3, wide=0.8, rel=0.05|
	var t, f, n, sig, lvl;
	sus = sus * blur;
	t = EnvGen.ar(Env([0, 1], [sus.max(0.1)], 2.5));
	t = Select.ar(up > 0, [1 - EnvGen.ar(Env([0, 1], [sus.max(0.1)], -2.5)), t]);
	f = lo * ((hi / lo) ** t);
	n = [WhiteNoise.ar, WhiteNoise.ar];
	sig = BPF.ar(n, f, (1 - reso).clip(0.05, 1)) * 2.5;
	sig = sig + (LPF.ar(Saw.ar(f * 0.5 * [1, 1.01]), f) * tonal * 0.15);
	lvl = Select.ar(up > 0, [1 - EnvGen.ar(Env([0, 1], [sus.max(0.1)], 1)), EnvGen.ar(Env([0.05, 1], [sus.max(0.1)], 2))]);
	sig = sig * lvl * EnvGen.ar(Env([0, 1, 1, 0], [0.01, sus, rel]), doneAction: 0);
	sig = Balance2.ar(sig[0] + (sig[1] * (1 - wide)), sig[1] + (sig[0] * (1 - wide)), pan, amp * 0.5);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Transition sweep: band-passed stereo noise rising (riser) or falling (downlifter) over sus, with a tonal saw",
	category: \experiment,
	tags: [\riser, \sweep, \transition]
	)
).add;
// riser: a transition sweep. Stereo white noise through a band-pass sweeping from lo to hi Hz (up=1, a riser) or hi to
// lo (up=-1, a downlifter) over the note's sus, plus a tonal saw an octave under the sweep (tonal 0..1), the level
// growing as it rises (or fading as it falls). Params: up, lo, hi, reso 0..1 (narrower band), tonal, wide.
