SynthDef.new(\H_Equalizer,
{|bus, high, highfreq, sus|
var osc;
osc = In.ar(bus, 2);

osc = BHiShelf.ar(osc, freq: highfreq, db: abs(high).ampdb);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\H_Equalizer_m,
{|bus, high, highfreq, high_, high_d, highlfo, highlfomul, highlfoadd, highlfophase, highfreq_, highfreq_d, highfreqlfo, highfreqlfomul, highfreqlfoadd, highfreqlfophase, sus|
var osc;
osc = In.ar(bus, 2);
high = if(high_<=0, high, Line.kr(high, high_, sus*high_d));
high = if(highlfo<=0, high, high * SinOsc.kr(highlfo, highlfophase, highlfomul, highlfoadd));
highfreq = if(highfreq_<=0, highfreq, Line.kr(highfreq, highfreq_, sus*highfreq_d));
highfreq = if(highfreqlfo<=0, highfreq, highfreq * SinOsc.kr(highfreqlfo, highfreqlfophase, highfreqlfomul, highfreqlfoadd));
osc = BHiShelf.ar(osc, freq: highfreq, db: abs(high).ampdb);
ReplaceOut.ar(bus, osc)}).add;