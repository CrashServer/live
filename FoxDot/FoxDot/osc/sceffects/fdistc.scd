SynthDef.new(\fdistc,
{|bus, fdistc, fdistcfreq1, fdistcfreq2, fdistcfreq3, fdistcfreq4, fdistcm1, fdistcm2, fdistcm3, fdistcm4, fdistcq1, fdistcq2, fdistcq3, fdistcq4, sus|
var osc;
osc = In.ar(bus, 2);

osc = RLPF.ar(osc, fdistcfreq1, fdistcq1);
osc = (osc * fdistcm1 * fdistc).tanh;
osc = RLPF.ar(osc, fdistcfreq2, fdistcq2);
osc = (osc * fdistcm2 * fdistc).tanh;
osc = RLPF.ar(osc, fdistcfreq3, fdistcq3);
osc = (osc * fdistcm3 * fdistc).tanh;
osc = RLPF.ar(osc, fdistcfreq4, fdistcq4);
osc = (osc * fdistcm4 * fdistc).tanh;
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\fdistc_m,
{|bus, fdistc, fdistcfreq1, fdistcfreq2, fdistcfreq3, fdistcfreq4, fdistcm1, fdistcm2, fdistcm3, fdistcm4, fdistcq1, fdistcq2, fdistcq3, fdistcq4, fdistc_, fdistc_d, fdistclfo, fdistclfomul, fdistclfoadd, fdistclfophase, fdistcfreq1_, fdistcfreq1_d, fdistcfreq1lfo, fdistcfreq1lfomul, fdistcfreq1lfoadd, fdistcfreq1lfophase, fdistcfreq2_, fdistcfreq2_d, fdistcfreq2lfo, fdistcfreq2lfomul, fdistcfreq2lfoadd, fdistcfreq2lfophase, fdistcfreq3_, fdistcfreq3_d, fdistcfreq3lfo, fdistcfreq3lfomul, fdistcfreq3lfoadd, fdistcfreq3lfophase, fdistcfreq4_, fdistcfreq4_d, fdistcfreq4lfo, fdistcfreq4lfomul, fdistcfreq4lfoadd, fdistcfreq4lfophase, fdistcm1_, fdistcm1_d, fdistcm1lfo, fdistcm1lfomul, fdistcm1lfoadd, fdistcm1lfophase, fdistcm2_, fdistcm2_d, fdistcm2lfo, fdistcm2lfomul, fdistcm2lfoadd, fdistcm2lfophase, fdistcm3_, fdistcm3_d, fdistcm3lfo, fdistcm3lfomul, fdistcm3lfoadd, fdistcm3lfophase, fdistcm4_, fdistcm4_d, fdistcm4lfo, fdistcm4lfomul, fdistcm4lfoadd, fdistcm4lfophase, fdistcq1_, fdistcq1_d, fdistcq1lfo, fdistcq1lfomul, fdistcq1lfoadd, fdistcq1lfophase, fdistcq2_, fdistcq2_d, fdistcq2lfo, fdistcq2lfomul, fdistcq2lfoadd, fdistcq2lfophase, fdistcq3_, fdistcq3_d, fdistcq3lfo, fdistcq3lfomul, fdistcq3lfoadd, fdistcq3lfophase, fdistcq4_, fdistcq4_d, fdistcq4lfo, fdistcq4lfomul, fdistcq4lfoadd, fdistcq4lfophase, sus|
var osc;
osc = In.ar(bus, 2);
fdistc = if(fdistc_<=0, fdistc, Line.kr(fdistc, fdistc_, sus*fdistc_d));
fdistc = if(fdistclfo<=0, fdistc, fdistc * SinOsc.kr(fdistclfo, fdistclfophase, fdistclfomul, fdistclfoadd));
fdistcfreq1 = if(fdistcfreq1_<=0, fdistcfreq1, Line.kr(fdistcfreq1, fdistcfreq1_, sus*fdistcfreq1_d));
fdistcfreq1 = if(fdistcfreq1lfo<=0, fdistcfreq1, fdistcfreq1 * SinOsc.kr(fdistcfreq1lfo, fdistcfreq1lfophase, fdistcfreq1lfomul, fdistcfreq1lfoadd));
fdistcfreq2 = if(fdistcfreq2_<=0, fdistcfreq2, Line.kr(fdistcfreq2, fdistcfreq2_, sus*fdistcfreq2_d));
fdistcfreq2 = if(fdistcfreq2lfo<=0, fdistcfreq2, fdistcfreq2 * SinOsc.kr(fdistcfreq2lfo, fdistcfreq2lfophase, fdistcfreq2lfomul, fdistcfreq2lfoadd));
fdistcfreq3 = if(fdistcfreq3_<=0, fdistcfreq3, Line.kr(fdistcfreq3, fdistcfreq3_, sus*fdistcfreq3_d));
fdistcfreq3 = if(fdistcfreq3lfo<=0, fdistcfreq3, fdistcfreq3 * SinOsc.kr(fdistcfreq3lfo, fdistcfreq3lfophase, fdistcfreq3lfomul, fdistcfreq3lfoadd));
fdistcfreq4 = if(fdistcfreq4_<=0, fdistcfreq4, Line.kr(fdistcfreq4, fdistcfreq4_, sus*fdistcfreq4_d));
fdistcfreq4 = if(fdistcfreq4lfo<=0, fdistcfreq4, fdistcfreq4 * SinOsc.kr(fdistcfreq4lfo, fdistcfreq4lfophase, fdistcfreq4lfomul, fdistcfreq4lfoadd));
fdistcm1 = if(fdistcm1_<=0, fdistcm1, Line.kr(fdistcm1, fdistcm1_, sus*fdistcm1_d));
fdistcm1 = if(fdistcm1lfo<=0, fdistcm1, fdistcm1 * SinOsc.kr(fdistcm1lfo, fdistcm1lfophase, fdistcm1lfomul, fdistcm1lfoadd));
fdistcm2 = if(fdistcm2_<=0, fdistcm2, Line.kr(fdistcm2, fdistcm2_, sus*fdistcm2_d));
fdistcm2 = if(fdistcm2lfo<=0, fdistcm2, fdistcm2 * SinOsc.kr(fdistcm2lfo, fdistcm2lfophase, fdistcm2lfomul, fdistcm2lfoadd));
fdistcm3 = if(fdistcm3_<=0, fdistcm3, Line.kr(fdistcm3, fdistcm3_, sus*fdistcm3_d));
fdistcm3 = if(fdistcm3lfo<=0, fdistcm3, fdistcm3 * SinOsc.kr(fdistcm3lfo, fdistcm3lfophase, fdistcm3lfomul, fdistcm3lfoadd));
fdistcm4 = if(fdistcm4_<=0, fdistcm4, Line.kr(fdistcm4, fdistcm4_, sus*fdistcm4_d));
fdistcm4 = if(fdistcm4lfo<=0, fdistcm4, fdistcm4 * SinOsc.kr(fdistcm4lfo, fdistcm4lfophase, fdistcm4lfomul, fdistcm4lfoadd));
fdistcq1 = if(fdistcq1_<=0, fdistcq1, Line.kr(fdistcq1, fdistcq1_, sus*fdistcq1_d));
fdistcq1 = if(fdistcq1lfo<=0, fdistcq1, fdistcq1 * SinOsc.kr(fdistcq1lfo, fdistcq1lfophase, fdistcq1lfomul, fdistcq1lfoadd));
fdistcq2 = if(fdistcq2_<=0, fdistcq2, Line.kr(fdistcq2, fdistcq2_, sus*fdistcq2_d));
fdistcq2 = if(fdistcq2lfo<=0, fdistcq2, fdistcq2 * SinOsc.kr(fdistcq2lfo, fdistcq2lfophase, fdistcq2lfomul, fdistcq2lfoadd));
fdistcq3 = if(fdistcq3_<=0, fdistcq3, Line.kr(fdistcq3, fdistcq3_, sus*fdistcq3_d));
fdistcq3 = if(fdistcq3lfo<=0, fdistcq3, fdistcq3 * SinOsc.kr(fdistcq3lfo, fdistcq3lfophase, fdistcq3lfomul, fdistcq3lfoadd));
fdistcq4 = if(fdistcq4_<=0, fdistcq4, Line.kr(fdistcq4, fdistcq4_, sus*fdistcq4_d));
fdistcq4 = if(fdistcq4lfo<=0, fdistcq4, fdistcq4 * SinOsc.kr(fdistcq4lfo, fdistcq4lfophase, fdistcq4lfomul, fdistcq4lfoadd));
osc = RLPF.ar(osc, fdistcfreq1, fdistcq1);
osc = (osc * fdistcm1 * fdistc).tanh;
osc = RLPF.ar(osc, fdistcfreq2, fdistcq2);
osc = (osc * fdistcm2 * fdistc).tanh;
osc = RLPF.ar(osc, fdistcfreq3, fdistcq3);
osc = (osc * fdistcm3 * fdistc).tanh;
osc = RLPF.ar(osc, fdistcfreq4, fdistcq4);
osc = (osc * fdistcm4 * fdistc).tanh;
ReplaceOut.ar(bus, osc)}).add;