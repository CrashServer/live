SynthDef.new(\bruthat,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, tone=8000, open=0, dec=0.05, metal=0.7, rel=0.02|
	var sq, n, sig, d;
	sq = Mix(Pulse.ar([205.3, 304.4, 369.6, 522.7, 540, 800] * 1.7, 0.5)) / 6;
	n = WhiteNoise.ar;
	sig = (sq * metal) + (n * (1 - metal));
	sig = HPF.ar(BPF.ar(sig, tone, 0.6), 6000) * 2.5;
	d = dec * (1 + (5 * open));
	sig = sig * EnvGen.ar(Env([0, 1, 0], [0.0005, d], -5));
	sig = sig * EnvGen.ar(Env([1, 1, 0], [d.max(sus.min(d)), rel]), doneAction: 0);
	sig = Pan2.ar(sig * amp * 0.5, pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "808-style metallic hats: six detuned squares at 808 ratios, band/high-pass, closed to open",
	category: \drums,
	tags: [\hat, \synthwave, \808]
	)
).add;
// bruthat: 808-style metallic hats (synthwave, darksynth): six square oscillators at the 808's inharmonic ratios through
// band- and high-pass, a short (closed) or long (open) envelope. open 0..1 morphs closed -> open.
// Params: tone (Hz, the band-pass centre), open 0..1, dec (s, closed decay; open is 6x), metal 0..1 (the squares vs
// noise), rel. The note is ignored.
