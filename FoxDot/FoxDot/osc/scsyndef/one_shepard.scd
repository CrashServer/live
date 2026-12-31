// one_shepard: One's Shepard (src/modules/artefact-units/instruments.ts) as a FoxDot synth. The note is a circle of
// span (4-10) components an octave apart, the k-th at fmin 2^x, x = (n/12 + orate/60 t + k) mod span (n the note,
// t seconds of the song (one_clock's bus, else since the note began), fmin = centre / 2^(span/2)); each component's harmonics 1-4 (2-4 by rich: 0.5, 0.33, 0.25)
// faded by a raised cosine over x + log2(h) in 0..span (and silent above 0.45 sr); fifth: a second circle 7 semitones up, harmonics 1-2.
// Even components left, odd right (each 0.7 on the other side). SC's Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4]),
// x (1 - velamp + velamp velo), / (span/2 (1 + 0.6 rich)), OnePole at tone, level.
// One works out each partial every 32 samples and goes there in a straight line; here every sample.
// Names as One's except rate→orate (a FoxDot keyword), att/rel→aatk/arel, vel→velamp, vol→level; velo this note's velocity.
SynthDef.new(\one_shepard, {
	|bus = 0, dry = 1, ins = -1, todrive = 0, toduck = 0, toecho = 0, tohall = 0, toaux = 0, side = 0, freq = 0, amp = 1, sus = 1, pan = 0, blur = 1,
	orate = 2, span = 8, centre = 440, rich = 0, fifth = 0, aatk = 0.8, arel = 2.5, tone = 9000, velamp = 0.5, velo = 0.8, level = -10, choke = -1, gl = 0, beat_dur = 0.5|
	var n, t, ns, fmin, hw, lg, k2, nyq, base, env, e, l, r, y, z, vol, b, chk, fxon, sig;
	sus = Select.kr(gl > 0, [sus, gl * beat_dur]);
	freq = In.kr(bus, 1);
	n = freq.cpsmidi;
	// the song's time (one_clock's, read at the start) and the note's since: the circle carries on from note to note
	// at control rate: the gains and frequencies move slowly (the server has 64 wire buffers, for the sines alone)
	t = Latch.kr(In.kr(15390), Impulse.kr(0)) + Sweep.kr(0, 1);
	ns = span.round.clip(4, 10);
	fmin = centre / (2 ** (ns / 2));
	hw = [1, 0.5 * rich, 0.33 * rich, 0.25 * rich]; lg = [0, 1, 3.log2, 2];
	// even components left, odd right; summed by Mix (in fours: the server's 64 wire buffers hold it)
	y = List.new; z = List.new;
	k2 = 2pi / ns; nyq = SampleRate.ir * 0.45; base = (n / 12) + (orate / 60 * t);
	2.do { |c|
		var cg = if(c == 0, 1, fifth), bc = if(c == 0, base, base + (7 / 12));
		10.do { |k|
			var x = (bc + k) % ns, f = fmin * (2 ** x), on = (k < ns) * cg;
			// the fifth's circle: harmonics 1-2 (all 80 sines need more than the server's 64 wire buffers)
			if(c == 0, 4, 2).do { |h|
				// the raised cosine over x + log2(h): min(., ns) puts everything above the top at its 0
				var fh = if(h == 0, f, f * (h + 1)), xp = if(h == 0, x, x + lg[h]);
				var a = (xp.min(ns) * k2).cos.madd(-0.5, 0.5) * ((fh < nyq) * if(h == 0, on, on * hw[h]));
				if(k.odd) { z.add(SinOsc.ar(fh, 0, a)) } { y.add(SinOsc.ar(fh, 0, a)) };
			};
		};
	};
	y = Mix(y.asArray); z = Mix(z.asArray);
	env = EnvGen.ar(Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4], releaseNode: 2), Trig1.kr(1, sus));
	e = env * (1 - velamp + (velamp * velo));
	vol = level.dbamp / (ns * 0.5 * (1 + (rich * 0.6)));
	b = exp(-2pi * tone.min(SampleRate.ir * 0.45) / SampleRate.ir);
	l = OnePole.ar((y + (z * 0.7)) * e, b) * vol * amp;
	r = OnePole.ar(((y * 0.7) + z) * e, b) * vol * amp;
	FreeSelf.kr(TDelay.kr(Done.kr(env), 0.05));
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
