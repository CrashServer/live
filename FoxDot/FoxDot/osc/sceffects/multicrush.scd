SynthDef.new(\multicrush,
{|bus, multicrush, mclowdrive, mcmiddrive, mchighdrive, mclofreq, mchifreq, sus|
var osc,dry,low,mid,high,crushed;
osc = In.ar(bus, 2);

dry = osc;
low = LPF.ar(osc, mclofreq);
mid = HPF.ar(LPF.ar(osc, mchifreq), mclofreq);
high = HPF.ar(osc, mchifreq);
low = (low * mclowdrive).softclip;
mid = (mid * mcmiddrive);
mid = mid + (mid.cubed * 0.2);
mid = mid.fold(-0.9, 0.9);
high = (high * mchighdrive).tanh;
high = LPF.ar(high, 12000);
crushed = low + mid + high;
crushed = LeakDC.ar(crushed);
crushed = Limiter.ar(crushed, 0.95, 0.001);
osc = XFade2.ar(dry, crushed * 0.7, multicrush * 2 - 1);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\multicrush_m,
{|bus, multicrush, mclowdrive, mcmiddrive, mchighdrive, mclofreq, mchifreq, multicrush_, multicrush_d, multicrushlfo, multicrushlfomul, multicrushlfoadd, multicrushlfophase, mclowdrive_, mclowdrive_d, mclowdrivelfo, mclowdrivelfomul, mclowdrivelfoadd, mclowdrivelfophase, mcmiddrive_, mcmiddrive_d, mcmiddrivelfo, mcmiddrivelfomul, mcmiddrivelfoadd, mcmiddrivelfophase, mchighdrive_, mchighdrive_d, mchighdrivelfo, mchighdrivelfomul, mchighdrivelfoadd, mchighdrivelfophase, mclofreq_, mclofreq_d, mclofreqlfo, mclofreqlfomul, mclofreqlfoadd, mclofreqlfophase, mchifreq_, mchifreq_d, mchifreqlfo, mchifreqlfomul, mchifreqlfoadd, mchifreqlfophase, sus|
var osc,dry,low,mid,high,crushed;
osc = In.ar(bus, 2);
multicrush = if(multicrush_<=0, multicrush, Line.kr(multicrush, multicrush_, sus*multicrush_d));
multicrush = if(multicrushlfo<=0, multicrush, multicrush * SinOsc.kr(multicrushlfo, multicrushlfophase, multicrushlfomul, multicrushlfoadd));
mclowdrive = if(mclowdrive_<=0, mclowdrive, Line.kr(mclowdrive, mclowdrive_, sus*mclowdrive_d));
mclowdrive = if(mclowdrivelfo<=0, mclowdrive, mclowdrive * SinOsc.kr(mclowdrivelfo, mclowdrivelfophase, mclowdrivelfomul, mclowdrivelfoadd));
mcmiddrive = if(mcmiddrive_<=0, mcmiddrive, Line.kr(mcmiddrive, mcmiddrive_, sus*mcmiddrive_d));
mcmiddrive = if(mcmiddrivelfo<=0, mcmiddrive, mcmiddrive * SinOsc.kr(mcmiddrivelfo, mcmiddrivelfophase, mcmiddrivelfomul, mcmiddrivelfoadd));
mchighdrive = if(mchighdrive_<=0, mchighdrive, Line.kr(mchighdrive, mchighdrive_, sus*mchighdrive_d));
mchighdrive = if(mchighdrivelfo<=0, mchighdrive, mchighdrive * SinOsc.kr(mchighdrivelfo, mchighdrivelfophase, mchighdrivelfomul, mchighdrivelfoadd));
mclofreq = if(mclofreq_<=0, mclofreq, Line.kr(mclofreq, mclofreq_, sus*mclofreq_d));
mclofreq = if(mclofreqlfo<=0, mclofreq, mclofreq * SinOsc.kr(mclofreqlfo, mclofreqlfophase, mclofreqlfomul, mclofreqlfoadd));
mchifreq = if(mchifreq_<=0, mchifreq, Line.kr(mchifreq, mchifreq_, sus*mchifreq_d));
mchifreq = if(mchifreqlfo<=0, mchifreq, mchifreq * SinOsc.kr(mchifreqlfo, mchifreqlfophase, mchifreqlfomul, mchifreqlfoadd));
dry = osc;
low = LPF.ar(osc, mclofreq);
mid = HPF.ar(LPF.ar(osc, mchifreq), mclofreq);
high = HPF.ar(osc, mchifreq);
low = (low * mclowdrive).softclip;
mid = (mid * mcmiddrive);
mid = mid + (mid.cubed * 0.2);
mid = mid.fold(-0.9, 0.9);
high = (high * mchighdrive).tanh;
high = LPF.ar(high, 12000);
crushed = low + mid + high;
crushed = LeakDC.ar(crushed);
crushed = Limiter.ar(crushed, 0.95, 0.001);
osc = XFade2.ar(dry, crushed * 0.7, multicrush * 2 - 1);
ReplaceOut.ar(bus, osc)}).add;