SynthDef.new(\dubdelay,
{|bus, dubd, dublen, dubwidth, dubfeed, sus|
var osc,dry;
osc = In.ar(bus, 2);

dry = osc;
osc = osc + Fb({ |feedback| var left, right; var magic = LeakDC.ar(feedback*dubfeed + osc); magic = HPF.ar(magic, 400); magic = LPF.ar(magic, 5000); magic = magic.tanh; #left, right = magic; magic = [DelayC.ar(left, 1, LFNoise2.ar(12).range(0,dubwidth)), DelayC.ar(right, 1, LFNoise2.ar(12).range(dubwidth,0))].reverse;	},dublen);
osc = SelectX.ar(dubd, [dry, osc]);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\dubdelay_m,
{|bus, dubd, dublen, dubwidth, dubfeed, dubd_, dubd_d, dubdlfo, dubdlfomul, dubdlfoadd, dubdlfophase, dublen_, dublen_d, dublenlfo, dublenlfomul, dublenlfoadd, dublenlfophase, dubwidth_, dubwidth_d, dubwidthlfo, dubwidthlfomul, dubwidthlfoadd, dubwidthlfophase, dubfeed_, dubfeed_d, dubfeedlfo, dubfeedlfomul, dubfeedlfoadd, dubfeedlfophase, sus|
var osc,dry;
osc = In.ar(bus, 2);
dubd = if(dubd_<=0, dubd, Line.kr(dubd, dubd_, sus*dubd_d));
dubd = if(dubdlfo<=0, dubd, dubd * SinOsc.kr(dubdlfo, dubdlfophase, dubdlfomul, dubdlfoadd));
dublen = if(dublen_<=0, dublen, Line.kr(dublen, dublen_, sus*dublen_d));
dublen = if(dublenlfo<=0, dublen, dublen * SinOsc.kr(dublenlfo, dublenlfophase, dublenlfomul, dublenlfoadd));
dubwidth = if(dubwidth_<=0, dubwidth, Line.kr(dubwidth, dubwidth_, sus*dubwidth_d));
dubwidth = if(dubwidthlfo<=0, dubwidth, dubwidth * SinOsc.kr(dubwidthlfo, dubwidthlfophase, dubwidthlfomul, dubwidthlfoadd));
dubfeed = if(dubfeed_<=0, dubfeed, Line.kr(dubfeed, dubfeed_, sus*dubfeed_d));
dubfeed = if(dubfeedlfo<=0, dubfeed, dubfeed * SinOsc.kr(dubfeedlfo, dubfeedlfophase, dubfeedlfomul, dubfeedlfoadd));
dry = osc;
osc = osc + Fb({ |feedback| var left, right; var magic = LeakDC.ar(feedback*dubfeed + osc); magic = HPF.ar(magic, 400); magic = LPF.ar(magic, 5000); magic = magic.tanh; #left, right = magic; magic = [DelayC.ar(left, 1, LFNoise2.ar(12).range(0,dubwidth)), DelayC.ar(right, 1, LFNoise2.ar(12).range(dubwidth,0))].reverse;	},dublen);
osc = SelectX.ar(dubd, [dry, osc]);
ReplaceOut.ar(bus, osc)}).add;