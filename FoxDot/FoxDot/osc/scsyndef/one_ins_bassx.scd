// one_ins_bassx: One's Presence Bass (src/modules/artefact-units/effects.ts) as an insert, routed as one_ins_drive.
// The band below freq (BLowPass twice, rq 1.4142) made into harmonics: |s| 1.5 + tanh(s dg) / tanh(dg) 0.5,
// dg = 1 + 5 drive; kept between freq and 5 freq (BHiPass twice, BLowPass), added by amount; cut takes the lows
// (BLowPass twice) out of the dry sound.
SynthDef.new(\one_ins_bassx, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0, freq = 110, amount = 0.7, drive = 0.3, cut = 0|
	var in, dg, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	dg = 1 + (5 * drive);
	sig = in.collect { |x|
		var s = BLowPass.ar(BLowPass.ar(x, freq, 1.4142), freq, 1.4142);
		var gen = (s.abs * 1.5) + ((s * dg).tanh / dg.tanh * 0.5);
		var h = BLowPass.ar(BHiPass.ar(BHiPass.ar(gen, freq, 1.4142), freq, 1.4142), freq * 5, 1.4142);
		var sub = BLowPass.ar(BLowPass.ar(x, freq, 1.4142), freq, 1.4142);
		x - (cut * sub) + (amount * h)
	};
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
