SynthDef.new(\filterSwell,
{|bus, swell, sus, hpr|
var osc,env;
osc = In.ar(bus, 2);

env = EnvGen.kr(Env([0,1,0], times:[(sus*0.25), (sus*0.25)], curve:\sin));
osc = RHPF.ar(osc, env * swell * 2000, hpr);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\filterSwell_m,
{|bus, swell, sus, hpr, swell_, swell_d, swelllfo, swelllfomul, swelllfoadd, swelllfophase, hpr_, hpr_d, hprlfo, hprlfomul, hprlfoadd, hprlfophase|
var osc,env;
osc = In.ar(bus, 2);
swell = if(swell_<=0, swell, Line.kr(swell, swell_, sus*swell_d));
swell = if(swelllfo<=0, swell, swell * SinOsc.kr(swelllfo, swelllfophase, swelllfomul, swelllfoadd));
hpr = if(hpr_<=0, hpr, Line.kr(hpr, hpr_, sus*hpr_d));
hpr = if(hprlfo<=0, hpr, hpr * SinOsc.kr(hprlfo, hprlfophase, hprlfomul, hprlfoadd));
env = EnvGen.kr(Env([0,1,0], times:[(sus*0.25), (sus*0.25)], curve:\sin));
osc = RHPF.ar(osc, env * swell * 2000, hpr);
ReplaceOut.ar(bus, osc)}).add;