// one_ins_sinespeech: One's Sine Speech (src/modules/pitch-units/audio.ts) as an insert, routed as one_ins_drive:
// sinewave speech. The input, mono, pre-emphasised (x - 0.95 x[n-1]), in four formant regions (200-800, 800-2300,
// 2300-3500, 3500-5000 Hz: BHiPass three times and BLowPass three times, rq 2.sqrt); in each, the rate of upward zero
// crossings (OnePole twice, glide / 2 s each), clipped to the region, taken again twice through BPF (rq 0.3) around the last
// estimate (pulled in to the band's peak: the formant's) as its frequency; its RMS (OnePole of the square over follow s)
// x 2.sqrt, the emphasis's gain there taken out, as its level: a SinOsc each, count of them. up moves them (semitones);
// scale (1 semitones, 2 major, 3 minor, 4 pentatonic, from root) rounds them to the nearest step (ties down), then
// glides 5 ms. Odd sines lean right, even left, by width; mix with the dry, level.
SynthDef.new(\one_ins_sinespeech, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toaux = 0, toecho = 0, side = 0, count = 3, glide = 0.02, follow = 0.015, up = 0, scale = 0, root = 0, width = 0.3, mix = 1, level = 6|
	var in, x, sr, bg, ba, bq, snap, l, r, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	sr = SampleRate.ir;
	x = (in[0] + in[1]) * 0.5;
	x = x - (0.95 * Delay1.ar(x));   // pre-emphasis, as speech analysis
	bg = exp(-2 / (glide * sr)); ba = exp(-1 / (follow * sr)); bq = exp(-1 / (0.005 * sr));
	// per semitone of the octave: its nearest step in the scale chosen (1: itself)
	snap = 12.collect { |pc| Select.kr(scale.clip(1, 4) - 1, [pc, [0, 0, 2, 2, 4, 5, 5, 7, 7, 9, 9, 11][pc], [0, 0, 2, 3, 3, 5, 5, 7, 8, 8, 10, 10][pc], [0, 0, 2, 2, 4, 4, 7, 7, 7, 9, 9, 12][pc]]) };
	l = 0; r = 0;
	[[200, 800], [800, 2300], [2300, 3500], [3500, 5000]].do { |reg, k|
		var y = BLowPass.ar(BLowPass.ar(BLowPass.ar(BHiPass.ar(BHiPass.ar(BHiPass.ar(x, reg[0], 2.sqrt), reg[0], 2.sqrt), reg[0], 2.sqrt), reg[1], 2.sqrt), reg[1], 2.sqrt), reg[1], 2.sqrt);
		var pw = OnePole.ar(y * y, ba);
		var c0 = OnePole.ar(OnePole.ar((y > 0) * (Delay1.ar(y) <= 0), bg), bg), h0 = (c0 * sr).clip(reg[0], reg[1]);
		var y1 = BPF.ar(y, h0, 0.3), c1 = OnePole.ar(OnePole.ar((y1 > 0) * (Delay1.ar(y1) <= 0), bg), bg), h1 = (c1 * sr).clip(reg[0], reg[1]);
		var y2 = BPF.ar(y, h1, 0.3), c2 = OnePole.ar(OnePole.ar((y2 > 0) * (Delay1.ar(y2) <= 0), bg), bg), hr = (c2 * sr).clip(reg[0], reg[1]);
		var em = (1.9025 - (1.9 * cos(2pi * hr / sr))).sqrt;
		var hz = hr * (2 ** (up / 12));
		var m = ((hz / 440).log2 * 12) + 69 - root, rd = (m + 0.5).floor, pc = rd % 12;
		var qm = OnePole.ar(rd - pc + 12.collect({ |i| (pc > (i - 0.5)) * (pc < (i + 0.5)) * snap[i] }).sum, bq);
		var s;
		hz = Select.ar(scale > 0, [hz, 440 * (2 ** ((qm + root - 69) / 12))]);
		s = SinOsc.ar(hz) * pw.sqrt * 2.sqrt / em * (k < count);
		l = l + (s * if(k.odd, 1 - (0.5 * width), 1)); r = r + (s * if(k.odd, 1, 1 - (0.5 * width)));
	};
	sig = [(in[0] * (1 - mix)) + (l * level.dbamp * mix), (in[1] * (1 - mix)) + (r * level.dbamp * mix)];
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
