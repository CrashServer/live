// gabkick: a Rotterdam gabber kick. A sine falling from punch x its pitch, driven into a hard clipper until it rings
// as a distorted tone (the gabber kick's "hoover"), a noise click, a tail. The note sets the pitch two octaves down
// (oct 5: about 65 Hz; detune the kick by its degree). Params: punch (start ratio), ptime (s, the fall), heat 1..50 (not drive: FoxDot's overdrive effect key),
// tone (Hz, low-pass after the distortion), tail (s), click 0..1.
SynthDef.new(\gabkick,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, punch=6, ptime=0.04, heat=18, tone=3500, tail=0.35, click=0.5|
	var f, sig, env;
	freq = In.kr(bus, 1) / 4;
	f = freq * EnvGen.ar(Env([punch.max(1), 1.6, 1], [ptime.max(0.002), tail.max(0.02) * 0.5], [-6, -2]));
	sig = SinOsc.ar(f, 0.5pi);
	env = EnvGen.ar(Env([0, 1, 0.7, 0], [0.001, tail.max(0.02) * 0.6, tail.max(0.02) * 0.4], [0, -2, -4]));
	sig = (sig * env * heat.clip(1, 50)).tanh;
	sig = (sig * 2).clip2(0.9);
	sig = LPF.ar(sig, tone.clip(200, 16000)) + (HPF.ar(WhiteNoise.ar, 2000) * EnvGen.ar(Env.perc(0.0005, 0.006)) * click);
	sig = sig * amp * 0.5;
	ReplaceOut.ar(bus, Pan2.ar(sig, pan))},
	metadata: (
	credit: "CrashServer",
	description: "Rotterdam gabber kick: falling sine driven into a hard clipper (the distorted kick tone), click, tail",
	category: \drums,
	tags: [\gabber, \hardcore, \kick, \breakcore]
	)
).add;
