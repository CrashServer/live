// one_ins_zx_alienwah: One's AlienWah (src/modules/zyn-units/fx2.ts, after ZynAddSubFX's as its manual describes it) as an
// insert, routed as one_ins_gate. Per side two resonances, each the real part of a complex one-pole of radius fb at an
// angle its frequency's: y = a (x - r cos θ x1) + 2 r cos θ y1 - r² y2 (SOS, coefficients each sample, a = 0.3 √(1 - r)),
// the second at ratio times the first, both swept by a sine LFO (the right side stereo × half a turn later).
SynthDef.new(\one_ins_zx_alienwah, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0,
	freq = 0.6, depth = 0.6, stereo = 0.5, centre = 700, ratio = 2.4, fb = 0.9, mix = 0.8, level = 0|
	var in, r, ga, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	r = fb.min(0.995); ga = 0.3 * (1 - r).sqrt;
	sig = [0, 1].collect { |c|
		var x = in[c], lfo = SinOsc.ar(freq, c * pi * stereo), w = 0;
		[1, ratio].do { |m|
			var f = (centre * m * (2 ** (depth * 2 * lfo))).min(SampleRate.ir * 0.45), cs = (2pi * f / SampleRate.ir).cos;
			w = w + SOS.ar(x, ga, ga.neg * r * cs, 0, 2 * r * cs, (r * r).neg);
		};
		((x * (1 - mix)) + (w * 0.5 * mix)) * level.dbamp
	};
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
