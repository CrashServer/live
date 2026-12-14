// scrap: struck, scraped and rattled scrap metal (industrial percussion played on junk: sheets, pipes, springs, anvils).
// Eight inharmonic modes (DynKlank), the mode ratios chosen by kind: 0 a metal sheet, 1 a pipe / bar (free-free beam),
// 2 a spring (pairs of close modes, beating), 3 an anvil / plate. The note sets the size (freq scales every mode; modes
// past 18 kHz are dropped).
//  - hard 0..1: the strike, from a soft mallet to a hammer (exciter brightness and click)
//  - scrape 0..1: friction noise through the metal for the whole note (an angle grinder, a bowed sheet)
//  - rattle 0..1: the loose parts: the ring chopped by fast random gating
//  - boom 0..1: an oil-drum body thump below the metal
//  - grime 0..1: drive; dec: ring time scale (s); rel: release after sus
SynthDef.new(\scrap,
{|amp=1, sus=1, pan=0, freq=0, bus=0, blur=1, beat_dur=1, kind=0, hard=0.6, scrape=0, rattle=0, boom=0, grime=0.2, dec=1.5, rel=0.3|
	var tables, ratios, amps, decs, ex, sig, env, th, rt;
	sus = sus * blur;
	freq = In.kr(bus, 1);
	tables = [
		[1, 1.47, 2.09, 2.56, 3.39, 4.17, 5.43, 6.8],
		[1, 2.76, 5.40, 8.93, 13.34, 18.64, 24.8, 31.9],
		[1, 1.019, 2.03, 2.071, 3.1, 3.18, 4.2, 4.33],
		[1, 1.59, 2.14, 2.30, 2.65, 2.92, 3.16, 3.5]];
	ratios = 8.collect { |i| Select.kr(kind.round.clip(0, 3), tables.collect { |t| t[i] }) };
	amps = [1, 0.7, 0.6, 0.5, 0.4, 0.3, 0.25, 0.2].collect { |a, i| a * ((ratios[i] * freq) < 18000) };
	decs = [1, 0.8, 0.6, 0.5, 0.4, 0.3, 0.2, 0.15];
	ex = LPF.ar(WhiteNoise.ar, 1500 + (12000 * hard)) * EnvGen.ar(Env.perc(0.0003, 0.002 + (0.01 * (1 - hard))));
	ex = ex + (Impulse.ar(0) * hard);
	ex = ex + (BPF.ar(WhiteNoise.ar, freq * LFNoise1.kr(7).range(1.5, 4), 0.3) * scrape * 0.15 * EnvGen.ar(Env([0, 1, 1, 0], [0.05, sus, 0.1])));
	sig = DynKlank.ar(`[ratios, amps, decs], ex, freq, 0, dec) * 0.08;
	rt = LFNoise0.kr(LFNoise1.kr(3).range(12, 40)).range(0, 1) > 0.45;
	sig = sig * (1 - (rattle * (1 - rt.lag(0.003))));
	th = SinOsc.ar(EnvGen.ar(Env([freq * 0.5, (freq * 0.25).max(35)], [0.08], -4)).clip(30, 200)) * EnvGen.ar(Env.perc(0.002, 0.4)) * boom;
	sig = LeakDC.ar(((sig + th) * (1 + (8 * grime))).tanh / (1 + (2 * grime)).sqrt);
	env = EnvGen.ar(Env([0, 1, 1, 0], [0.0005, sus, rel], [0, 0, -4]), doneAction: 0);
	sig = Pan2.ar(sig * env * amp * 0.7, pan);
	ReplaceOut.ar(bus, sig)},
	metadata: (
	credit: "CrashServer",
	description: "Scrap metal percussion: 8 inharmonic modes (sheet, pipe, spring, anvil), strike hardness, scrape, rattle, oil-drum boom",
	category: \percussion,
	tags: [\metal, \industrial, \percussion, \junk]
	)
).add;
