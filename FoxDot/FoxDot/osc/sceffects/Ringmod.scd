SynthDef.new(\Ringmod,
{|bus, ringzfreq, ringz, sus|
var osc;
osc = In.ar(bus, 2);

osc = Ringz.ar(osc, freq: ringzfreq, decaytime: ringz, mul: 0.05);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\Ringmod_m,
{|bus, ringzfreq, ringz, ringzfreq_, ringzfreq_d, ringzfreqlfo, ringzfreqlfomul, ringzfreqlfoadd, ringzfreqlfophase, ringz_, ringz_d, ringzlfo, ringzlfomul, ringzlfoadd, ringzlfophase, sus|
var osc;
osc = In.ar(bus, 2);
ringzfreq = if(ringzfreq_<=0, ringzfreq, Line.kr(ringzfreq, ringzfreq_, sus*ringzfreq_d));
ringzfreq = if(ringzfreqlfo<=0, ringzfreq, ringzfreq * SinOsc.kr(ringzfreqlfo, ringzfreqlfophase, ringzfreqlfomul, ringzfreqlfoadd));
ringz = if(ringz_<=0, ringz, Line.kr(ringz, ringz_, sus*ringz_d));
ringz = if(ringzlfo<=0, ringz, ringz * SinOsc.kr(ringzlfo, ringzlfophase, ringzlfomul, ringzlfoadd));
osc = Ringz.ar(osc, freq: ringzfreq, decaytime: ringz, mul: 0.05);
ReplaceOut.ar(bus, osc)}).add;