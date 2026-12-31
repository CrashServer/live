// one_wavetable: One's Wavetable as a FoxDot synth. Ported from one/src/modules/wave-units/dsp.ts, which is written to
// play as this does, block by block (One's knobs at control rate are this synth's .kr; what One ramps over a block is
// what SC's ar-with-kr binary ops ramp).
//  - the tables: foxdot/tables/wt_<tt>_<l>.wav, loaded by oneTables.py at bufbase + 8 table + level (level l: 512>>l
//    harmonics), each 32 waves of 2048 samples with guards (stride 2051): BufRd's cubic never leaves a wave
//  - A 8 copies, B 4 (unison: One goes to 16 on both), each a Phasor (+ random phase rnd), warped (sync,
//    bend +/−, mirror, squeeze, steps, FM by B: each mode sets its own coefficient, the others are nothing), read from
//    two neighbouring waves at the level the top copy can have under 0.45 sr, crossfaded by the position
//  - sub (sine, triangle, saw, square; one or two octaves under A), white noise through a one-pole (colour)
//  - drive: tanh(x g) / sqrt(g); filters: RLPF, MoogFF, RLPF→tanh→RLPF, BPF, RHPF, CombC ±, three BPFs (vowels)
//  - Env.adsr (curve −4) on the note (sus); envelopes 2 and 3 the same at .kr; two LFOs at .kr (free or every n beats);
//    eight modulation lines (from → to, amount), as One's
// Names as One's, except vol → level, vel → velamp (velo is the note's velocity). Not here: One's glide, mono/legato,
// voices, unison above 8, the drawn table and your own (tables 18 and 19 play table 17), the random-steps LFO's numbers.
SynthDef.new(\one_wavetable, {
	|bus = 0, dry = 1, ins = -1, todrive = 0, toduck = 0, toecho = 0, tohall = 0, toaux = 0, side = 0, freq = 0, amp = 1, sus = 1, pan = 0, blur = 1,
	velo = 0.8, choke = -1, gl = 0, beat_dur = 0.5, bufbase = 860,
	tabA = 0, posA = 0, warpA = 0, wamtA = 0, octA = 0, semiA = 0, fineA = 0, uniA = 1, detA = 0.2, blendA = 0.75, widthA = 0.8, rndA = 1, levA = 0.8, panA = 0,
	tabB = 0, posB = 0, warpB = 0, wamtB = 0, octB = 0, semiB = 0, fineB = 0, uniB = 1, detB = 0.2, blendB = 0.75, widthB = 0.8, rndB = 1, levB = 0, panB = 0,
	subl = 0, subshape = 0, suboct = 0, noisel = 0, ncol = 0, ftype = 1, fcut = 8000, fres = 0.1, fdrive = 0, ftrack = 0,
	aatk = 0.003, adec = 0.6, asus = 0.8, arel = 0.25, e2a = 0.002, e2d = 0.4, e2s = 0, e2r = 0.3, e3a = 0.5, e3d = 1, e3s = 0.5, e3r = 1,
	l1shape = 0, l1rate = 1, l1sync = 0, l2shape = 1, l2rate = 0.25, l2sync = 0,
	m1s = 0, m1d = 0, m1a = 0, m2s = 0, m2d = 0, m2a = 0, m3s = 0, m3d = 0, m3a = 0, m4s = 0, m4d = 0, m4a = 0,
	m5s = 0, m5d = 0, m5a = 0, m6s = 0, m6d = 0, m6a = 0, m7s = 0, m7d = 0, m7a = 0, m8s = 0, m8d = 0, m8a = 0, velamp = 0.5, level = -8|
	var sr, t, gate, kgate, note, divs, lrate, l1, l2, src, ms, md, ma, vals, mods, base, osc, ob, oa, sub, sf, nz, dg, xl, xr, cut, res, rq, fil, env, y, sig;
	var vi, vg, vrq, vw, vf, dly, cfb;
	var chk, fxon, is = { |a, b| BinaryOpUGen('==', a, b) };
	sus = Select.kr(gl > 0, [sus, gl * beat_dur]);   // the note's own length when FoxDot's sus is its life (gl, beats)
	freq = In.kr(bus, 1);
	sr = SampleRate.ir;
	t = Sweep.ar(1, 1);
	gate = t < sus;
	kgate = Sweep.kr(1, 1) < sus;
	note = freq.cpsmidi;
	// modulation, at control rate: the sources, then each destination's sum of the lines to it
	divs = [0.125, 1 / 6, 0.25, 1 / 3, 0.375, 0.5, 2 / 3, 0.75, 1, 2, 4, 8];
	lrate = { |r, y| Select.kr(y.round > 0, [r, 1 / (Select.kr((y.round - 1).clip(0, 11), divs) * beat_dur)]) };
	l1 = lrate.(l1rate, l1sync); l2 = lrate.(l2rate, l2sync);
	l1 = Select.kr(l1shape.round.clip(0, 5), [SinOsc.kr(l1), LFTri.kr(l1), LFSaw.kr(l1), LFSaw.kr(l1).neg, (LFPulse.kr(l1) * 2) - 1, LFNoise0.kr(l1)]);
	l2 = Select.kr(l2shape.round.clip(0, 5), [SinOsc.kr(l2), LFTri.kr(l2), LFSaw.kr(l2), LFSaw.kr(l2).neg, (LFPulse.kr(l2) * 2) - 1, LFNoise0.kr(l2)]);
	src = [0, EnvGen.kr(Env.adsr(e2a, e2d, e2s, e2r, 1, -4), kgate), EnvGen.kr(Env.adsr(e3a, e3d, e3s, e3r, 1, -4), kgate), l1, l2, velo, (note.round - 60) / 60];
	ms = [m1s, m2s, m3s, m4s, m5s, m6s, m7s, m8s].round; md = [m1d, m2d, m3d, m4d, m5d, m6d, m7d, m8d].round; ma = [m1a, m2a, m3a, m4a, m5a, m6a, m7a, m8a];
	// the first 4 lines (One has 8; past 4 the exporter warns): a 50 KB SynthDef holds 4 × 14 routes
	vals = 4.collect { |i| Select.kr(ms[i].clip(0, 6), src) * ma[i] };
	mods = 15.collect { |d| (d > 0).if({ vals.collect { |v, i| is.(md[i], d) * v }.sum }, { 0 }) };
	base = note.round + (12 * mods[7]);
	// an oscillator: its 8 copies summed to [left, right], and its first copy (B's goes to A's FM)
	osc = { |nc, q, tab, pos, warp, wamt, oct, semi, fine, uni, det, blend, width, rnd, lev, opan, fmin|
		var isa = q == 0, mode = warp.round, wa = (wamt + mods[3 + q]).clip(0, 1), semis, u, xs, gs, nrm, top, lvl, bufnum, fr, f0, g, b0;
		var s, e, mm, w, nq, fm, l = 0, r = 0, first;
		pos = (pos + mods[1 + q]).clip(0, 1);
		lev = lev * (1 + mods[8 + q]).max(0); opan = opan + mods[10]; det = det * (1 + mods[13]).max(0);
		u = uni.round.clip(1, nc);
		semis = base + (12 * oct) + semi + (fine / 100);
		// copy c of u: at x = 2c/(u − 1) − 1 (−1…1), gain blend, the middle one (u odd) 1; together 1 (RMS)
		xs = 2 / (u - 1).max(1); xs = nc.collect { |c| (c == 0).if({ (u > 1).neg }, { (c * xs) - 1 }) };
		gs = [u % 2, 1 - blend]; gs = gs ++ [Select.kr(gs[0], [-1, (u - 1) / 2])];
		nrm = ((gs[0] * (1 - (blend * blend))) + (u * blend * blend)).max(1e-9).sqrt.reciprocal * lev;
		gs = nc.collect { |c| (c < u) * ((is.(c, gs[2]) * gs[1]) + blend) };
		top = (semis + (det * (u > 1))).midicps;
		lvl = (top * 512 / (0.45 * sr)).log2.ceil.clip(0, 7);
		bufnum = bufbase + (tab.round.clip(0, 17) * 8) + lvl;
		s = Select.kr(is.(mode, 1), [1, 1 + (15 * wa)]);
		e = Select.kr(is.(mode, 2), [Select.kr(is.(mode, 3), [1, 1 + (4 * wa)]), 1 / (1 + (4 * wa))]);
		mm = (is.(mode, 4)) * wa;
		w = Select.kr(is.(mode, 5), [1, 1 - (0.97 * wa)]);
		nq = Select.kr(is.(mode, 6), [1e-7, (2 ** (11 - (10 * wa))).round.reciprocal]);
		fm = isa.asInteger * is.(mode, 7) * 2 * wa;
		fr = DC.ar(31) * pos;
		f0 = fr.floor.min(30); g = fr - f0; b0 = (f0 * 2051) + 1;
		nc.do { |c|
			var ph, p, i, y0, y, pp, a, gc;
			ph = (Phasor.ar(0, (semis + (det * xs[c])).midicps / sr, 0, 1) + Rand(0, rnd)).frac;
			p = (ph * s).frac;
			p = p.pow(e);
			p = p + (mm * (2 - (4 * p)).min(0));   // p + mm ((1 − |2p − 1|) − p), as One: the same for p in 0…1
			p = (p / w).min(1);
			p = p.round(nq);
			if(isa) { p = p + (fm * fmin) };
			p = p.frac;
			i = b0 + (p * 2048);
			y0 = BufRd.ar(1, bufnum, i, 1, 4);
			y = y0 + ((BufRd.ar(1, bufnum, i + 2051, 1, 4) - y0) * g);
			if(c == 0) { first = y };
			pp = ((xs[c] * width) + opan).clip(-1, 1); a = (pp + 1) * (pi / 4); gc = gs[c] * nrm;
			l = l + (y * (gc * a.cos)); r = r + (y * (gc * a.sin));
		};
		[l, r, first]
	};
	ob = osc.(4, 1, tabB, posB, warpB, wamtB, octB, semiB, fineB, uniB, detB, blendB, widthB, rndB, levB, panB, 0);
	oa = osc.(8, 0, tabA, posA, warpA, wamtA, octA, semiA, fineA, uniA, detA, blendA, widthA, rndA, levA, panA, ob[2]);
	sf = (base + (12 * octA) + semiA - (12 * (1 + suboct.round))).midicps;
	sub = Select.ar(subshape.round.clip(0, 3), [SinOsc.ar(sf), LFTri.ar(sf), LFSaw.ar(sf), (LFPulse.ar(sf) * 2) - 1]) * (subl + mods[12]).max(0);
	nz = OnePole.ar(WhiteNoise.ar * (1 - ncol.clip(-0.95, 0.95).abs), ncol.clip(-0.95, 0.95)) * (noisel + mods[11]).max(0);
	dg = 1 + (15 * (fdrive + mods[14]).clip(0, 1));
	xl = ((oa[0] + ob[0] + sub + nz) * dg).tanh * dg.sqrt.reciprocal;
	xr = ((oa[1] + ob[1] + sub + nz) * dg).tanh * dg.sqrt.reciprocal;
	cut = (fcut * (2 ** ((6 * mods[5]) + (ftrack * (note.round - 60) / 12)))).clip(20, sr * 0.45);
	res = (fres + mods[6]).clip(0, 1);
	vi = (4 * (cut / 80).log / 100.log).clip(0, 3.999); vg = vi - vi.floor; vi = vi.floor; vrq = 0.04 + (0.2 * (1 - res));
	vw = [[800, 1150, 2900], [400, 1700, 2600], [300, 2200, 3000], [450, 800, 2830], [325, 700, 2700], [325, 700, 2700]];
	vf = 3.collect { |j| var a = Select.kr(vi, vw.collect { |z| z[j] }), b = Select.kr(vi + 1, vw.collect { |z| z[j] }); a + ((b - a) * vg) };
	dly = 1 / cut.clip(20, sr / 4); cfb = 0.05 + (3 * res * res);
	fil = { |x|
		Select.ar(ftype.round.clip(0, 8), [
			x,
			RLPF.ar(x, cut.min(0.475 * sr / (1.4 - (1.3 * res)).max(0.1)), (1.4 - (1.3 * res)).max(0.1)),
			MoogFF.ar(x, cut, res * 3.9),
			RLPF.ar((1.6 * RLPF.ar(x, cut.min(0.475 * sr / (1.6 - (1.3 * res)).max(0.1)), (1.6 - (1.3 * res)).max(0.1))).tanh, cut, (1 - (0.85 * res)).max(0.1)) * 0.8,
			BPF.ar(x, cut, (1.5 - (1.4 * res)).max(0.05)),
			RHPF.ar(x, cut.min(0.475 * sr / (1.4 - (1.3 * res)).max(0.1)), (1.4 - (1.3 * res)).max(0.1)),
			(x + CombC.ar(x, 0.06, dly, cfb)) * 0.5,
			(x + CombC.ar(x, 0.06, dly, cfb.neg)) * 0.5,
			((BPF.ar(x, vf[0], vrq)) + (BPF.ar(x, vf[1], vrq) * 0.7) + (BPF.ar(x, vf[2], vrq) * 0.45)) * 4
		])
	};
	env = EnvGen.ar(Env.adsr(aatk, adec, asus, arel, 1, -4), gate, doneAction: 2) * (1 - velamp + (velamp * velo)) * level.dbamp * amp;
	sig = fil.([xl, xr]) * env;
	// One's routing, as one_boom's: dry to FoxDot's bus, the sends to the buses oneFX.py's effects run on.
	sig = Balance2.ar(sig[0], sig[1], pan, 2.sqrt);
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
