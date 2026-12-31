SynthDef.new(\leg,
{|bus, leg, sus|
var osc;
osc = In.kr(bus, 1);

osc = osc * XLine.ar(Rand(0.5,1.5)*abs(leg),1,0.05*sus);
ReplaceOut.kr(bus, osc)}).add;

SynthDef.new(\leg_m,
{|bus, leg, sus, leg_, leg_d, leglfo, leglfomul, leglfoadd, leglfophase|
var osc;
osc = In.kr(bus, 1);
leg = if(leg_<=0, leg, Line.kr(leg, leg_, sus*leg_d));
leg = if(leglfo<=0, leg, leg * SinOsc.kr(leglfo, leglfophase, leglfomul, leglfoadd));
osc = osc * XLine.ar(Rand(0.5,1.5)*abs(leg),1,0.05*sus);
ReplaceOut.kr(bus, osc)}).add;