// one_ins_gate: One's Gate (src/modules/rock-units/gate/dsp.ts) as an insert, routed as one_ins_drive: Amplitude of the
// louder side (0.5 ms up, 30 ms down), Schmidt between thr - hyst and thr (dB), LagUD to it (att, rel in ms), down to
// range dB (-90 or lower: silence).
SynthDef.new(\one_ins_gate, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0,
	thr = -45, hyst = 6, att = 0.5, rel = 80, range = -90|
	var in, det, g, floor, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	det = Amplitude.ar(max(in[0].abs, in[1].abs), 0.0005, 0.03);
	g = LagUD.ar(Schmidt.ar(det, (thr - hyst).dbamp, thr.dbamp), att / 1000, rel / 1000);
	floor = Select.kr(range <= -89, [range.dbamp, 0]);
	sig = in * (floor + ((1 - floor) * g));
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
