SynthDef.new(\oneSend_toduck,
{|bus, toduck, sus|
var osc;
osc = In.ar(bus, 2);

Out.ar(6, osc * toduck);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\oneSend_toduck_m,
{|bus, toduck, toduck_, toduck_d, toducklfo, toducklfomul, toducklfoadd, toducklfophase, sus|
var osc;
osc = In.ar(bus, 2);
toduck = if(toduck_<=0, toduck, Line.kr(toduck, toduck_, sus*toduck_d));
toduck = if(toducklfo<=0, toduck, toduck * SinOsc.kr(toducklfo, toducklfophase, toducklfomul, toducklfoadd));
Out.ar(6, osc * toduck);
ReplaceOut.ar(bus, osc)}).add;