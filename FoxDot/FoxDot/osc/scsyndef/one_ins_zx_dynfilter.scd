// one_ins_zx_dynfilter: One's Dynamic filter (src/modules/zyn-units/fx2.ts, after ZynAddSubFX's DynamicFilter) as an
// insert, routed as one_ins_gate. The envelope: LagUD of |(L + R) / 2| (att, rel in ms); the cutoff
// freq · 2^(±sense · 6 · min(1, 4 env) + 2 depth lfo), within 20 Hz … 0.45 sr; BLowPass / BBandPass (× 1.5 √q) / BHiPass
// at it, coefficients each sample (all at audio rate); the vowel: three band-passes at 1, 1.6, 3.2 × it (1, 0.7, 0.4),
// a third as wide, × 2.4 √q.
SynthDef.new(\one_ins_zx_dynfilter, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0,
	mode = 0, freq = 300, q = 3, sense = 0.5, invert = 0, att = 5, rel = 150, depth = 0, rate = 0.5, stereo = 0, mix = 1, level = 0|
	var in, env, sens, rq, bw, mk, sig, fxon, bbp;
	// the vowel's band-passes: BBandPass's own formula (width bw / 3 octaves), as SOS (three BBandPass at audio rate in
	// one graph blew up here)
	bbp = { |x, cut, m|
		var w0 = 2pi * (cut * m).min(SampleRate.ir * 0.45) / SampleRate.ir, sn = w0.sin, al = sn * sinh(0.34657359027997 * (bw * 0.33) * w0 / sn), r = 1 / (1 + al);
		SOS.ar(x, al * r, 0, (al * r).neg, w0.cos * 2 * r, (1 - al) * r.neg)
	};
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	env = LagUD.ar(((in[0] + in[1]) * 0.5).abs, att / 1000, rel / 1000);
	sens = sense * Select.kr(invert > 0.5, [1, -1]);
	rq = K2A.ar(1 / q); bw = rq; mk = 1.5 * q.sqrt;
	sig = [0, 1].collect { |c|
		var x = in[c], lfo = SinOsc.ar(rate, c * pi * stereo), cut, w;
		cut = (freq * (2 ** ((sens * 6 * (env * 4).min(1)) + (depth * 2 * lfo)))).clip(20, SampleRate.ir * 0.45);
		w = Select.ar(mode.round, [BLowPass.ar(x, cut, rq), BBandPass.ar(x, cut, bw) * mk, BHiPass.ar(x, cut, rq),
			(bbp.(x, cut, 1) + (bbp.(x, cut, 1.6) * 0.7) + (bbp.(x, cut, 3.2) * 0.4)) * 1.6 * mk]);
		((x * (1 - mix)) + (w * mix)) * level.dbamp
	};
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
