// robovox: a robot / talkbox voice (French-touch vocoder lead, robot choirs). A buzzing carrier (two saws and a pulse an
// octave down, some noise) through three vowel formants, a little air on top, and a sample-rate crusher for the robot.
// Params: vox 0..4 (a e i o u, in between morphs), talk (vowels the mouth travels during the note, + or -, with a sine
// shape), buzz 0..1 (noise in the carrier: breath, whisper), robot 0..1 (sample-rate reduction), air 0..1 (sibilance),
// atk, rel, wide 0..1 (a short Haas spread).
SynthDef.new(\robovox,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, vox=0, talk=0, buzz=0.1, robot=0, air=0.4, atk=0.01, rel=0.1, wide=0.3|
	var car, v, f1, f2, f3, sig, env, cr;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	v = (vox + (talk * EnvGen.kr(Env([0, 1], [sus.max(0.01)], \sin)))).fold(0, 4);
	f1 = LinSelectX.kr(v, [800, 400, 250, 450, 325]);
	f2 = LinSelectX.kr(v, [1150, 1600, 1750, 800, 700]);
	f3 = LinSelectX.kr(v, [2900, 2700, 2600, 2830, 2530]);
	car = (Saw.ar(freq * [1, 1.004]).sum * 0.5) + (Pulse.ar(freq * 0.5, 0.3) * 0.4) + (PinkNoise.ar * buzz);
	sig = (BPF.ar(car, f1, 0.09) * 3.2) + (BPF.ar(car, f2, 0.07) * 2.4) + (BPF.ar(car, f3, 0.06) * 1.8);
	sig = sig + (HPF.ar(car, 5000) * 0.12 * air);
	cr = Latch.ar(sig, Impulse.ar((14000 - (11000 * robot)).max(1500)));
	sig = XFade2.ar(sig, cr, (robot * 2) - 1);
	sig = LeakDC.ar((sig * 1.4).tanh);
	env = EnvGen.ar(Env([0, 1, 1, 0], [atk, sus, rel], [0, 0, -4]), doneAction: 0);
	sig = sig * env * amp * 0.4;
	sig = Balance2.ar(sig, DelayN.ar(sig, 0.03, 0.015 * wide), pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Robot / talkbox voice: buzzing carrier through three moving vowel formants, sample-rate robot crusher",
	category: \lead,
	tags: [\vocoder, \robot, \voice, \talkbox]
	)
).add;
