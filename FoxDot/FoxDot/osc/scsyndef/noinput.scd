SynthDef.new(\noinput,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, loopg=1.2, tone=0.5, q=0.3, wob=0.2, squeal=0.5, atk=0.01, rel=0.1, wide=0.7|
	var fb, sig, env, f;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	fb = LocalIn.ar(2) + (Impulse.ar(0) * 0.2) + PinkNoise.ar(0.001);
	f = (freq * (1 + (LFNoise2.kr([0.2, 0.23]) * wob))).clip(30, 15000);
	sig = (BPF.ar(fb, f, q.clip(0.01, 2)) * loopg * 4) + (HPF.ar(fb, f * 2) * squeal);
	sig = (sig * (1 + loopg)).tanh;
	sig = LPF.ar(sig, 800 + (tone * 12000));
	sig = sig + (sig.reverse * 0.3);
	LocalOut.ar(DelayC.ar(sig, 0.02, LFNoise1.kr([0.1, 0.13]).range(0.0005, 0.008)));
	env = EnvGen.ar(Env([0, 1, 1, 0], [atk.max(0.001), sus.max(0.01), rel]), doneAction: 0);
	sig = (LeakDC.ar(sig) * env * amp * 0.3).tanh;
	sig = Balance2.ar(sig[0] + (sig[1] * (1 - wide)), sig[1] + (sig[0] * (1 - wide)), pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "No-input mixer feedback: resonant EQ loop at the note pitch, saturation, crosstalk; squeals and drifts",
	category: \noise,
	tags: [\noise, \feedback, \experimental]
	)
).add;
// noinput: no-input mixer (Toshimaru Nakamura). A feedback loop through a resonant channel EQ at the note's pitch,
// saturating channel strips and stereo crosstalk: it squeals, whistles and drifts. loopg = loop gain (above ~1 it
// sings on its own), q = EQ width, squeal = high path, tone = brightness, wob = pitch drift.
