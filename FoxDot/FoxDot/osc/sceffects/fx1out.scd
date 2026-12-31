SynthDef.new(\fx1out,
{|bus, fx1, lpfx1, hpfx1, fx1mix, sus|
var osc,fxsig;
osc = In.ar(bus, 2);

fxsig = LPF.ar(osc, lpfx1);
fxsig = HPF.ar(fxsig, hpfx1);
Out.ar(4, Mix.ar(fxsig*fx1));
osc = osc * fx1mix;
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\fx1out_m,
{|bus, fx1, lpfx1, hpfx1, fx1mix, fx1_, fx1_d, fx1lfo, fx1lfomul, fx1lfoadd, fx1lfophase, lpfx1_, lpfx1_d, lpfx1lfo, lpfx1lfomul, lpfx1lfoadd, lpfx1lfophase, hpfx1_, hpfx1_d, hpfx1lfo, hpfx1lfomul, hpfx1lfoadd, hpfx1lfophase, fx1mix_, fx1mix_d, fx1mixlfo, fx1mixlfomul, fx1mixlfoadd, fx1mixlfophase, sus|
var osc,fxsig;
osc = In.ar(bus, 2);
fx1 = if(fx1_<=0, fx1, Line.kr(fx1, fx1_, sus*fx1_d));
fx1 = if(fx1lfo<=0, fx1, fx1 * SinOsc.kr(fx1lfo, fx1lfophase, fx1lfomul, fx1lfoadd));
lpfx1 = if(lpfx1_<=0, lpfx1, Line.kr(lpfx1, lpfx1_, sus*lpfx1_d));
lpfx1 = if(lpfx1lfo<=0, lpfx1, lpfx1 * SinOsc.kr(lpfx1lfo, lpfx1lfophase, lpfx1lfomul, lpfx1lfoadd));
hpfx1 = if(hpfx1_<=0, hpfx1, Line.kr(hpfx1, hpfx1_, sus*hpfx1_d));
hpfx1 = if(hpfx1lfo<=0, hpfx1, hpfx1 * SinOsc.kr(hpfx1lfo, hpfx1lfophase, hpfx1lfomul, hpfx1lfoadd));
fx1mix = if(fx1mix_<=0, fx1mix, Line.kr(fx1mix, fx1mix_, sus*fx1mix_d));
fx1mix = if(fx1mixlfo<=0, fx1mix, fx1mix * SinOsc.kr(fx1mixlfo, fx1mixlfophase, fx1mixlfomul, fx1mixlfoadd));
fxsig = LPF.ar(osc, lpfx1);
fxsig = HPF.ar(fxsig, hpfx1);
Out.ar(4, Mix.ar(fxsig*fx1));
osc = osc * fx1mix;
ReplaceOut.ar(bus, osc)}).add;