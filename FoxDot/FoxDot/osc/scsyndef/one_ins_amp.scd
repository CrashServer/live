// one_ins_amp: One's Amp (src/modules/rock-units/amp: dsp.ts, voices.ts) as an insert on one sound, on a bus of its own
// (oneFX.py's fx_insert gives it one): the player's dry path comes in on `inb` (its `ins` arg), this plays it through an
// amp and a cabinet and sends it on as an instrument does: dry to `outb` (0, the speakers; or the next insert's bus) and
// One's sends (todrive 2, toduck 6, tohall 8, toecho 10, toaux 12, side 14).
// gate → tight high-pass and mid push → three preamp stages (tanh with a bias, One's antiderivative anti-aliasing: the
// curve's integral F, (F(v) - F(v[-1])) / (v - v[-1]), or the curve at the midpoint under a step of 1e-3) with a coupling
// high-pass and a low-pass between them → tone stack → power amp with sag → presence, depth → cabinet (7 biquads).
// The voice and cabinet tables are voices.ts's: change both together.
SynthDef.new(\one_ins_amp, {
	|inb = 900, outb = 0, dry = 1, todrive = 0, toduck = 0, tohall = 0, toecho = 0, toaux = 0, side = 0,
	voice = 3, gain = 0.6, tight = 0.5, bass = 0, mid = 0, treble = 0, presence = 2, depth = 2, sag = 0.3, cab = 3, mic = 0.5, clean = 0, gate = -96, level = 0, mix = 1|
	var sr = SampleRate.ir, in, x, y, v, soft, tab, d0a, d0b, d1a, d1b, d2a, d2b, b0, b1, b2, tlo, thi, hump, lpf, midf, pd, clf,
		g1, g2, g3, make, trim, det, gt, h, k, m, ct, chp, chq, pks, wall, mica, yc, sig, fxon;
	in = In.ar(inb, 2);
	ReplaceOut.ar(inb, Silent.ar(2));
	v = voice.round.clip(0, 4);
	tab = { |a| Select.kr(v, a) };
	// clean, crunch, lead, high gain, bass
	d0a = tab.([0, 6, 12, 14, 3]); d0b = tab.([16, 22, 26, 26, 20]); d1a = tab.([0, 0, 6, 8, 0]); d1b = tab.([6, 12, 14, 14, 12]); d2a = tab.([0, 0, 0, 4, 0]); d2b = tab.([0, 0, 10, 12, 6]);
	b0 = tab.([0.05, 0.2, 0.2, 0.25, 0.15]); b1 = tab.([0, -0.1, -0.1, -0.15, -0.05]); b2 = tab.([0, 0, 0.05, 0.05, 0]);
	tlo = tab.([50, 70, 90, 120, 120]); thi = tab.([140, 240, 340, 480, 380]); hump = tab.([0, 2, 3, 4, 1]); lpf = tab.([9000, 7000, 6000, 5500, 5000]);
	midf = tab.([400, 650, 750, 500, 500]); pd = tab.([1.1, 1.5, 1.8, 2, 1.4]); clf = tab.([180, 180, 180, 180, 220]);
	gain = gain.clip(0, 1); tight = tight.clip(0, 1);
	g1 = (d0a + (gain * d0b)).dbamp; g2 = (d1a + (gain * d1b)).dbamp; g3 = (d2a + (gain * d2b)).dbamp;
	make = 1 / (g1 * g2 * g3).clip(1, 4); trim = 0.5 / (1 + gain);
	soft = { |u, b| var w = u + b, w1 = Delay1.ar(w), dw = w - w1,
		// F(w) - F(w1) with the parts that cancel taken first (|w| - |w1| is exact in float32): no rounding noise at high gain
		df = (w.abs - w1.abs) + ((1 + (-2 * w.abs).exp).log - (1 + (-2 * w1.abs).exp).log);
		Select.ar(dw.abs > 1e-3, [(w - (dw * 0.5)).tanh, df / dw.abs.max(1e-3) * dw.sign]) };
	// the gate, listening to both sides (Amplitude of the louder), opening at gate dB, shutting 6 dB under it
	det = Amplitude.ar(max(in[0].abs, in[1].abs), 0.0005, 0.03);
	gt = Select.ar(gate > -95, [DC.ar(1), LagUD.ar(Schmidt.ar(det, (gate - 6).dbamp, gate.dbamp), 0.0005, 0.08)]);
	x = in * gt;
	y = BPeakEQ.ar(BHiPass.ar(x, tlo + ((thi - tlo) * tight * (0.4 + (0.6 * gain))), 1.2), 800, 1.2, hump * tight);
	y = soft.(y * g1, b0); y = BLowPass.ar(BHiPass.ar(y, 25, 1.41), lpf, 1.2);
	y = soft.(y * g2, b1); y = BLowPass.ar(BHiPass.ar(y, 25, 1.41), lpf, 1.2);
	y = soft.(y * g3, b2);
	y = LeakDC.ar(y, 1 - (2pi * 12 / sr)) * make;
	y = BHiShelf.ar(BPeakEQ.ar(BLowShelf.ar(y, 100, 1, bass), midf, 1.4, mid), 2500, 1, treble);
	// the power amp: its headroom h sags with what it is given
	h = 1 / (1 + (sag.clip(0, 1) * 3 * Amplitude.ar(y, 0.004, 0.15)));
	y = soft.(y * pd / h, 0) * h / pd.tanh;
	y = BPeakEQ.ar(BHiShelf.ar(y, 4000, 1, presence), 90, 1, depth);
	// the cabinet: 1x12 open, 2x12, 4x12, 4x10 bass; mic 0 dark .. 1 bright
	ct = (cab.round - 1).clip(0, 3); k = { |a| Select.kr(ct, a) };
	m = mic.clip(0, 1) - 0.5;
	chp = k.([70, 80, 80, 45]); chq = k.([1.0, 0.9, 0.7, 1.0]);
	pks = [[k.([120, 100, 110, 90]), 1.2, k.([2, 3, 5, 3])], [k.([500, 450, 400, 650]), 1, k.([-2, -3, -4, -3])], [k.([2000, 2400, 2500, 2500]), 1, k.([3, 3, 5, 2])], [3800, 1.5, k.([0, -2, -4, -2])]];
	mica = k.([3, 3, 4, 2]); wall = k.([6500, 5600, 5000, 4500]) * (2 ** (m * 1.2));
	yc = BHiPass.ar(y, chp, chq);
	yc = BPeakEQ.ar(yc, pks[0][0], pks[0][1], pks[0][2]); yc = BPeakEQ.ar(yc, pks[1][0], pks[1][1], pks[1][2]);
	yc = BPeakEQ.ar(yc, pks[2][0], pks[2][1], pks[2][2] + (mica * m * 2)); yc = BPeakEQ.ar(yc, pks[3][0], pks[3][1], pks[3][2]);
	yc = BLowPass.ar(BLowPass.ar(yc, wall, 1.848), wall, 0.765);
	y = Select.ar(cab.round > 0, [y, yc]) * trim;
	y = y + (BLowPass.ar(x, clf, 1.41) * clean.clip(0, 1) * 1.5);
	sig = in + (((y * level.dbamp) - in) * mix.clip(0, 1));
	// sent only to effects that are not running: to the speakers instead (as One's instruments)
	fxon = In.kr(15360 + [2, 6, 8, 10, 12]);
	dry = Select.kr(dry > 0, [((todrive * (1 - fxon[0])) + (toduck * (1 - fxon[1])) + (tohall * (1 - fxon[2])) + (toecho * (1 - fxon[3])) + (toaux * (1 - fxon[4]))).min(1), dry]);
	Out.ar(2, sig * todrive); Out.ar(6, sig * toduck); Out.ar(8, sig * tohall); Out.ar(10, sig * toecho); Out.ar(12, sig * toaux); Out.ar(14, sig * side);
	Out.ar(outb, sig * dry);
}).add;
