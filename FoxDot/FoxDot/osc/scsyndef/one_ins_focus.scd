// one_ins_focus: One's Focus (src/modules/space-units/effects.ts) as an insert, routed as one_ins_drive.
// Two BHiPass at 20 (low/20)^focus Hz, two BLowPass at 20000 (high/20000)^focus Hz (rq 1.4142); the side x
// 1 + (width - 1) focus; made up to the input's level: the powers above 150 Hz (BHiPass; (l^2 + r^2) / 2) through OnePole (0.2 s), the
// gain sqrt(in / out) at most 8, to the power makeup.
SynthDef.new(\one_ins_focus, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0, focus = 0, makeup = 1, low = 500, high = 2500, width = 0.15|
	var in, sig, fxon, hp, lp, l, r, mid, sd, a, b, c, pin, pout, gn;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	hp = (20 * ((low / 20) ** focus)).clip(10, SampleRate.ir * 0.45); lp = (20000 * ((high / 20000) ** focus)).clip(10, SampleRate.ir * 0.45);
	#l, r = in.collect { |x| BLowPass.ar(BLowPass.ar(BHiPass.ar(BHiPass.ar(x, hp, 1.4142), hp, 1.4142), lp, 1.4142), lp, 1.4142) };
	mid = (l + r) * 0.5; sd = (l - r) * 0.5 * (1 + ((width - 1) * focus));
	a = mid + sd; b = mid - sd;
	c = exp(-1 / (0.2 * SampleRate.ir));
	// the levels compared above 150 Hz (what it takes from the lows is not made up)
	pin = OnePole.ar((BHiPass.ar(in[0], 150, 1.4142).squared + BHiPass.ar(in[1], 150, 1.4142).squared) * 0.5, c);
	pout = OnePole.ar((BHiPass.ar(a, 150, 1.4142).squared + BHiPass.ar(b, 150, 1.4142).squared) * 0.5, c);
	gn = ((pin + 1e-9) / (pout + 1e-9)).sqrt.min(8) ** makeup;
	sig = [a, b] * gn;
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
