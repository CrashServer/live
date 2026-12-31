SynthDef.new(\tek,
{|bus, tek, tekr, tekd, sus|
var osc,osc_low,osc_med,osc_high,osc_base,lfo;
osc = In.ar(bus, 2);

lfo = SinOsc.ar(0.5, phase: 0, mul: 50, add: 800);
osc = In.ar(bus, 2);
osc_base = osc;
osc_low = LPF.ar(osc, lfo) * 1;
osc_med = BPF.ar(osc, lfo * 2);
osc_med = osc_med + Ringz.ar(CrossoverDistortion.ar(osc_med, 1, 0.1, 0.4),100, decaytime: 0.15, mul:0.1);
osc_med = LeakDC.ar(osc_med);
osc_high = HPF.ar(osc, 4000 + SinOsc.ar(4, mul: 24));
osc = osc_low + osc_med + osc_high;
osc = DFM1.ar(osc, [400, 600], 0.99, tekd, 0) + osc;
osc = RHPF.ar(Gammatone.ar(osc, tekr), tekr, mul:2) + osc;
osc = SelectX.ar(tek, [osc_base, osc]);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\tek_m,
{|bus, tek, tekr, tekd, tek_, tek_d, teklfo, teklfomul, teklfoadd, teklfophase, tekr_, tekr_d, tekrlfo, tekrlfomul, tekrlfoadd, tekrlfophase, tekd_, tekd_d, tekdlfo, tekdlfomul, tekdlfoadd, tekdlfophase, sus|
var osc,osc_low,osc_med,osc_high,osc_base,lfo;
osc = In.ar(bus, 2);
tek = if(tek_<=0, tek, Line.kr(tek, tek_, sus*tek_d));
tek = if(teklfo<=0, tek, tek * SinOsc.kr(teklfo, teklfophase, teklfomul, teklfoadd));
tekr = if(tekr_<=0, tekr, Line.kr(tekr, tekr_, sus*tekr_d));
tekr = if(tekrlfo<=0, tekr, tekr * SinOsc.kr(tekrlfo, tekrlfophase, tekrlfomul, tekrlfoadd));
tekd = if(tekd_<=0, tekd, Line.kr(tekd, tekd_, sus*tekd_d));
tekd = if(tekdlfo<=0, tekd, tekd * SinOsc.kr(tekdlfo, tekdlfophase, tekdlfomul, tekdlfoadd));
lfo = SinOsc.ar(0.5, phase: 0, mul: 50, add: 800);
osc = In.ar(bus, 2);
osc_base = osc;
osc_low = LPF.ar(osc, lfo) * 1;
osc_med = BPF.ar(osc, lfo * 2);
osc_med = osc_med + Ringz.ar(CrossoverDistortion.ar(osc_med, 1, 0.1, 0.4),100, decaytime: 0.15, mul:0.1);
osc_med = LeakDC.ar(osc_med);
osc_high = HPF.ar(osc, 4000 + SinOsc.ar(4, mul: 24));
osc = osc_low + osc_med + osc_high;
osc = DFM1.ar(osc, [400, 600], 0.99, tekd, 0) + osc;
osc = RHPF.ar(Gammatone.ar(osc, tekr), tekr, mul:2) + osc;
osc = SelectX.ar(tek, [osc_base, osc]);
ReplaceOut.ar(bus, osc)}).add;