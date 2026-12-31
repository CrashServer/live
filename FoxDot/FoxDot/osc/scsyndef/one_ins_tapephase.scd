// one_ins_tapephase: One's Tape Phase (src/modules/artefact-units/effects.ts) as an insert, routed as one_ins_drive.
// A copy of the sound through a delay (DelayL, up to 4 s) that goes 0 -> span s and back over time s (a triangle, eased:
// span tri^1.6): flanging, doubling, slap, canon. split 0: the copy on both sides, in + mix copy, / (1 + mix/2);
// split 1: the dry sound (mono) left, the copy (mono, by mix) right.
SynthDef.new(\one_ins_tapephase, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0, span = 0.5, time = 60, split = 1, mix = 1|
	var in, u, tri, d, cp, m, cm, nm, l, r, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	u = (Sweep.ar(0, 1) / time.max(1)) % 2;
	tri = 1 - (u - 1).abs;
	d = span.min(4) * (tri ** 1.6);
	cp = DelayL.ar(in, 4.1, d);
	m = (in[0] + in[1]) * 0.5; cm = (cp[0] + cp[1]) * 0.5; nm = 1 / (1 + (0.5 * mix));
	l = ((1 - split) * (in[0] + (mix * cp[0])) * nm) + (split * m);
	r = ((1 - split) * (in[1] + (mix * cp[1])) * nm) + (split * ((m * (1 - mix)) + (cm * mix)));
	sig = [l, r];
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
