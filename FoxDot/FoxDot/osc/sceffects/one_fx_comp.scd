// One's fixed compander, a FoxDot player effect (In / ReplaceOut on the player's bus), for live2026_riga's `comp`
// (crashFX.py: comp). The original lifts what is under the threshold (comp_up < 1: by (level / comp)^(comp_up − 1)),
// and after a silence Compander's follower has fallen to nothing (about 1e-40 after 0.2 s), so the first block of the
// next sound gets a gain of millions: +100 dB on a bell after a rest, measured in One (it nulls against SC). Here the
// follower hears the sound two blocks (2 × ControlDur: 2.7 ms at 48 kHz) before it is companded, so its gain has nearly
// settled when the sound comes, and its level is held at comp / 1000 or more (the lift at most ×4, +12 dB, on what is
// 60 dB under the threshold). The same Compander otherwise; the sound 2.7 ms late. As One's cx-comp with fix=1.
// To use it in FoxDot, next to crashFX.py's comp:
//   fx = FxList.new('compx', 'one_fx_comp', {'compx': 0, 'comp_down': 1, 'comp_up': 0.8}, order=2)
//   (compx: the threshold, as comp's)
SynthDef.new(\one_fx_comp, {|bus, compx = 0, comp_down = 1, comp_up = 0.8, sus = 1|
	var osc;
	osc = In.ar(bus, 2);
	osc = Compander.ar(DelayN.ar(osc, 0.01, 2 * ControlDur.ir), osc.abs.max(compx.abs * 0.001), thresh: compx, slopeBelow: comp_up, slopeAbove: comp_down, clampTime: 0.01, relaxTime: 0.01);
	ReplaceOut.ar(bus, osc)
}).add;
