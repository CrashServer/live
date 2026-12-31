// one_clock: seconds since it started, on control bus 15390 (oneFX.py starts one when it loads). One's Shepard glides
// on the song's time, so a held chord carries on across notes; one_shepard reads this at its start and adds its own.
SynthDef.new(\one_clock, {
	ReplaceOut.kr(15390, Sweep.kr(0, 1) + 1e-3);
}).add;
