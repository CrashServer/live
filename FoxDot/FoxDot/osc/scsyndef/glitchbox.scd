SynthDef.new(\glitchbox,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, kind=0, speed=40, fall=36, sweep=0, dirt=0.5, dec=0.15, wide=0.6|
	var k, a, b, c, d, sig, sr, env;
	freq = In.kr(bus, 1);
	k = kind.round.clip(0, 3);
	a = Latch.ar(WhiteNoise.ar, Impulse.ar(freq * 4)) * LFPulse.ar(speed.max(0.1), 0, 0.5);
	b = SinOsc.ar(freq * 4 * (2 ** (EnvGen.ar(Env([fall, 0], [dec.max(0.005)], -8)) / 12)));
	c = Decay2.ar(Impulse.ar(speed.max(0.1) * (2 ** (sweep.clip(-1, 1) * 3 * Line.kr(0, 1, dec.max(0.01))))), 0.0005, 0.004) * SinOsc.ar(freq * 8) * 3;
	d = Ringz.ar(Dust.ar(speed.max(0.1)) * 0.3, freq * [2, 3.17, 5.43], 0.03).sum;
	sig = (a * (k < 0.5)) + (b * (k > 0.5) * (k < 1.5)) + (c * (k > 1.5) * (k < 2.5)) + (d * (k > 2.5));
	sr = (SampleRate.ir * (1 - dirt.clip(0, 0.98))).max(800);
	sig = Latch.ar(sig, Impulse.ar(sr)).round(2 ** ((dirt.clip(0, 1) * 12) - 15));
	env = EnvGen.ar(Env.perc(0.0005, dec.max(0.005), 1, -4));
	sig = (sig * env * amp * 0.4).clip2(1);
	sig = [sig, DelayN.ar(sig, 0.02, 0.012 * wide.clip(0, 1))];
	sig = Balance2.ar(sig[0], sig[1], pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Digital debris: data burst, laser zap, ratchet, error pings, through a sample-rate and bit crusher",
	category: \perc,
	tags: [\glitch, \breakcore, \noise, \perc, \idm]
	)
).add;
// glitchbox: digital debris for breakcore, one hit of a broken machine. kind 0: a data burst (noise sampled-and-held
// at 4x the note, gated at speed Hz); 1: a laser zap (a sine falling `fall` semitones over dec); 2: a ratchet (a click
// train at speed Hz that speeds up (sweep > 0) or slows down (sweep < 0) through the hit); 3: an error (resonant pings
// struck at random, speed a second). Then a crusher (sample rate and bits). The note tunes every kind.
// Params: kind 0..3, speed (Hz), fall (semitones), sweep -1..1, dirt 0..1, dec (s, the hit's length), wide 0..1.
// (Not rate / bend / crush: FoxDot's own keys, which would change the playback rate or switch effects on.)
