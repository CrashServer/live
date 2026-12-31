// one_pulse: One's Pulse (src/modules/rhythm-units/pulse.ts) as a FoxDot synth: rhythm into pitch (Stockhausen).
// An impulse train gliding from begin Hz to the note's pitch over gtime seconds (pmode 0 up, 1 up and back, 2 down),
// rate = begin (freq / begin)^(w^pcurve), through Ringz at pratio × freq, its decay min(oring, pcyc / rate) (worked
// out at control rate, as One does every 64 samples); Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4]) ×
// (1 - velamp + velamp velo), OnePole at tone, level.
// Names as One's except time→gtime, curve→pcurve, mode→pmode, ratio→pratio, ring→oring, cyc→pcyc, att/rel→aatk/arel,
// vel→velamp, vol→level; velo this note's velocity.
SynthDef.new(\one_pulse, {
	|bus = 0, dry = 1, ins = -1, todrive = 0, toduck = 0, toecho = 0, tohall = 0, toaux = 0, side = 0, freq = 0, amp = 1, sus = 1, pan = 0, blur = 1,
	begin = 4, gtime = 4, pcurve = 1, pmode = 0, pratio = 1, oring = 0.3, pcyc = 6, aatk = 0.002, arel = 0.3, tone = 9000, velamp = 0.5, velo = 0.8, level = -10, choke = -1, gl = 0, beat_dur = 0.5|
	var ta, tk, wa, wk, ra, rk, imp, dec, y, env, b, chk, fxon, sig;
	sus = Select.kr(gl > 0, [sus, gl * beat_dur]);
	freq = In.kr(bus, 1);
	begin = begin.max(0.1);
	ta = Sweep.ar(0, 1); tk = Sweep.kr(0, 1);   // seconds into the note; tk: at the block's start (Sweep.kr is 0 in the first block)
	wa = Select.ar(pmode.round.clip(0, 2), [(ta / gtime.max(1e-3)).min(1), Select.ar((ta / gtime.max(1e-3)) >= 1, [ta / gtime.max(1e-3), (2 - (ta / gtime.max(1e-3))).max(0)]), 1 - (ta / gtime.max(1e-3)).min(1)]);
	wk = Select.kr(pmode.round.clip(0, 2), [(tk / gtime.max(1e-3)).clip(0, 1), Select.kr((tk / gtime.max(1e-3)) >= 1, [(tk / gtime.max(1e-3)).max(0), (2 - (tk / gtime.max(1e-3))).max(0)]), 1 - (tk / gtime.max(1e-3)).clip(0, 1)]);
	ra = begin * ((freq / begin) ** (wa ** pcurve));
	rk = begin * ((freq / begin) ** (wk ** pcurve));
	imp = Impulse.ar(ra);
	dec = oring.min(pcyc / rk.max(0.01));
	y = Ringz.ar(imp, (freq * pratio).min(SampleRate.ir * 0.45), dec);
	env = EnvGen.ar(Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4], releaseNode: 2), Trig1.kr(1, sus));
	b = exp(-2pi * tone.min(SampleRate.ir * 0.45) / SampleRate.ir);
	y = OnePole.ar(y * env * (1 - velamp + (velamp * velo)), b) * level.dbamp * amp;
	FreeSelf.kr(TDelay.kr(Done.kr(env), 0.05));
	// One's routing, as one_boom's
	sig = Balance2.ar(y, y, pan, 2.sqrt);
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
