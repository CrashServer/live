// hstrings: a bowed string section (or a solo violin with voices=1): bright, alive, no sub.
//  - up to 6 players per note: saws detuned across `spread` cents, each with its own vibrato rate and phase (the
//    vibrato fades in after the attack, as players do), spread across the stereo field by `wide`
//  - the bow: band-passed noise at the note, louder with `bow`; the bow pressure opens the filter with the swell
//  - the body: resonances near 300 Hz and the bridge hill near 2.8 kHz (`body` 0..1), a dip at 1 kHz; high-pass 70 Hz
// Params: atk, rel (s), voices 1..6, spread (cents), vibr (Hz), vibd (semitones), bow 0..1, bright 0..1, body 0..1,
// wide 0..1.
SynthDef.new(\hstrings,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, atk=0.25, rel=0.7, voices=6, spread=14, vibr=5.3, vibd=0.18, bow=0.25, bright=0.6, body=1, wide=0.8|
	var sig, env, swell, bw, cut;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	env = EnvGen.ar(Env([0, 1, 1, 0], [atk, (sus - atk).max(0.01), rel], [2, 0, -3]), doneAction: 0);
	swell = EnvGen.kr(Env([0, 0, 1], [atk * 0.8, 0.6]));
	sig = Array.fill(6, { |i|
		var det, vb, fr, s, pos;
		det = ((i - 2.5) / 2.5) * spread;
		vb = SinOsc.kr(vibr * Rand(0.85, 1.15), Rand(0, 6.28)) * swell * vibd;
		fr = freq * (2 ** ((det / 1200) + (vb / 12)));
		s = Saw.ar(fr) * (i < voices.max(1));
		pos = (((i / 5) * 2) - 1) * wide;
		Pan2.ar(s, Select.kr(voices < 1.5, [pos, 0]))
	}).sum / (voices.clip(1, 6).sqrt);
	bw = BPF.ar(PinkNoise.ar ! 2, (freq * 2).clip(100, 9000), 0.6) * bow * 0.6;
	sig = sig + bw;
	cut = (1800 + (6500 * bright)) * (0.6 + (0.4 * env));
	sig = LPF.ar(LPF.ar(sig, cut), cut * 1.3);
	sig = BPeakEQ.ar(sig, 300, 1, 3 * body);
	sig = BPeakEQ.ar(sig, 1000, 1.2, -2 * body);
	sig = BPeakEQ.ar(sig, 2800, 0.8, 5 * body);
	sig = BHiPass.ar(sig, 70, 1);
	sig = Balance2.ar(sig[0], sig[1], pan);
	sig = sig * env * amp * 0.3;
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Bowed string section / solo violin: detuned saws with free vibrato, bow noise, body resonances, no sub",
	category: \strings,
	tags: [\strings, \violin, \orchestral]
	)
).add;
