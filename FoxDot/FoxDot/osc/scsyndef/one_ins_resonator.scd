// one_ins_resonator: One's Resonator (src/modules/space-units/effects.ts) as an insert, routed as one_ins_drive.
// 16 Ringz a side at the chord's notes (up to four: the table below, as manifests.ts CHORDS) over `spread` octaves
// from `root`; decay x 2^(-semitones above the root / 12 x (1 - bright)); left 2^(-detune/2400), right 2^(+detune/2400).
// Each fed 4 sqrt(1 - R) / sqrt(how many) (R = 0.001^(1 / (decay sr)), Ringz's pole radius), summed, softclip, mixed.
SynthDef.new(\one_ins_resonator, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0, root = 48, chord = 2, spread = 2, detune = 6, decay = 1.5, bright = 0.5, mix = 0.6, level = 0|
	var in, sig, fxon, ci, ints, cnt, sp, det, nyq, act, norm, wl, wr;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	ci = chord.round.clip(0, 8);
	ints = 4.collect { |i| Select.kr(ci, [[0, 0, 0, 0], [0, 7, 0, 0], [0, 3, 7, 0], [0, 4, 7, 0], [0, 3, 7, 10], [0, 5, 7, 0], [0, 5, 10, 15], [0, 1, 3, 4], [0, 12, 0, 0]].collect(_[i])) };
	cnt = Select.kr(ci, [1, 2, 3, 3, 4, 3, 4, 4, 2]);
	sp = spread.round.clip(1, 4); det = 2 ** (detune / 2400); nyq = SampleRate.ir * 0.45;
	act = 0; wl = 0; wr = 0;
	16.do { |k|
		var i = k % 4, o = k.div(4), semi = (ints[i] * (i < cnt)) + (12 * o), f = (root + semi).midicps;
		var on = (i < cnt) * (o < sp) * ((f * det) < nyq), dec = decay * (2 ** (semi.neg / 12 * (1 - bright)));
		var g = on * (1 - exp(log(0.001) / (dec * SampleRate.ir))).sqrt;
		act = act + on;
		wl = wl + (Ringz.ar(in[0], (f / det).min(nyq), dec) * g);
		wr = wr + (Ringz.ar(in[1], (f * det).min(nyq), dec) * g);
	};
	norm = 4 / act.max(1).sqrt * level.dbamp;
	sig = (in * (1 - mix)) + (([wl, wr] * norm).softclip * mix);
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
