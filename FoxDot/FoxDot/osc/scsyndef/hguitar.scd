SynthDef.new(\hguitar,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, gain=0.8, muff=0, hold=0.5, mute=0, chord=1, tight=0.3, glow=3, gmid= -3, pres=1, bright=0.5, wide=1, detune=6, dec=6, rel=0.06, whammy=0, btime=0.15, bdelay=0, kill=0|
	var take, l, r, h, strings, chain, wall, bnd, ks, gate, pk;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	chord = chord.round;
	bnd = EnvGen.kr(Env([0, 0, 1], [bdelay.max(0.0001), btime.max(0.001)], [0, 2])) * whammy;
	pk = EnvGen.kr(Env.perc(0, 0.04)) * (0.1 * (1 - (0.6 * mute)));
	strings = { |f, d, pp|
		var ex, s, md;
		md = dec * (1 - (0.9 * mute));
		ex = LPF.ar(WhiteNoise.ar, (6000 - (4500 * mute)).max(900)) * EnvGen.ar(Env.perc(0.0004, 0.003 + (0.005 * mute)));
		s = Pluck.ar(ex, Impulse.ar(0), 0.05, (1 / f).clip(0.0002, 0.05), md, 0.15 + (0.45 * mute));
		s = s - (DelayC.ar(s, 0.05, ((1 / f) * pp).clip(0.0001, 0.05)) * 0.7);
		s = s + (LPF.ar(Saw.ar(f * [1, 1.003]).sum, 1800 - (1200 * mute)) * 0.12 * hold * EnvGen.ar(Env([0, 1, 0.7], [0.01, md], [0, -2])));
		DelayN.ar(s, 0.03, d)
	};
	take = { |cents, d, pp|
		var f = freq * (2 ** ((cents / 1200) + ((bnd + pk) / 12)));
		strings.(f, d, pp) + (strings.(f * 1.4983, d + 0.0007, pp * 1.1) * (chord > 0)) + (strings.(f * 2, d + 0.0012, pp * 0.9) * (chord > 1) * 0.6)
	};
	chain = { |x|
		var y, amp1, fz;
		y = BHiPass.ar(x, 80 + (400 * tight), 0.8);
		y = LPF.ar(y, 4200);
		// amp: tube-screamer push, asymmetric stage, filter, symmetric stage
		amp1 = BPeakEQ.ar(y, 720, 0.8, 6);
		amp1 = ((amp1 * (3 + (25 * gain))) + 0.2).tanh - 0.2.tanh;
		amp1 = LeakDC.ar(LPF.ar(amp1, 6000));
		amp1 = (amp1 * (1.5 + (4 * gain))).tanh;
		// fuzz: two cascaded fuzz stages, the scoop
		fz = BLowShelf.ar(y, 200, 0.8, 2);
		fz = (fz * (6 + (60 * gain))).tanh;
		fz = LPF.ar(BHiPass.ar(fz, 80, 0.8), 5000);
		fz = (fz * 3).tanh;
		fz = BPeakEQ.ar(BPeakEQ.ar(fz, 900, 0.7, -7), 2800, 1, 6);
		y = XFade2.ar(amp1, fz * 0.7, (muff.clip(0, 1) * 2) - 1);
		y = BPeakEQ.ar(BPeakEQ.ar(BLowShelf.ar(y, 120, 0.8, glow + (4 * mute)), 650, 0.7, gmid), 2200, 1, pres);
		y = BPeakEQ.ar(BPeakEQ.ar(BPeakEQ.ar(BHiPass.ar(y, 70, 0.8), 110, 1, 3), 400, 1.2, -3), 1700, 1.2, 2);
		wall = 5000 + (3000 * bright);
		LPF.ar(LPF.ar(y, wall), wall * 1.15)
	};
	l = chain.(take.(0, 0.0005, 0.14));
	r = chain.(take.(detune, 0.012, 0.17));
	gate = EnvGen.ar(Env([0, 1, 1, 0], [0.001, sus, rel], [0, 0, -6]), doneAction: 0);
	h = Balance2.ar(l + (r * (1 - wide)), r + (l * (1 - wide)), pan);
	ks = Select.kr(kill > 0, [1, LFPulse.kr(1 / (kill.max(0.001) * beat_dur), 0, 0.5).lag(0.002)]);
	h = h * gate * ks * amp * 0.3;
	ReplaceOut.ar(bus, h)},
	metadata: (
	credit: "CrashServer",
	description: "Heavy double-tracked guitar: KS strings + sustain, band-limited before clipping, amp (TS + 2 stages) or Big Muff fuzz (muff), tone stack, 4x12 cab",
	category: \guitar,
	tags: [\guitar, \metal, \distortion, \fuzz]
	)
).add;
// hguitar: a heavy, double-tracked distorted guitar, now with a real fuzz mode. v4: rebuilt for a thick, warm wall
// instead of a harsh honk (v3 had too much 1-4 kHz and aliasing fizz from one huge gain stage).
//  - strings: per string a Karplus-Strong pluck plus a band-limited sustaining saw (hold 0..1: the endless sustain a
//    cranked amp gives); the pick notches the spectrum (comb at 1/7 of the string) and pushes the pitch sharp for an
//    instant. chord 0: the note, 1: + fifth (power chord), 2: + fifth + octave
//  - two takes (left / right), a few cents and 12 ms apart, picked differently: the double-tracked wall
//  - mute (0..1): palm mute, darker, shorter, more thump
//  - the signal is band-limited (4.2 kHz) BEFORE any clipping, and gain is spread over stages with filters between
//    them: the high harmonics that fold back as digital fizz never get made
//  - muff 0..1 crossfades two pedals: 0 a high-gain amp (tube-screamer mid push, asymmetric then symmetric stages, the
//    metal rhythm tone), 1 a Big Muff style fuzz (two cascaded fuzz stages, the deep mid scoop at 900 Hz and fat lows:
//    the thick sustaining fuzz wall, Gesaffelstein / stoner / shoegaze)
//  - tone stack (glow 120 Hz, gmid 650 Hz, pres 2.2 kHz, dB) and a closed 4x12 cab: 110 Hz thump, 400 Hz dip, 1.7 kHz
//    bump and a steep wall (bright 0..1: 5 .. 8 kHz)
// Params: gain 0..1, muff 0..1, hold 0..1, mute 0..1, chord 0/1/2, tight 0..1 (low cut before the gain),
// glow/gmid/pres dB, bright 0..1, wide 0..1, detune (cents between takes), dec (string decay, s), rel.
// Tricks: whammy (semitones) reached btime s after bdelay s; kill (beats): the kill switch, the note chopped every
// kill beats while it rings.
