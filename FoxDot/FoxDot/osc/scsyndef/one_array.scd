// one_array: One's Array (src/modules/artefact-units/instruments.ts) as a FoxDot synth: Risset's harmonic arpeggio.
// copies (2-12) of a harmonic tone, the c-th at freq + c spread Hz, each with harm (1-16) harmonics 1/h^tilt, all from
// phase 0; the right side's copies spread 1.04 times wider (the two sides beat apart). Summed in closed form, as One
// does: harmonic h of the copies is sin(2pi h (freq + (copies-1) d/2) t) x sin(copies th) / sin(th), th = pi h d t
// (near sin(th) = 0: copies cos(copies th) / cos(th)); silent above 0.45 sr.
// SC's Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4]) x (1 - velamp + velamp velo), / (copies sum(1/h^tilt)) x 2.8
// (all copies in phase is the loudest it gets), OnePole at tone, level.
// Names as One's except att/rel→aatk/arel, vel→velamp, vol→level; velo this note's velocity.
SynthDef.new(\one_array, {
	|bus = 0, dry = 1, ins = -1, todrive = 0, toduck = 0, toecho = 0, tohall = 0, toaux = 0, side = 0, freq = 0, amp = 1, sus = 1, pan = 0, blur = 1,
	copies = 9, spread = 0.06, harm = 10, tilt = 0.3, aatk = 1.5, arel = 3, tone = 9000, velamp = 0.5, velo = 0.8, level = -10, choke = -1, gl = 0, beat_dur = 0.5|
	var nc, nh, hw, sum, side2, env, e, l, r, vol, b, chk, fxon, sig;
	sus = Select.kr(gl > 0, [sus, gl * beat_dur]);
	freq = In.kr(bus, 1);
	nc = copies.round.clip(2, 12); nh = harm.round.clip(1, 16);
	hw = 16.collect { |h| (h < nh) * ((h + 1) ** tilt.neg) };
	sum = hw.sum;
	side2 = [1, 1.04].collect { |m|
		var d = spread * m;
		Mix.fill(16, { |h|
			var hd = (h + 1) * d, fc = (h + 1) * (freq + ((nc - 1) * d / 2));
			// sin(C th) / sin(th) at control rate: they beat at a few Hz (the server has 64 wire buffers, for the carriers)
			var num = SinOsc.kr(nc * hd / 2), den = SinOsc.kr(hd / 2);
			var near = nc * SinOsc.kr(nc * hd / 2, pi / 2) / SinOsc.kr(hd / 2, pi / 2);
			var dk = Select.kr(den.abs < 1e-4, [num / (den + (den.abs < 1e-4)), near]);
			SinOsc.ar(fc, 0, hw[h] * (fc < (SampleRate.ir * 0.45))) * dk
		})
	};
	l = side2[0]; r = side2[1];
	env = EnvGen.ar(Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4], releaseNode: 2), Trig1.kr(1, sus));
	e = env * (1 - velamp + (velamp * velo));
	vol = level.dbamp / (nc * sum) * 2.8;
	b = exp(-2pi * tone.min(SampleRate.ir * 0.45) / SampleRate.ir);
	l = OnePole.ar(l * e, b) * vol * amp;
	r = OnePole.ar(r * e, b) * vol * amp;
	FreeSelf.kr(TDelay.kr(Done.kr(env), 0.05));
	// One's routing, as one_boom's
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
