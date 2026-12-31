// one_huggins: One's Huggins (src/modules/pitch-units/audio.ts) as a FoxDot synth: Huggins' binaural pitch, for
// headphones. WhiteNoise in both ears; the right one's through BAllPass at freq (rq width): half a cycle of phase turned
// in a narrow band there, which the brain hears as the note. twist blends the turned noise with the plain one; hint adds
// the note as a sine (for speakers). Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4]) x (1 - velamp + velamp velo),
// OnePole at tone, level.
// Names as One's except att/rel→aatk/arel, vel→velamp, vol→level, mix→twist; velo this note's velocity.
SynthDef.new(\one_huggins, {
	|bus = 0, dry = 1, ins = -1, todrive = 0, toduck = 0, toecho = 0, tohall = 0, toaux = 0, side = 0, freq = 0, amp = 1, sus = 1, pan = 0, blur = 1,
	width = 0.08, twist = 1, hint = 0, aatk = 0.05, arel = 0.4, tone = 9000, velamp = 0.3, velo = 0.8, level = -18, choke = -1, gl = 0, beat_dur = 0.5|
	var x, y, s, env, e, b, l, r, chk, fxon, sig;
	sus = Select.kr(gl > 0, [sus, gl * beat_dur]);
	freq = In.kr(bus, 1);
	x = WhiteNoise.ar;
	y = BAllPass.ar(x, freq.min(SampleRate.ir * 0.45), width);
	s = SinOsc.ar(freq) * hint;
	env = EnvGen.ar(Env([0, 1, 1, 0], [aatk, 0, arel], [0, 0, -4], releaseNode: 2), Trig1.kr(1, sus));
	e = env * (1 - velamp + (velamp * velo));
	b = exp(-2pi * tone.min(SampleRate.ir * 0.45) / SampleRate.ir);
	l = OnePole.ar((x + s) * e, b) * level.dbamp * amp;
	r = OnePole.ar((x + (twist * (y - x)) + s) * e, b) * level.dbamp * amp;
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
