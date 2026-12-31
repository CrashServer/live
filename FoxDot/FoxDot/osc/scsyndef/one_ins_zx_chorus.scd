// one_ins_zx_chorus: One's Chorus 2 (src/modules/zyn-units/fx2.ts, after ZynAddSubFX's Chorus/Flanger) as an insert,
// routed as one_ins_gate. Per side DelayC (cubic) of delay + depth · lfo ms (2 samples at least), its input the sound plus
// fb × its own output a block (64 samples) before (LocalIn), as One's.
SynthDef.new(\one_ins_zx_chorus, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0,
	delay = 15, depth = 4, rate = 0.6, stereo = 0.5, fb = 0, mix = 0.5, level = 0|
	var in, back, wet, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	back = LocalIn.ar(2);
	wet = [0, 1].collect { |c|
		var d = ((delay + (depth * SinOsc.ar(rate, c * pi * stereo))) / 1000 * SampleRate.ir).clip(2, 8187);
		DelayC.ar(in[c] + (fb * back[c]), 0.2, d / SampleRate.ir)
	};
	LocalOut.ar(wet);
	sig = ((in * (1 - mix)) + (wet * mix)) * level.dbamp;
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
