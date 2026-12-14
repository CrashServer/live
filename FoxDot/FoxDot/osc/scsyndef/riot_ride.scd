// riot_ride: One's Riot Kit, its ride, as a FoxDot synth. Ported from one/src/modules/rock-units/riot/dsp.ts.
// One sums the eight voices, then drives the sum (tanh(1 + 6 odrive)): here each hit is driven alone, which is
// One exactly for a hit on its own (overlapping hits are driven a little less together than in One).
// Args as One's, per voice: tune (st), dec (× the voice's decay), lvl (dB), pan; the kit's odrive and level (dB);
// velo: the hit's velocity (One: 1 accented, 1 - acc / 2 otherwise).
SynthDef.new(\riot_ride, {
	|bus = 0, dry = 1, ins = -1, todrive = 0, toduck = 0, toecho = 0, tohall = 0, toaux = 0, side = 0, freq = 0, amp = 1, sus = 1, blur = 1, tune = 0, dec = 1, lvl = -12, pan = 0, odrive = 0.3, level = -4, velo = 1, ocut = -1, choke = -1|
	var sig;
	var t = Sweep.ar(1, 1), tr = 2 ** (tune / 12), nz = WhiteNoise.ar, y, a, l, r, drv, svf, done, drop;
	var chk, fxon;
	// One's TPT state-variable filter at a set cutoff: lp and hp as the bilinear biquads, bp from them.
	svf = { |x, hz, k| var lp = BLowPass.ar(x, hz, k), hp = BHiPass.ar(x, hz, k); [lp, (x - lp - hp) / k, hp] };
	// a ping (3.2 and 4.56 kHz sines) over a wash (square waves from 520 Hz and noise, band-passed at 9 kHz, high-passed at 6 kHz)
	y = (Mix(LFPulse.ar(520 * tr * [1, 1.483, 1.932, 2.546, 2.63, 3.897], 0, 0.5, 2, -1)) * 0.12) + (nz * 0.3);
	y = (((SinOsc.ar(3200 * tr) * 0.25) + (SinOsc.ar(4560 * tr) * 0.15)) * (t.neg / (0.25 * dec)).exp)
		+ (svf.(svf.(y, 9000 * tr, 1.2)[1], 6000 * tr, 1.0)[2] * (t.neg / (1.2 * dec)).exp * 0.9);
	done = 4 * dec;
	y = y * velo;
	a = (pan.clip(-1, 1) + 1) * pi / 4;
	drv = 1 + (odrive * 6);
	l = (y * a.cos * lvl.dbamp * drv).tanh / drv.tanh;
	r = (y * a.sin * lvl.dbamp * drv).tanh / drv.tanh;
	Line.kr(0, 1, done, doneAction: 2);
	// One's routing, by name: dry goes to FoxDot's own bus, as any synth; the sends go to the buses oneFX.py's effects run
	// on: todrive 2, toduck 6, tohall 8, toecho 10, toaux 12, side 14 (what a ducker listens to). With no dry sound
	// (dry = 0, a sound going only through an effect) FoxDot's bus gets an inaudible tone at half the sample rate while
	// the note lives, so FoxDot does not free it as silent.
	sig = [l, r] * level.dbamp * 2.sqrt * amp;
	// ocut (from the exporter): a section turning this unit down silences it at once, as One does (control bus
	// 15700 + cut changes: oneFX's one_cut); ocut < 0: nothing
	sig = sig * EnvGen.kr(Env.asr(0, 1, 0.005), ((In.kr(15700 + ocut.max(0)) - Latch.kr(In.kr(15700 + ocut.max(0)), Impulse.kr(0))).abs < 0.5) + (ocut < 0), doneAction: 2);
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
