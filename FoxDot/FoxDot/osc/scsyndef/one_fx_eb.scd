// One's fixed Echo Boy, a FoxDot player effect (In / ReplaceOut on the player's bus), for live2026_riga's `eb`
// (crashFX.py: echoBoy). The original reads LocalIn.ar(1) twice against a two-channel LocalOut: the loop never
// closes, so ebfeed does nothing (one echo, measured in NRT). Here each side has its own loop, as One's cx-eb with
// fix=1. Same args, same defaults. To use it in FoxDot, next to crashFX.py's eb:
//   fx = FxList.new('ebx', 'one_fx_eb', {'ebx': 0, 'ebfeed': 0.5, 'ebmix': 0.3, 'ebmode': 0, 'ebwow': 0.1, 'ebflutter': 0.15, 'ebsat': 0.3}, order=2)
//   (ebx: the delay in sus, as eb's)
SynthDef.new(\one_fx_eb, {|bus, ebx = 0.5, ebfeed = 0.5, ebmix = 0.3, ebmode = 0, ebwow = 0.1, ebflutter = 0.15, ebsat = 0.3, sus = 1|
	var osc, delaytime, wowSig, flutterSig, modulation, fb, delayed, filtered, saturated, feedback;
	osc = In.ar(bus, 2);
	delaytime = ebx * sus;
	wowSig = SinOsc.kr(0.5 + (0.3 * LFNoise1.kr(0.2)), 0, ebwow * 0.003);
	flutterSig = LFNoise1.kr(10 + (20 * LFNoise1.kr(0.5)), ebflutter * 0.002);
	modulation = 1 + wowSig + flutterSig;
	fb = LocalIn.ar(2);
	delayed = [
		DelayL.ar(fb[0] + osc[0], 2 * sus, (delaytime * modulation).clip(0, 2 * sus)),
		DelayL.ar(fb[1] + osc[1], 2 * sus, (delaytime * modulation * 1.05).clip(0, 2 * sus))
	];
	filtered = LPF.ar(HPF.ar(delayed, 100), 8000);
	saturated = Select.ar(ebmode.clip(0, 2), [filtered, (filtered * (1 + (ebsat * 2))).tanh * 0.7, (filtered * (1 + (ebsat * 4))).distort * 0.5]);
	feedback = LeakDC.ar(saturated * ebfeed.clip(0, 0.95));
	LocalOut.ar(feedback);
	osc = HPF.ar((osc * (1 - ebmix)) + (saturated * ebmix), 40);
	ReplaceOut.ar(bus, osc)
}).add;
