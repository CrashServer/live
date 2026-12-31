// One's fixed multiband compressor, a FoxDot player effect (In / ReplaceOut on the player's bus), for live2026_riga's
// `mbcomp` (crashFX.py: mbcomp, "tighten lows without squashing highs"). The original passes 1 / mbcrat as Compander's
// slopeBelow (its 4th arg) and 1 as slopeAbove: nothing over the thresholds is compressed, and what is under them is
// lifted, quiet bands by up to +26 dB (+21 dB on a kit). Here the two are swapped, as meant: 1 below, 1 / mbcrat above.
// The same bands, thresholds and times. As One's cx-mbcomp with fix=1. To use it in FoxDot, next to crashFX.py's mbcomp:
//   fx = FxList.new('mbcompx', 'one_fx_mbcomp', {'mbcompx': 0, 'mbcxlo': 200, 'mbcxhi': 3000, 'mbcrat': 3, 'mbcatk': 0.01, 'mbcrel': 0.1}, order=2)
//   (mbcompx: the mix, 0 to 1, as mbcomp's)
SynthDef.new(\one_fx_mbcomp, {|bus, mbcompx = 0, mbcxlo = 200, mbcxhi = 3000, mbcrat = 3, mbcatk = 0.01, mbcrel = 0.1, sus = 1|
	var osc, dry, lo, mid, hi, slope;
	osc = In.ar(bus, 2);
	dry = osc;
	slope = 1 / mbcrat.max(1);
	lo = LPF.ar(LPF.ar(osc, mbcxlo), mbcxlo);
	hi = HPF.ar(HPF.ar(osc, mbcxhi), mbcxhi);
	mid = osc - lo - hi;
	lo = Compander.ar(lo, lo, 0.3, 1, slope, mbcatk, mbcrel);
	mid = Compander.ar(mid, mid, 0.25, 1, slope, mbcatk, mbcrel);
	hi = Compander.ar(hi, hi, 0.2, 1, slope, mbcatk, mbcrel);
	osc = XFade2.ar(dry, LeakDC.ar(lo + mid + hi), mbcompx * 2 - 1);
	ReplaceOut.ar(bus, osc)
}).add;
