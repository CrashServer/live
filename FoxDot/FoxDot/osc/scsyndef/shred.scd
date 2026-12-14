// shred: a screaming noise synth for breakcore / noise. Feedback FM (SinOscFB: a sine at fb 0, a saw near 1, noise past
// 2) wave-folded, a pitch that glitches (random jumps of up to `jump` semitones, `jumps` times a second, held between
// jumps), a stutter gate, a sample-rate crusher, a low-pass. The note is its pitch (a noise bass at oct 3, a lead at 5).
// (Names chosen not to clash with FoxDot's effect keys: fold, glitch, stut and crush would switch effects on.)
// Params: fb 0..3, wfold 0..1, jumps (pitch jumps per second, 0: none), jump (semitones), gaterate (stutter Hz, 0:
// none), dirt 0..1 (sample-rate reduction), noise 0..1, cutoff (Hz), atk, rel, wide 0..1.
SynthDef.new(\shred,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, fb=1.2, wfold=0.4, jumps=0, jump=12, gaterate=0, dirt=0, noise=0.1, cutoff=6000, atk=0.005, rel=0.05, wide=0.5|
	var j, f, sig, gate, env, sr;
	freq = In.kr(bus, 1);
	j = TRand.kr(jump.neg, jump, Impulse.kr(jumps.max(0.001))).round(1) * (jumps > 0);
	f = freq * (2 ** (j / 12));
	sig = SinOscFB.ar(f * [1, 1.006], fb.clip(0, 3));
	sig = sig + (WhiteNoise.ar(noise.clip(0, 1)) ! 2);
	sig = (sig * (1 + (wfold.clip(0, 1) * 6))).fold2(1);
	sr = (SampleRate.ir * (1 - dirt.clip(0, 0.99))).max(500);
	sig = Latch.ar(sig, Impulse.ar(sr));
	sig = LPF.ar(sig, cutoff.clip(100, 18000));
	gate = ((gaterate <= 0) + ((gaterate > 0) * LFPulse.kr(gaterate.max(0.1), 0, 0.5).lag(0.002)));
	env = EnvGen.ar(Env([0, 1, 1, 0], [atk.max(0.001), (sus - atk - rel).max(0.001), rel.max(0.001)]));
	sig = sig * env * gate * amp * 0.25;
	sig = Balance2.ar(sig[0] + (sig[1] * (1 - wide)), sig[1] + (sig[0] * (1 - wide)), pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Screaming noise synth: feedback FM, wavefold, glitching pitch jumps, stutter gate, sample-rate crush",
	category: \lead,
	tags: [\noise, \breakcore, \glitch, \lead, \bass]
	)
).add;
