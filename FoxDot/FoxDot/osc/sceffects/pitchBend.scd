SynthDef.new(\pitchBend,
{|bus, bend, sus, benddelay|
var osc;
osc = In.kr(bus, 1);

osc = osc * EnvGen.ar(Env([1, 1, 1 + bend, 1], [sus * benddelay, (sus*(1-benddelay)/2), (sus*(1-benddelay)/2)]));
ReplaceOut.kr(bus, osc)}).add;

SynthDef.new(\pitchBend_m,
{|bus, bend, sus, benddelay, bend_, bend_d, bendlfo, bendlfomul, bendlfoadd, bendlfophase, benddelay_, benddelay_d, benddelaylfo, benddelaylfomul, benddelaylfoadd, benddelaylfophase|
var osc;
osc = In.kr(bus, 1);
bend = if(bend_<=0, bend, Line.kr(bend, bend_, sus*bend_d));
bend = if(bendlfo<=0, bend, bend * SinOsc.kr(bendlfo, bendlfophase, bendlfomul, bendlfoadd));
benddelay = if(benddelay_<=0, benddelay, Line.kr(benddelay, benddelay_, sus*benddelay_d));
benddelay = if(benddelaylfo<=0, benddelay, benddelay * SinOsc.kr(benddelaylfo, benddelaylfophase, benddelaylfomul, benddelaylfoadd));
osc = osc * EnvGen.ar(Env([1, 1, 1 + bend, 1], [sus * benddelay, (sus*(1-benddelay)/2), (sus*(1-benddelay)/2)]));
ReplaceOut.kr(bus, osc)}).add;