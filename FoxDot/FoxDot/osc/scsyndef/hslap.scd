SynthDef.new(\hslap,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, pop=0, mute=0, bright=0.6, grit=0.3, dec=1.5, rel=0.05, gliss=0, btime=0.08|
	var ex, str, thump, click, sig, env, f, md;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	f = freq * (2 ** ((EnvGen.kr(Env([0, 1], [btime.max(0.001)], 2)) * gliss) / 12));
	md = dec * (1 - (0.85 * mute));
	ex = WhiteNoise.ar * EnvGen.ar(Env.perc(0.0003, 0.002 + (0.005 * (1 - pop))));
	ex = LPF.ar(ex, (1500 + (9000 * pop)) * (1 - (0.6 * mute)));
	str = Pluck.ar(ex, Impulse.ar(0), 0.05, (1 / f).clip(0.0002, 0.05), md, (0.3 - (0.25 * pop)) + (0.5 * mute));
	thump = SinOsc.ar(f) * EnvGen.ar(Env.perc(0.002, (0.18 + (0.3 * (1 - pop)))  * (1 - (0.6 * mute))));
	click = BPF.ar(WhiteNoise.ar, 1800 + (2600 * pop), 0.7) * EnvGen.ar(Env.perc(0.0005, 0.012)) * (0.25 + (0.75 * pop));
	sig = (str * 2.5) + (thump * 0.7) + (click * 0.8);
	sig = BPeakEQ.ar(sig, 600, 1, -5 * (0.5 + (0.5 * pop)));
	sig = BPeakEQ.ar(sig, 2500, 0.9, 3 + (6 * pop * bright));
	sig = BLowShelf.ar(sig, 90, 1, 3);
	sig = ((sig * (1 + (6 * grit))).tanh * (1 / (1 + (2 * grit)))) + (sig * 0.4);
	sig = BHiPass.ar(sig, 35, 1);
	env = EnvGen.ar(Env([0, 1, 1, 0], [0.001, sus, rel]), doneAction: 0);
	sig = Pan2.ar(sig * env * amp * 0.3, pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Slapped / popped / tapped bass: Karplus-Strong string, thumb thump, fret click, slap EQ",
	category: \bass,
	tags: [\bass, \slap, \funk]
	)
).add;
// hslap: a slapped / popped / tapped bass (Claypool-style playing), bright and percussive.
//  - the string: Karplus-Strong, hit hard: the thumb (pop 0) a dull wide hit, the pop (pop 1) a sharp narrow snap
//  - the thump: a sine at the note, short (the low end the string alone lacks)
//  - the click: the string slapping the frets, band-passed noise, brighter and louder on pops
//  - tone: the classic slap curve (scooped near 600 Hz, lifted at 2.5 kHz and in the low end), then a little grit
// Params: pop 0..1 (thumb .. pop), mute 0..1 (a dead, muted note), bright 0..1, grit 0..1, dec (string ring, s),
// gliss (semitones, a slide reached in btime s).
