SynthDef.new(\trimPos,
{|bus, position, sus|
var osc;
osc = In.ar(bus, 2);

osc = osc * EnvGen.ar(Env(levels: [0,0,1], curve: 'step', times: [sus * position, 0]));
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\trimPos_m,
{|bus, position, sus, position_, position_d, positionlfo, positionlfomul, positionlfoadd, positionlfophase|
var osc;
osc = In.ar(bus, 2);
position = if(position_<=0, position, Line.kr(position, position_, sus*position_d));
position = if(positionlfo<=0, position, position * SinOsc.kr(positionlfo, positionlfophase, positionlfomul, positionlfoadd));
osc = osc * EnvGen.ar(Env(levels: [0,0,1], curve: 'step', times: [sus * position, 0]));
ReplaceOut.ar(bus, osc)}).add;