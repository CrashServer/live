// one_ins_distance: One's Distance (src/modules/space-units/effects.ts) as an insert, routed as one_ins_drive.
// d = distance: BLowPass (rq 1.4142) at 20 kHz 2^(-3 d air); the direct sound x (1 - 0.7 d); three DelayN taps a side of
// the mono sound (ms x (0.4 + 1.2 room)) x 0.8 d; four AllpassN in series a side on those (decay 0.2 + 2.3 room s) x d^1.5;
// the side x (1 - 0.9 narrow d); the level (drop d) dB.
SynthDef.new(\one_ins_distance, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0, distance = 0.5, room = 0.4, air = 1, narrow = 1, drop = -6|
	var in, sig, fxon, d, sc, fc, l, r, m, el, er, decay, tl, tr, yl, yr, mid, sd;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	d = distance; sc = 0.4 + (1.2 * room); decay = 0.2 + (2.3 * room);
	fc = (20000 * (2 ** (-3 * d * air))).clip(10, SampleRate.ir * 0.45);
	l = BLowPass.ar(in[0], fc, 1.4142); r = BLowPass.ar(in[1], fc, 1.4142);
	m = (l + r) * 0.5;
	el = [[5.3, 0.7], [14.1, -0.5], [31.3, 0.35]].collect { |q| DelayN.ar(m, 0.1, q[0] / 1000 * sc) * q[1] }.sum;
	er = [[9.7, 0.6], [21.9, -0.45], [43.7, 0.3]].collect { |q| DelayN.ar(m, 0.1, q[0] / 1000 * sc) * q[1] }.sum;
	tl = el; [13.7, 19.1, 29.3, 37.9].do { |t| tl = AllpassN.ar(tl, 0.08, t / 1000 * sc, decay) };
	tr = er; [11.3, 23.3, 31.7, 41.1].do { |t| tr = AllpassN.ar(tr, 0.08, t / 1000 * sc, decay) };
	yl = (l * (1 - (0.7 * d))) + (el * 0.8 * d) + (tl * (d ** 1.5));
	yr = (r * (1 - (0.7 * d))) + (er * 0.8 * d) + (tr * (d ** 1.5));
	mid = (yl + yr) * 0.5; sd = (yl - yr) * 0.5 * (1 - (0.9 * narrow * d));
	sig = [mid + sd, mid - sd] * (drop * d).dbamp;
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
