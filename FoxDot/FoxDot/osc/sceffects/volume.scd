SynthDef.new(\volume,
{|bus, vol, sus|
var osc;
osc = In.ar(bus, 2);

osc = osc*vol;
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\volume_m,
{|bus, vol, vol_, vol_d, vollfo, vollfomul, vollfoadd, vollfophase, sus|
var osc;
osc = In.ar(bus, 2);
vol = if(vol_<=0, vol, Line.kr(vol, vol_, sus*vol_d));
vol = if(vollfo<=0, vol, vol * SinOsc.kr(vollfo, vollfophase, vollfomul, vollfoadd));
osc = osc*vol;
ReplaceOut.ar(bus, osc)}).add;