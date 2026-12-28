SynthDef.new(\hbass,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, cutoff=1500, fenv=0.6, sub=0.5, grit=0.6, pick=0.5, mute=0, rel=0.06, dec=3|
	var str, saw, body, low, hi, pk, fe, env, osc, f, md;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	f = freq * (2 ** ((EnvGen.kr(Env.perc(0, 0.05)) * 0.1 * (1 - mute)) / 12));
	md = dec * (1 - (0.8 * mute));
	fe = EnvGen.ar(Env.perc(0.002, 0.2 + (0.5 * (1 - mute)), 1, -4));
	str = Pluck.ar(LPF.ar(WhiteNoise.ar, 3000 + (5000 * pick)) * EnvGen.ar(Env.perc(0.0005, 0.004)), Impulse.ar(0), 0.05, (1 / f).clip(0.0002, 0.05), md, 0.25 + (0.4 * mute));
	saw = Saw.ar(f * [1, 1.003]).sum * 0.25 * EnvGen.ar(Env.perc(0.005, md));
	body = RLPF.ar((str * 2) + saw, (cutoff * (1 + (3 * fenv * fe)) * (1 - (0.55 * mute))).clip(80, 12000), 0.8);
	low = LPF.ar(LPF.ar(body + (SinOsc.ar(f) * sub * 0.6 * EnvGen.ar(Env.perc(0.003, md))), 220), 220);
	hi = BHiPass.ar(body, 220, 0.8);
	hi = BPeakEQ.ar(hi, 1000, 0.8, 8);
	hi = (hi * (3 + (40 * grit))).tanh;
	hi = BLowPass.ar(hi, 5000, 0.8);
	hi = (hi * (1.5 + (3 * grit))).tanh;
	hi = BPeakEQ.ar(BPeakEQ.ar(hi, 500, 1, -3), 2800, 1.2, 4);
	hi = LPF.ar(LPF.ar(LPF.ar(hi, 4500), 4800), 5200);
	pk = HPF.ar(WhiteNoise.ar, 3000) * EnvGen.ar(Env.perc(0.0005, 0.01)) * pick * 0.3;
	osc = (low * 1.4) + (hi * grit * 0.5) + pk;
	osc = BHiPass.ar(osc, 35, 1);
	osc = (osc * 1.2).softclip;
	env = EnvGen.ar(Env([0, 1, 1, 0], [0.002, sus, rel], [0, 0, -6]), doneAction: 0);
	osc = Pan2.ar(osc * env * amp * 0.4, pan);
	ReplaceOut.ar(bus, osc)},
	metadata: (
	credit: "CrashServer",
	description: "Mean rock / metal bass: Karplus-Strong string, clean split low, hard-driven growl and clank through a bass cab",
	category: \bass,
	tags: [\bass, \rock, \metal]
	)
).add;
// hbass: a mean rock / metal bass guitar, recorded the modern way: the low split off clean, the rest driven hard.
//  - the string: Karplus-Strong (pick or finger), plus a saw for the sustain, the pitch a few cents sharp on the attack
//  - low: below ~220 Hz, clean and round (sub sets how much), so the bottom stays solid under the guitars
//  - grit: above ~220 Hz, a push at 1 kHz, two hard gain stages, then a bass cab (a steep wall near 4.5 kHz), the growl
//    and the string clank (2.8 kHz) that cut through a wall of guitars
//  - pick: a short high-passed click
// Params: cutoff (Hz, the string's tone), fenv 0..1 (how much the pick opens it), sub 0..1, grit 0..1 (drive and its
// level), pick 0..1, mute 0..1 (palm-muted, shorter, darker).
