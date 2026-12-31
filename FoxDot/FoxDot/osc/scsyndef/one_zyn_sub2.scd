// one_zyn_sub2: One's SUB 2 (src/modules/zyn-units/synths2.ts, after ZynAddSubFX's SUBsynth as its manual describes it)
// as a FoxDot synth. White noise through, at each harmonic h of up to 16 (its place: harmonic, shifted, powered, stretched),
// one to three BPF of rq = (2^(band / 1200) - 1) · h^bscale; each × its profile's level · h^-((0.5 - bright) 2) ·
// √(1000 / (rq f)) · 1.25 · (1, 1.5, 1.9 for 1, 2, 3 stages); odd harmonics left (and 0.6 right), even right; the ADSR as
// One's (Env [0, 1, s, 0], curves 0, -4, -4, released at sus). The noise is SC's, One's its own: they match in level,
// envelope and spectrum, not sample by sample.
// Names that are FoxDot's or Python's renamed: aa/ad/as/ar→aatk/adec/asus/arel, velamp→velamt; velo this note's velocity.
SynthDef.new(\one_zyn_sub2, {
	|bus = 0, dry = 1, ins = -1, todrive = 0, toduck = 0, toecho = 0, tohall = 0, toaux = 0, side = 0, freq = 0, amp = 1, sus = 1, pan = 0, blur = 1,
	prof = 0, count = 12, bright = 0.5, posm = 0, posp = 0, band = 30, bscale = 0.3, stages = 2,
	aatk = 0.02, adec = 0.5, asus = 0.8, arel = 0.4, velamt = 0.5, velo = 0.8, level = -10, choke = -1, gl = 0, beat_dur = 0.5|
	var sig, sr, nz, rq0, tilt, st, sg, profs, e, l = 0, r = 0;
	var chk, fxon;
	sus = Select.kr(gl > 0, [sus, gl * beat_dur]);
	freq = In.kr(bus, 1);
	sr = SampleRate.ir;
	nz = WhiteNoise.ar;
	rq0 = (2 ** (band / 1200)) - 1; tilt = (0.5 - bright) * 2; st = stages.round.clip(1, 3);
	sg = Select.kr(st - 1, [1, 1.5, 1.9]);
	profs = [[1,0.5,0.3333333,0.25,0.2,0.1666667,0.1428571,0.125,0.1111111,0.1,0.09090909,0.08333333,0.07692308,0.07142857,0.06666667,0.0625],[1,0,0.3333333,0,0.2,0,0.1428571,0,0.1111111,0,0.09090909,0,0.07692308,0,0.06666667,0],[1,0.8,0.6,0.5,0,0.4,0,0.3,0,0,0,0.2,0,0,0,0.15],[1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[1,0.1435873,0.1038109,0.08246924,0.2759459,0.05962371,0.05270618,0.04736614,0.1724273,0.03962233,0.03671351,0.03424483,0.1284829,0.03027175,0.0286462,0.02720471],[0.2690874,0.6923387,1.044323,0.7294199,0.409741,0.5022628,0.6151017,0.4797954,0.2318389,0.07323954,0.02008029,0.009491606,0.007766354,0.007145728,0.006666734,0.006250001],[1,0.7071068,0.5773503,0.5,0.4472136,0.4082483,0.3779645,0.3535534,0.3333333,0.3162278,0.3015113,0.2886751,0,0,0,0]];
	16.do { |k|
		var h = k + 1, pos, f, rq, g, y1, y2, y3, y;
		pos = Select.kr(posm.round, [h, h + (posp * 4 * (h > 1).asInteger), h ** (1 + (posp * 0.25)), h * (1 + (posp * posp * 0.02 * ((h * h) - 1))).sqrt]);
		f = freq * pos;
		rq = (rq0 * (h ** bscale)).clip(0.0005, 2);
		g = Select.kr(prof.round, profs.collect { |p| p[k] }) * (h ** tilt.neg) * (1000 / (rq * f.max(1))).sqrt * 1.25 * sg * (f < (sr * 0.45)) * (h <= count.round);
		f = f.min(sr * 0.45);
		y1 = BPF.ar(nz, f, rq); y2 = BPF.ar(y1, f, rq); y3 = BPF.ar(y2, f, rq);
		y = Select.ar(st - 1, [y1, y2, y3]) * g;
		if (h.odd) { l = l + y; r = r + (y * 0.6) } { r = r + y; l = l + (y * 0.6) };
	};
	e = EnvGen.ar(Env([0, 1, asus, 0], [aatk, adec, arel], [0, -4, -4], releaseNode: 2), Trig1.kr(1, sus)) * (1 - velamt + (velamt * velo));
	FreeSelf.kr(TDelay.kr(Impulse.kr(0), sus + arel + 0.05));
	sig = Balance2.ar(l * e, r * e, pan, 2.sqrt) * level.dbamp * amp;
	chk = [Rand(1, 1000000), Sweep.kr(1, 1) < (ControlDur.ir * 1.5), Select.kr(choke >= 0, [15399, 15400 + choke.max(0)])];
	chk = chk ++ [In.kr(chk[2])];
	ReplaceOut.kr(chk[2], Select.kr(chk[1], [chk[3], chk[0]]));
	sig = sig * EnvGen.kr(Env.asr(0, 1, 0.002), (chk[1] + ((chk[3] - chk[0]).abs < 0.5) + (choke < 0)).min(1), doneAction: 2);
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(ins.max(0), sig * dry * (ins >= 0));
	ReplaceOut.ar(bus, Select.ar((dry > 0) * (ins < 0), [((LFPulse.ar(SampleRate.ir / 2) * 2) - 1) * 0.00012 ! 2, sig * dry]));
}).add;
