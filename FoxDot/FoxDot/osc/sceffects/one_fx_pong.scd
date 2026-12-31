// One's fixed ping-pong, a FoxDot player effect (In / ReplaceOut on the player's bus), for live2026_riga's `pong`
// (crashFX.py: pingpong). The original runs each comb over both sides and adds the nested pair to the sound: SC
// expands it into two ReplaceOuts, and what is heard is L + echo(R), R + echo(R) at ((pong·bd + pong)·bd)·0.5 (SC
// reads left to right), its `* 2.distort.tanh` a constant gain. Here: the left echo on the left, the right one on the
// right at 1.5 × the time, saturated as (· 2).distort.tanh. As One's cx-pong with fix=1. To use it in FoxDot:
//   fx = FxList.new('pongx', 'one_fx_pong', {'pongx': 0, 'pongtime': 1}, order=2)
SynthDef.new(\one_fx_pong, {|bus, pongx = 0, pongtime = 1, beat_dur = 1|
	var osc, left, right;
	osc = In.ar(bus, 2);
	left = CombN.ar(osc[0], 2 * beat_dur, (pongx * beat_dur).clip(0, 2 * beat_dur), pongtime * beat_dur);
	right = CombN.ar(osc[1], 2 * beat_dur, (pongx * beat_dur * 1.5).clip(0, 2 * beat_dur), pongtime * beat_dur);
	left = HPF.ar(LPF.ar((left * 2).distort.tanh, 12000), 300);
	right = HPF.ar(LPF.ar((right * 2).distort.tanh, 12000), 300);
	ReplaceOut.ar(bus, osc + [left, right])
}).add;
