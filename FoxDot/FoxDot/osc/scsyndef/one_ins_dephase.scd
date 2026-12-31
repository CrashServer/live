// one_ins_dephase: One's Dephase (src/modules/artefact-units/effects.ts) as an insert, routed as one_ins_drive.
//  - tape: a delay (DelayL, up to 30 ms) moved by three slow sines (0.31, 0.53, 0.87 Hz; wow cents at their peak) and two
//    fast ones (6.1, 9.7 Hz; flutter cents), each sine's amplitude (2^(cents/1200) - 1) / (2pi f) / count; bypassed at 0
//  - each side split into I and Q by Niemitalo's pair (four all-passes in z^-2 each, SOS.ar; the second chain a sample
//    late), then shifted: left down by shift/2 Hz, right up (I cos - Q sin, I cos + Q sin): the image turns at shift Hz
//  - dry cos(mix pi/2) + shifted sin(mix pi/2) (equal power: they are uncorrelated)
SynthDef.new(\one_ins_dephase, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0, shift = 0.2, mix = 1, wow = 0, flutter = 0|
	var in, aw, af, t, d, sig, ha, hb, iq, ph, c, s, dm, wm, l, r, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	aw = [0.31, 0.53, 0.87].collect { |f| ((2 ** (wow / 1200)) - 1) / (2pi * f) / 3 };
	af = [6.1, 9.7].collect { |f| ((2 ** (flutter / 1200)) - 1) / (2pi * f) / 2 };
	t = Sweep.ar(0, 1);
	d = aw.sum + af.sum + 0.001
		+ (aw[0] * sin(2pi * 0.31 * t)) + (aw[1] * sin((2pi * 0.53 * t) + 2.1)) + (aw[2] * sin((2pi * 0.87 * t) + 4.4))
		+ (af[0] * sin((2pi * 6.1 * t) + 0.7)) + (af[1] * sin((2pi * 9.7 * t) + 1.9));
	sig = Select.ar(((wow > 0) + (flutter > 0)).min(1), [in, DelayL.ar(in, 0.03, d)]);
	ha = [0.6923878, 0.9360654322959, 0.988229522686, 0.9987488452737].squared;
	hb = [0.4021921162426, 0.856171088242, 0.9722909545651, 0.9952884791278].squared;
	iq = sig.collect { |x|
		var a = x, b = x;
		ha.do { |k| a = SOS.ar(a, k, 0, -1, 0, k) };
		hb.do { |k| b = SOS.ar(b, k, 0, -1, 0, k) };
		[a, Delay1.ar(b)]
	};
	ph = Phasor.ar(0, shift / 2 / SampleRate.ir, 0, 1);
	c = cos(2pi * ph); s = sin(2pi * ph);
	dm = cos(mix * pi / 2); wm = sin(mix * pi / 2);
	l = (sig[0] * dm) + (((iq[0][0] * c) - (iq[0][1] * s)) * wm);
	r = (sig[1] * dm) + (((iq[1][0] * c) + (iq[1][1] * s)) * wm);
	sig = [l, r];
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
