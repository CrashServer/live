SynthDef.new(\lowPassFilter,
{|bus, lpf, lpr, sus|
var osc;
osc = In.ar(bus, 2);

osc = RLPF.ar(osc, lpf, lpr);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\lowPassFilter_m,
{|bus, lpf, lpr, lpf_, lpf_d, lpflfo, lpflfomul, lpflfoadd, lpflfophase, lpr_, lpr_d, lprlfo, lprlfomul, lprlfoadd, lprlfophase, sus|
var osc;
osc = In.ar(bus, 2);
lpf = if(lpf_<=0, lpf, Line.kr(lpf, lpf_, sus*lpf_d));
lpf = if(lpflfo<=0, lpf, lpf * SinOsc.kr(lpflfo, lpflfophase, lpflfomul, lpflfoadd));
lpr = if(lpr_<=0, lpr, Line.kr(lpr, lpr_, sus*lpr_d));
lpr = if(lprlfo<=0, lpr, lpr * SinOsc.kr(lprlfo, lprlfophase, lprlfomul, lprlfoadd));
osc = RLPF.ar(osc, lpf, lpr);
ReplaceOut.ar(bus, osc)}).add;