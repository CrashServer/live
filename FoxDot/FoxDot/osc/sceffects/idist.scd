SynthDef.new(\idist,
{|bus, idist, sus|
var osc;
osc = In.ar(bus, 2);

osc = LinXFade2.ar(InsideOut.ar(osc,0.4), osc, 1-idist);
osc = LeakDC.ar(osc);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\idist_m,
{|bus, idist, idist_, idist_d, idistlfo, idistlfomul, idistlfoadd, idistlfophase, sus|
var osc;
osc = In.ar(bus, 2);
idist = if(idist_<=0, idist, Line.kr(idist, idist_, sus*idist_d));
idist = if(idistlfo<=0, idist, idist * SinOsc.kr(idistlfo, idistlfophase, idistlfomul, idistlfoadd));
osc = LinXFade2.ar(InsideOut.ar(osc,0.4), osc, 1-idist);
osc = LeakDC.ar(osc);
ReplaceOut.ar(bus, osc)}).add;