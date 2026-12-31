// one_ins_zx_phaser: One's Phaser 2 (src/modules/zyn-units/fx2.ts, after ZynAddSubFX's Phaser) as an insert, routed as
// one_ins_gate. Twelve first-order all-passes (FOS: a, 1, -a; a = (tan(π f / sr) - 1) / (tan + 1)), f = centre ·
// 2^(3 depth lfo); the first `stages` of them heard. Analog: the LFO bent towards √|lfo| (hyper) and each stage pulled
// towards tanh(o dg) / dg (dist, dg = 1 + 4 dist). Out: x (1 - mix / 2) + y mix / 2.
SynthDef.new(\one_ins_zx_phaser, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0,
	rate = 0.3, depth = 0.6, centre = 800, stereo = 0.5, stages = 6, analog = 0, hyper = 0.5, dist = 0.3, mix = 1, level = 0|
	var in, hy, ds, dg, nst, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	hy = hyper * (analog > 0.5); ds = dist * (analog > 0.5); dg = 1 + (4 * dist); nst = stages.round.clip(1, 12);
	sig = [0, 1].collect { |c|
		var x = in[c], lfo = SinOsc.ar(rate, c * pi * stereo), f, tn, a, y, acc = 0;
		lfo = (lfo * (1 - hy)) + (hy * lfo.sign * lfo.abs.sqrt);
		f = (centre * (2 ** (depth * 3 * lfo))).min(SampleRate.ir * 0.45);
		tn = (pi * f / SampleRate.ir).tan; a = (tn - 1) / (tn + 1);
		y = x;
		12.do { |k|
			y = FOS.ar(y, a, 1, a.neg);
			y = y + (ds * (((y * dg).tanh / dg) - y));
			acc = acc + (y * BinaryOpUGen('==', nst, k + 1));
		};
		((x * (1 - (mix * 0.5))) + (acc * mix * 0.5)) * level.dbamp
	};
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
