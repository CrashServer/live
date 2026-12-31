// one_fx_bus: One's (Unreason's) EQ on the whole mix, as the songs' "Bus" unit (a low cut under the kick's
// fundamental before the Out). Reads the speakers (bus 0-1) and replaces them, so it runs last, after the notes and
// One's effects. Ported from unreason/src/devices/eq/dsp.ts: RBJ cookbook biquads; the cuts 4th-order Butterworth
// (two sections, Q 0.5412 and 1.3066), switched by lc / hc (0-1, a crossfade); low shelf, peak, high shelf; out gain.
// Then One's own way out (one/src/engine/worklet.ts): the Out's level (ovol, dB) and its limiter, which acts only on
// overs: the gain falls at once to keep the louder channel at 0.98 and comes back by 0.0002 of the way a sample (at
// 48 kHz; ~100 ms) - a peak follower of 1 - 0.98 / peak. limit=0 leaves it out.
// glue=1: before all that, the two units most songs end on (one/src/modules/table-units/effects.ts): Glue (a 4:1 bus
// compressor, 10 dB knee, deaf under 60 Hz, fast and slow releases, its level made up) and Ceiling (drive, then a limiter
// that sees 1.5 ms ahead). pre: the level into them.
SynthDef.new(\one_fx_bus, {
	|glue = 0, pre = 0, thr = -18, drive = 1.5, top = -0.5, ovol = 0, limit = 1, lc = 0, lcf = 30, lsf = 120, lsg = 0, mf = 1000, mg = 0, mq = 0.7, hsf = 8000, hsg = 0, hc = 0, hcf = 18000, out = 0|
	var sr = SampleRate.ir, x, l, h, sos, pass, shelf, peak, pk, u, g, d, want, c, need;
	// a biquad from the cookbook's (b0 b1 b2 a0 a1 a2): SC's SOS adds b1 y1 + b2 y2, so the a's go in negated
	sos = { |sig, c| SOS.ar(sig, c[0] / c[3], c[1] / c[3], c[2] / c[3], c[4].neg / c[3], c[5].neg / c[3]) };
	pass = { |hi, f, q| var w = 2pi * f.clip(10, sr * 0.45) / sr, cs = cos(w), al = sin(w) / (2 * q), k = if(hi, 1 + cs, 1 - cs);
		[k / 2, if(hi, k.neg, k), k / 2, 1 + al, -2 * cs, 1 - al] };
	shelf = { |hi, f, g| var a = 10 ** (g / 40), w = 2pi * f.clip(10, sr * 0.45) / sr, cs = cos(w), s = if(hi, -1, 1),
		al = sin(w) / sqrt(2), r = 2 * sqrt(a) * al, p = a + 1, m = a - 1;
		[a * (p - (s * m * cs) + r), 2 * s * a * (m - (s * p * cs)), a * (p - (s * m * cs) - r), p + (s * m * cs) + r, -2 * s * (m + (s * p * cs)), p + (s * m * cs) - r] };
	peak = { |f, g, q| var a = 10 ** (g / 40), w = 2pi * f.clip(10, sr * 0.45) / sr, cs = cos(w), al = sin(w) / (2 * q);
		[1 + (al * a), -2 * cs, 1 - (al * a), 1 + (al / a), -2 * cs, 1 - (al / a)] };
	x = In.ar(0, 2);
	g = x * pre.dbamp;
	d = g - OnePole.ar(g, exp(-2pi * 60 / sr));
	d = (d[0].abs.max(d[1].abs) + 1e-7).ampdb - thr;
	want = Select.ar((d > -5) + (d >= 5), [K2A.ar(0), (d + 5).squared * 0.0375, d * 0.75]);
	// LagUD's times are to -60 dB: 6.91 times One's
	want = LagUD.ar(want, 0.006 * 6.91, 0.06 * 6.91).max(LagUD.ar(want, 0.25 * 6.91, 0.9 * 6.91) * 0.8);
	g = g * ((thr * -0.2475) - want + drive).dbamp;
	c = top.dbamp;
	need = 1 - (c / g[0].abs.max(g[1].abs).max(c));
	need = (0..6).collect({ |i| DelayN.ar(need, 0.002, i * 0.00025) }).reduce(\max);
	g = (DelayN.ar(g, 0.002, 0.0015) * (1 - LagUD.ar(need, 0.0012, 0.04 * 6.91))).clip2(c);
	x = Select.ar(glue > 0, [x, g]);
	l = sos.(sos.(x, pass.(true, lcf, 0.5412)), pass.(true, lcf, 1.3066));
	x = x + ((l - x) * lc.clip(0, 1));
	x = sos.(sos.(sos.(x, shelf.(false, lsf, lsg)), peak.(mf, mg, mq)), shelf.(true, hsf, hsg));
	h = sos.(sos.(x, pass.(false, hcf, 0.5412)), pass.(false, hcf, 1.3066));
	x = x + ((h - x) * hc.clip(0, 1));
	x = x * out.dbamp * ovol.dbamp;
	pk = x[0].abs.max(x[1].abs);
	u = PeakFollower.ar((1 - (0.98 / pk.max(1e-9))).max(0), 0.9998 ** (48000 / sr));
	x = x * (1 - (u * (limit > 0)));
	ReplaceOut.ar(0, x);
}).add;
