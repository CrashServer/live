// One's fixed chorus2, a FoxDot player effect (In / ReplaceOut on the player's bus), for live2026_riga's `chorus2`
// (crashFX.py). The original high-passes the wet with HPF.kr: a control-rate filter on the sound, which keeps one
// sample in 64 (a 750 Hz ghost of the chorus, ramped). Here HPF.ar. As One's cx-chorus2 with fix=1. To use it:
//   fx = FxList.new('chorus2x', 'one_fx_chorus2', {'chorus2x': 0, 'chorus2rate': 0.5, 'chorus2depth': 1, 'chorus2mode': 1}, order=2)
SynthDef.new(\one_fx_chorus2, {|bus, chorus2x = 0, chorus2rate = 0.5, chorus2depth = 1, chorus2mode = 1|
	var osc, dry, rate, depth, baseDelay, lfo1, lfo2, lfo3, wetL, wetR, wet;
	osc = In.ar(bus, 2);
	dry = osc;
	rate = LinExp.kr(chorus2rate, 0.0, 1.0, 0.2, 1.2);
	depth = LinLin.kr(chorus2depth, 0.0, 1.0, 0.001, 0.004);
	baseDelay = 0.003;
	lfo1 = SinOsc.kr(rate * 0.51, 0, depth, baseDelay);
	lfo2 = SinOsc.kr(rate * 0.73, 1.2, depth * 0.9, baseDelay);
	lfo3 = SinOsc.kr(rate * 1.19, 2.4, depth * 0.8, baseDelay);
	wetL = Select.ar(chorus2mode.clip(1, 3) - 1, [DelayC.ar(osc[0], 0.02, lfo1), DelayC.ar(osc[0], 0.02, lfo1) + DelayC.ar(osc[0], 0.02, lfo2), DelayC.ar(osc[0], 0.02, lfo1) + DelayC.ar(osc[0], 0.02, lfo2) + DelayC.ar(osc[0], 0.02, lfo3)]);
	wetR = Select.ar(chorus2mode.clip(1, 3) - 1, [DelayC.ar(osc[1], 0.02, lfo1), DelayC.ar(osc[1], 0.02, lfo2) + DelayC.ar(osc[1], 0.02, lfo3), DelayC.ar(osc[1], 0.02, lfo2) + DelayC.ar(osc[1], 0.02, lfo3) + DelayC.ar(osc[1], 0.02, lfo1)]);
	wet = HPF.ar([wetL, wetR], 30);
	osc = SelectX.ar(chorus2x, [dry, (dry * 0.7) + (wet * 0.6)]);
	ReplaceOut.ar(bus, osc)
}).add;
