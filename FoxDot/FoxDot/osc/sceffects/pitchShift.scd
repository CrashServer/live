SynthDef.new(\pitchShift,
{|bus, pshift, sus|
var osc;
osc = In.kr(bus, 1);

osc = osc * (1.059463**pshift);
ReplaceOut.kr(bus, osc)}).add;

SynthDef.new(\pitchShift_m,
{|bus, pshift, pshift_, pshift_d, pshiftlfo, pshiftlfomul, pshiftlfoadd, pshiftlfophase, sus|
var osc;
osc = In.kr(bus, 1);
pshift = if(pshift_<=0, pshift, Line.kr(pshift, pshift_, sus*pshift_d));
pshift = if(pshiftlfo<=0, pshift, pshift * SinOsc.kr(pshiftlfo, pshiftlfophase, pshiftlfomul, pshiftlfoadd));
osc = osc * (1.059463**pshift);
ReplaceOut.kr(bus, osc)}).add;