// One's fixed auto-pan, a FoxDot player effect (In / ReplaceOut on the player's bus), for live2026_riga's `spin`
// (Util.py: spinPan). The original's FSinOsc is a two-pole resonator started from its iphase with 2 cos w in single
// precision: at spin 1-3 (0.5-1.5 Hz) the rounding leaves it far louder than 1, and the sound comes out 4 to 14 dB over
// what went in (+20 dB on a bell). Here a SinOsc (a sine at any rate) with the same phases, 1 and 3 radians.
// As One's cx-spin with fix=1. To use it in FoxDot, next to Util.py's spin:
//   fx = FxList.new('spinx', 'one_fx_spin', {'spinx': 0, 'sus': 1}, order=2)
//   (spinx: the turns per 2 s, as spin's)
SynthDef.new(\one_fx_spin, {|bus, spinx = 0, sus = 1|
	var osc;
	osc = In.ar(bus, 2);
	osc = osc * [SinOsc.ar(spinx / 2, 1, 0.5, 0.5), SinOsc.ar(spinx / 2, 3, 0.5, 0.5)];
	ReplaceOut.ar(bus, osc)
}).add;
