SynthDef.new(\tanhDisto,
{|bus, tanh, tanhmix, sus|
var osc;
osc = In.ar(bus, 2);

osc = SelectX.ar(tanhmix, [osc, osc + (osc*tanh).tanh.sqrt()]);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\tanhDisto_m,
{|bus, tanh, tanhmix, tanh_, tanh_d, tanhlfo, tanhlfomul, tanhlfoadd, tanhlfophase, tanhmix_, tanhmix_d, tanhmixlfo, tanhmixlfomul, tanhmixlfoadd, tanhmixlfophase, sus|
var osc;
osc = In.ar(bus, 2);
tanh = if(tanh_<=0, tanh, Line.kr(tanh, tanh_, sus*tanh_d));
tanh = if(tanhlfo<=0, tanh, tanh * SinOsc.kr(tanhlfo, tanhlfophase, tanhlfomul, tanhlfoadd));
tanhmix = if(tanhmix_<=0, tanhmix, Line.kr(tanhmix, tanhmix_, sus*tanhmix_d));
tanhmix = if(tanhmixlfo<=0, tanhmix, tanhmix * SinOsc.kr(tanhmixlfo, tanhmixlfophase, tanhmixlfomul, tanhmixlfoadd));
osc = SelectX.ar(tanhmix, [osc, osc + (osc*tanh).tanh.sqrt()]);
ReplaceOut.ar(bus, osc)}).add;