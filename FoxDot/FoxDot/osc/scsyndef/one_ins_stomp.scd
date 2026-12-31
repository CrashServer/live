// one_ins_stomp: One's Stomp (src/modules/rock-units/stomp/dsp.ts) as an insert, routed as one_ins_drive / one_ins_amp.
// Seven pedals (mode): 0 screamer, 1 rat, 2 muff, 3 fuzz face, 4 bender, 5 chainsaw (HM-2), 6 bass fuzz; each pedal's
// filters around its clipping as One's (SC's biquads), the stages anti-aliased as One's (soft: tanh with a bias; hard:
// a clip), blend: the clean input back (the bass fuzz: its lows only). All seven run; the mode picks one.
SynthDef.new(\one_ins_stomp, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0,
	mode = 2, gain = 0.6, tone = 0.5, bias = 0.2, low = 10, high = 12, blend = 0, level = 0|
	var sr = SampleRate.ir, x, y, hc, soft, hard, g, b3, p0, p1, p2, p3, p4, p5, p6, md, sig, fxon;
	x = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	md = mode.round.clip(0, 6); g = gain.clip(0, 1); tone = tone.clip(0, 1);
	hc = { |u| Select.ar(u.abs <= 1, [u.abs - 0.5, 0.5 * u * u]) };
	soft = { |u, b| var w = u + b, w1 = Delay1.ar(w), dw = w - w1,
		// F(w) - F(w1) with the parts that cancel taken first (|w| - |w1| is exact in float32): no rounding noise at high gain
		df = (w.abs - w1.abs) + ((1 + (-2 * w.abs).exp).log - (1 + (-2 * w1.abs).exp).log);
		Select.ar(dw.abs > 1e-3, [(w - (dw * 0.5)).tanh, df / dw.abs.max(1e-3) * dw.sign]) };
	hard = { |u| var u1 = Delay1.ar(u), du = u - u1, df = Select.ar((u.abs > 1) * (u1.abs > 1), [hc.(u) - hc.(u1), u.abs - u1.abs]);
		Select.ar(du.abs > 1e-3, [(u - (du * 0.5)).clip2(1), df / du.abs.max(1e-3) * du.sign]) };
	// screamer: only the mids clipped, riding on the clean
	p0 = x + soft.(BHiPass.ar(x, 720, 1) * (6 + (34 * g)).dbamp, 0);
	p0 = BLowPass.ar(BLowPass.ar(p0, 5000, 1.41), 700 * (9 ** tone), 1.41) * 0.5;
	// rat: op-amp gain whose bandwidth shrinks as it rises, hard clip, filter
	p1 = hard.(BLowPass.ar(BHiPass.ar(x, 60, 1.41) * (10 + (50 * g)).dbamp, (1.2e6 / (10 + (50 * g)).dbamp).clip(1500, 20000), 1.41));
	p1 = BLowPass.ar(p1, 500 * (28 ** tone), 1.41) * 0.25;
	// muff: two soft stages, the tone a low-pass and a high-pass crossfaded
	p2 = soft.(BHiPass.ar(x, 80, 1.41) * (10 + (30 * g)).dbamp, 0.1);
	p2 = BLowPass.ar(BHiPass.ar(p2, 60, 1.41), 4000, 1.41);
	p2 = BLowPass.ar(soft.(p2 * (6 + (18 * g)).dbamp, -0.1), 5000, 1.41);
	p2 = ((BLowPass.ar(p2, 600, 1.2) * (1 - tone)) + (BHiPass.ar(p2, 1600, 1.2) * tone)) * 0.5;
	// fuzz face: starved by bias
	b3 = 0.3 + (2 * bias.clip(0, 1));
	p3 = soft.(BHiPass.ar(x, 40, 1.41) * (6 + (30 * g)).dbamp, b3) - b3.tanh;
	p3 = soft.(p3 / (1.05 - b3.tanh), 0) * 0.25;
	p3 = BLowPass.ar(BLowPass.ar(p3, 6000, 1.41), 1500 * (5.3 ** tone), 1.41);
	// bender
	p4 = soft.(BHiPass.ar(x, 250, 0.9) * (12 + (30 * g)).dbamp, 0.3);
	p4 = soft.(BLowPass.ar(p4, 7000, 1.41) * 6.dbamp, 0);
	p4 = BLowPass.ar(BPeakEQ.ar(p4, 1200, 1, 4), 2000 * (5 ** tone), 1.41) * 0.35;
	// chainsaw: everything up, the colour peaks
	p5 = soft.(BHiPass.ar(x, 70, 1.41) * (20 + (26 * g)).dbamp, 0.2);
	p5 = BHiPass.ar(soft.(BLowPass.ar(p5, 5000, 1.41) * 10.dbamp, 0), 40, 1.41);
	p5 = BPeakEQ.ar(BPeakEQ.ar(BPeakEQ.ar(p5, 86, 1.25, low), 900, 0.5, high * 0.7), 1200, 0.5, high);
	p5 = BLowPass.ar(p5, 4000 * (2.5 ** tone), 1.41) * 0.07;
	// bass fuzz: above 250 Hz only, grunt and attack
	p6 = BLowPass.ar(soft.(BHiPass.ar(x, 250, 1) * (10 + (34 * g)).dbamp, 0.1), 5000, 1.41);
	p6 = BLowPass.ar(BHiShelf.ar(BPeakEQ.ar(p6, 120, 1, low), 2000, 1, high), 3000 * (3 ** tone), 1.41) * 0.5;
	y = LeakDC.ar(Select.ar(md, [p0, p1, p2, p3, p4, p5, p6]), 1 - (2pi * 12 / sr));
	y = y + Select.ar(md > 5.5, [x * blend, BLowPass.ar(x, 200, 1.41) * blend * 2]);
	sig = y * level.dbamp;
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
