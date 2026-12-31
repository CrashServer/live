// one_ins_zx_sympathetic: One's Sympathetic (src/modules/zyn-units/fx2.ts, after ZynAddSubFX's) as an insert, routed as
// one_ins_gate. Twelve CombL strings (delay 1 / hz, -60 dB over decay s) at base + the tuning's semitones, the first
// `strings` heard; into them (L + R) / 2 · drive · (1 - feedback); even strings left (and 0.6 right), odd right; OnePole
// at tone; out: x (1 - mix) + (x + strings · ring) mix.
SynthDef.new(\one_ins_zx_sympathetic, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0,
	tuning = 0, base = 40, strings = 12, decay = 3, tone = 5000, drive = 1, ring = 1, mix = 1, level = 0|
	var in, x, tun, a = 0, z = 0, b, lp, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	x = (in[0] + in[1]) * 0.5 * drive;
	tun = [[0,1,2,3,4,5,6,7,8,9,10,11],[0,3,7,12,15,19,24,27,31,36,39,43],[0,4,7,12,16,19,24,28,31,36,40,43],[0,7,12,19,24,31,36,43,48,55,60,67],[0,5,10,15,19,24,12,17,22,27,31,36],[0,2,3,5,7,8,10,12,14,15,17,19]];
	12.do { |k|
		var dt = 1 / (440 * (2 ** ((base + Select.kr(tuning.round, tun.collect { |t| t[k] }) - 69) / 12))), d = dt.max(SampleDur.ir),
			fb = exp(log(0.001) * dt / decay), v = CombL.ar(x * (1 - fb), 0.05, d, decay) * (k < strings.round);
		if (k.odd) { z = z + v; a = a + (v * 0.6) } { a = a + v; z = z + (v * 0.6) };
	};
	b = exp(-2pi * tone.min(SampleRate.ir * 0.45) / SampleRate.ir);
	lp = [OnePole.ar(a, b), OnePole.ar(z, b)];
	sig = ((in * (1 - mix)) + ((in + (lp * ring)) * mix)) * level.dbamp;
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
