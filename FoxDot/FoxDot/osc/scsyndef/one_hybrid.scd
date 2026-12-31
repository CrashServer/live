// one_hybrid: One's Hybrid (src/modules/space-units/hybrid.ts) as a FoxDot synth: one instrument's attack on another's body.
//  - the attack (strike, the tables' row): 8 sines at freq r, weight w, each x exp(-t m / hdec); WhiteNoise through BPF at
//    freq nr (rq) x nz 4 exp(-t / hdec); all x hit / (sum of w) x 1.5; it plays on through the release
//  - the body (body's row): 16 sines at freq r (x 1 + vib sin(5.5 Hz) min(1, t / 0.4)), weight w, x exp(-t k); even
//    partials left, odd right (x 0.8 on the other side); / sqrt(sum w x sqrt(sum w^2)), under Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4])
//  - x (1 - velamp + velamp velo), OnePole at tone, level dB. The tables are tables.ts's (printed by sctables.mjs).
// Names as One's except att/rel→aatk/arel, vel→velamp, vol→level; velo this note's velocity.
SynthDef.new(\one_hybrid, {
	|bus = 0, dry = 1, ins = -1, todrive = 0, toduck = 0, toecho = 0, tohall = 0, toaux = 0, side = 0, freq = 0, amp = 1, sus = 1, pan = 0, blur = 1,
	strike = 0, body = 0, hit = 0.7, hdec = 0.08, aatk = 0.06, arel = 0.6, tone = 9000, velamp = 0.5, velo = 0.8, level = -16, choke = -1, gl = 0, beat_dur = 0.5|
	var sr8, sw8, sm8, snz, snr, srq, ssum, br16, bw16, bk16, bvib, bsum;
	var si, bi, t, nyq, a, vib, bl, br, env, ve, l, r, b, chk, fxon, sig;
	// the tables (tables.ts): attacks' ratios, weights, how much faster each dies; noise amount, centre, rq; weights' sums
	sr8 = [[1, 2, 3, 4.02, 5.05, 6.1, 7.2, 11.3], [1, 2, 3, 4, 5, 6, 7, 8], [1, 3.99, 10.65, 20.3, 1, 1, 1, 1], [1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 8], [7.1, 9.83, 13.4, 17.9, 23.2, 2.76, 5.4, 1]];
	sw8 = [[1, 0.7, 0.55, 0.45, 0.35, 0.3, 0.25, 0.3], [1, 0.5, 0.3333333, 0.25, 0.2, 0.1666667, 0.1428571, 0.125], [1, 0.5, 0.25, 0.1, 0, 0, 0, 0], [0.4, 0.2297397, 0.1660975, 0.1319508, 0.1103784, 0.0953979, 0.0843299, 0.0757858], [0.2, 0.1, 0.0666667, 0.05, 0.04, 0.0333333, 0.0285714, 0.025], [0.6, 0.5, 0.45, 0.35, 0.3, 0.4, 0.3, 0.2]];
	sm8 = [[1, 1.25, 1.7, 2, 2.5, 2.9, 3.3, 5], [1, 1.6245048, 2.1576693, 2.6390158, 3.0851693, 3.5051441, 3.9045288, 4.2870939], [1, 2, 4, 6.5, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1, 1], [3.3, 4, 5, 6.7, 8.3, 2.5, 3.3, 2]];
	snz = [0.15, 0.05, 0.02, 0.8, 1, 0.3]; snr = [6, 4, 8, 3, 2, 12]; srq = [1, 2, 1, 0.5, 0.3, 1]; ssum = [3.9, 2.7178571, 1.85, 1.29368, 0.5435714, 3.1];
	// bodies' ratios, weights, fades (1/s); vibrato depth; norms sqrt(sum w x sqrt(sum w^2))
	br16 = [[0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 1, 1, 1, 1, 1, 1, 1], [1, 2, 3, 4, 5, 6, 7, 8, 1.0035, 2.007, 3.0105, 4.014, 5.0175, 6.021, 7.0245, 8.028], [1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [1, 2.32, 4.25, 6.63, 9.38, 12.6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]];
	bw16 = [[0.6, 1, 0.5, 0.6, 0.4, 0.4, 0.2, 0.2, 0.25, 0, 0, 0, 0, 0, 0, 0], [1, 0.5, 0.3333333, 0.25, 0.2, 0.1666667, 0.1428571, 0.125, 0.8, 0.4, 0.2666667, 0.2, 0.16, 0.1333333, 0.1142857, 0.1], [1, 0.08, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 0.6, 0.45, 0.3, 0.2, 0.12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 0.4665165, 0.2986528, 0.2176376, 0.170268, 0.1393265, 0.1175959, 0.1015315, 0.0891935, 0.0794328, 0.0715267, 0.0649981, 0.0595199, 0.0548604, 0.050851, 0.0473661]];
	bk16 = [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0.17, 0.33, 0.5, 0.7, 1, 1.4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]];
	bvib = [0, 0, 0, 0, 0.004]; bsum = [2.5441181, 2.7825969, 1.0408893, 1.8677023, 1.9137534];

	sus = Select.kr(gl > 0, [sus, gl * beat_dur]);
	freq = In.kr(bus, 1);
	si = strike.round.clip(0, 5); bi = body.round.clip(0, 4);
	t = Sweep.ar(0, 1); nyq = SampleRate.ir * 0.45;
	a = Mix.fill(8, { |k|
		var r = Select.kr(si, sr8.collect(_[k])), w = Select.kr(si, sw8.collect(_[k])), m = Select.kr(si, sm8.collect(_[k]));
		SinOsc.ar(freq * r, 0, w * ((freq * r) < nyq)) * exp(t.neg * m / hdec)
	});
	a = a + (Select.kr(si, snz) * 4 * exp(t.neg / hdec) * BPF.ar(WhiteNoise.ar, (freq * Select.kr(si, snr)).min(nyq), Select.kr(si, srq)));
	a = a * hit / Select.kr(si, ssum) * 1.5;
	vib = 1 + (Select.kr(bi, bvib) * SinOsc.ar(5.5) * (t / 0.4).min(1));
	bl = 0; br = 0;
	16.do { |k|
		var r = Select.kr(bi, br16.collect(_[k])), w = Select.kr(bi, bw16.collect(_[k])), kk = Select.kr(bi, bk16.collect(_[k]));
		var y = SinOsc.ar(freq * r * vib, 0, w * ((freq * r) < nyq)) * exp(t.neg * kk);
		if(k.odd) { br = br + y; bl = bl + (0.8 * y) } { bl = bl + y; br = br + (0.8 * y) };
	};
	env = EnvGen.ar(Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4], releaseNode: 2), Trig1.kr(1, sus));
	ve = 1 - velamp + (velamp * velo);
	b = exp(-2pi * tone.min(nyq) / SampleRate.ir);
	l = OnePole.ar((a + (bl * env / Select.kr(bi, bsum))) * ve, b) * level.dbamp * amp;
	r = OnePole.ar((a + (br * env / Select.kr(bi, bsum))) * ve, b) * level.dbamp * amp;
	FreeSelf.kr(TDelay.kr(Done.kr(env), 0.05));
	// One's routing, as one_sub's: dry to FoxDot's bus, the sends to the buses oneFX.py's effects run on.
	sig = Balance2.ar(l, r, pan, 2.sqrt);
	// one voice (choke >= 0, from the exporter): the next note of the same unit takes the voice over, this one fades
	// in 2 ms (its id on control bus 15400 + choke; choke < 0: plays as it is)
	chk = [Rand(1, 1000000), Sweep.kr(1, 1) < (ControlDur.ir * 1.5), Select.kr(choke >= 0, [15399, 15400 + choke.max(0)])];
	chk = chk ++ [In.kr(chk[2])];
	ReplaceOut.kr(chk[2], Select.kr(chk[1], [chk[3], chk[0]]));
	sig = sig * EnvGen.kr(Env.asr(0, 1, 0.002), (chk[1] + ((chk[3] - chk[0]).abs < 0.5) + (choke < 0)).min(1), doneAction: 2);
	// an effect that is not running (oneFX.py sets control bus 15360 + its bus to 1 while it runs): a sound sent only
	// to effects (dry = 0) plays dry instead of not at all; with dry above 0 it only loses that effect.
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	// an insert (ins: its bus, from fx_insert): the dry sound goes there, FoxDot's bus keeps the inaudible tone
	Out.ar(ins.max(0), sig * dry * (ins >= 0));
	ReplaceOut.ar(bus, Select.ar((dry > 0) * (ins < 0), [((LFPulse.ar(SampleRate.ir / 2) * 2) - 1) * 0.00012 ! 2, sig * dry]));
}).add;
