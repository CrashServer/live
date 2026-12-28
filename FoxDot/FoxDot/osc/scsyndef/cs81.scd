SynthDef.new(\cs81,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, cutoff=900, res=0.3, hcut=120, bloom=1.5, brass=0.4, ribbon=0, rtime=0.3, wob=5.5, wobd=0.12, wobdelay=0.6, detune=0.15, pw=0.35, layer=0.6, atk=0.05, rel=1.2, wide=0.7|
	var env, rb, vb, f, fe, cut, l1, l2, sig;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	rb = EnvGen.kr(Env([ribbon, 0], [rtime.max(0.001)], -3));
	vb = SinOsc.kr(wob) * wobd * EnvGen.kr(Env([0, 0, 1], [wobdelay.max(0.001), 0.8], [0, 2]));
	f = freq * (2 ** ((rb + vb) / 12));
	fe = EnvGen.kr(Env([0, 1, 0.15], [0.005, 0.15], -4)) * brass;
	cut = (cutoff * (1 + (fe * 3)) * (1 + (bloom * EnvGen.kr(Env([0, 1], [sus.max(0.05)], 2))))).clip(80, 16000);
	l1 = Saw.ar(f * [1 + (detune * 0.01), 1 - (detune * 0.01)]);
	l2 = Pulse.ar(f * [1 - (detune * 0.006), 1 + (detune * 0.006)], pw + (SinOsc.kr([0.4, 0.47]) * 0.15)) * layer;
	sig = HPF.ar(l1 + l2, hcut);
	sig = RLPF.ar(sig, cut, (1 - res).clip(0.08, 1));
	sig = LeakDC.ar((sig * 0.35).tanh);
	env = EnvGen.ar(Env([0, 1, 0.9, 0], [atk.max(0.001), sus, rel], [2, 0, -4]), doneAction: 0);
	sig = sig * env * amp * 0.6;
	sig = Balance2.ar(sig[0] + (sig[1] * (1 - wide)), sig[1] + (sig[0] * (1 - wide)), pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Yamaha CS-80 style (Blade Runner): saw + PWM pulse, HPF + resonant LPF, bloom, ribbon slide, delayed vibrato, brass spit",
	category: \iconic,
	tags: [\synthwave, \cs80, \brass, \bladerunner]
	)
).add;
// cs80: the Yamaha CS-80 (Blade Runner, Vangelis): two layers per side, I a saw, II a pulse with slow PWM, through a
// high-pass then a resonant low-pass. The CS-80's playing tricks: bloom, the brightness keeps opening while the key is
// held (its aftertouch swell); ribbon, the note slides in from ribbon semitones away (the ribbon controller) over
// rtime s; a vibrato that arrives late (wob Hz, wobd semitones, after wobdelay s); brass 0..1, a filter spit at the
// attack. Params: cutoff, res 0..1, hcut (high-pass Hz), bloom, brass, ribbon, rtime, wob, wobd, wobdelay, detune (%),
// pw, layer 0..1 (the pulse layer), atk, rel, wide 0..1.
