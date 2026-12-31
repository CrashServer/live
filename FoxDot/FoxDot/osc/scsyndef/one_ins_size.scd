// one_ins_size: One's Size (src/modules/space-units/effects.ts) as an insert, routed as one_ins_drive.
// Band j of nb (8-16; 100 Hz-8 kHz, 100 80^(j/(nb-1)), rq 2^(bw/2) - 2^(-bw/2), bw = log2(80)/(nb-1) octaves): the mono
// sound's envelope there and at f_j 2^(size/12) (two BPF in series, Amplitude 5/30 ms, A2K); BPeakEQ at f_j by
// 20 log10 of their ratio (clip ±30 dB), all in series on each side; made up to the input's level as one_ins_focus.
SynthDef.new(\one_ins_size, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0, size = 5, bands = 14, mix = 1, level = 0|
	var in, sig, fxon, nb, ratio, top, m, yl, yr, c, pin, pout, gn;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	nb = bands.round.clip(8, 16); ratio = 2 ** (size / 12); top = SampleRate.ir * 0.45;
	m = (in[0] + in[1]) * 0.5;
	yl = in[0]; yr = in[1];
	16.do { |j|
		var jj = (nb - 1).min(j), bw = 80.log2 / (nb - 1), f = 100 * (80 ** (jj / (nb - 1))), rq = (2 ** (bw / 2)) - (2 ** (bw.neg / 2));
		var fc = f.clip(20, top), fa = (f * ratio).clip(20, top);
		var ec = A2K.kr(Amplitude.ar(BPF.ar(BPF.ar(m, fc, rq), fc, rq), 0.005, 0.03));
		var ea = A2K.kr(Amplitude.ar(BPF.ar(BPF.ar(m, fa, rq), fa, rq), 0.005, 0.03));
		var db = (j < nb) * (((ea + 1e-5) / (ec + 1e-5)).log10 * 20).clip(-30, 30);
		yl = BPeakEQ.ar(yl, fc, rq, db); yr = BPeakEQ.ar(yr, fc, rq, db);
	};
	c = exp(-1 / (0.2 * SampleRate.ir));
	pin = OnePole.ar((in[0].squared + in[1].squared) * 0.5, c);
	pout = OnePole.ar((yl.squared + yr.squared) * 0.5, c);
	gn = ((pin + 1e-9) / (pout + 1e-9)).sqrt.min(8);
	sig = (in * (1 - mix)) + ([yl, yr] * gn * mix * level.dbamp);
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
