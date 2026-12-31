// one_ins_barber: One's Barber (src/modules/artefact-units/effects.ts) as an insert, routed as one_ins_drive.
// count (3-12) band-passes (BPF: its coefficients ramp across each control block, as One's ScBpf does), the k-th at
// low 2^(spacing x), x = (k + rate/60 t) mod count, its gain a raised cosine over x (0 at both ends): a circle of
// resonances an octave apart that glides forever. Peaks: (1 - depth) in + 2 depth sum, x level x sqrt(q / 2);
// notches: in - depth sum, x level. Then dry / wet by mix.
SynthDef.new(\one_ins_barber, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0, rate = 8, count = 8, spacing = 1, low = 40, mode = 0, q = 8, depth = 0.9, level = 0, mix = 1|
	var in, cnt, pos, rq, sums, notch, gain, wet, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	cnt = count.round.clip(3, 12);
	pos = Sweep.kr(0, rate / 60);
	rq = 1 / q;
	sums = in.collect { |x|
		Mix.fill(12, { |k|
			var p = (k + pos) % cnt, f = (low * (2 ** (p * spacing))).min(SampleRate.ir * 0.45);
			var g = (k < cnt) * (p > 0) * (p < cnt) * (0.5 - (0.5 * cos(2pi * p / cnt)));
			BPF.ar(x, f, rq) * g
		})
	};
	notch = mode >= 0.5;
	gain = level.dbamp * Select.kr(notch, [(q / 2).sqrt, 1]);
	wet = in.collect { |x, i| Select.ar(notch, [((1 - depth) * x) + (depth * sums[i] * 2), x - (depth * sums[i])]) };
	sig = (in * (1 - mix)) + (wet * gain * mix);
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
