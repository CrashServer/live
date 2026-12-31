SynthDef.new(\FrequencyModulationSaw,
{|bus, fm_saw, fm_saw_i, sus|
var osc;
osc = In.kr(bus, 1);

osc = osc + (LFSaw.kr(osc * fm_saw, 0, fm_saw_i * osc));
ReplaceOut.kr(bus, osc)}).add;

SynthDef.new(\FrequencyModulationSaw_m,
{|bus, fm_saw, fm_saw_i, fm_saw_, fm_saw_d, fm_sawlfo, fm_sawlfomul, fm_sawlfoadd, fm_sawlfophase, fm_saw_i_, fm_saw_i_d, fm_saw_ilfo, fm_saw_ilfomul, fm_saw_ilfoadd, fm_saw_ilfophase, sus|
var osc;
osc = In.kr(bus, 1);
fm_saw = if(fm_saw_<=0, fm_saw, Line.kr(fm_saw, fm_saw_, sus*fm_saw_d));
fm_saw = if(fm_sawlfo<=0, fm_saw, fm_saw * SinOsc.kr(fm_sawlfo, fm_sawlfophase, fm_sawlfomul, fm_sawlfoadd));
fm_saw_i = if(fm_saw_i_<=0, fm_saw_i, Line.kr(fm_saw_i, fm_saw_i_, sus*fm_saw_i_d));
fm_saw_i = if(fm_saw_ilfo<=0, fm_saw_i, fm_saw_i * SinOsc.kr(fm_saw_ilfo, fm_saw_ilfophase, fm_saw_ilfomul, fm_saw_ilfoadd));
osc = osc + (LFSaw.kr(osc * fm_saw, 0, fm_saw_i * osc));
ReplaceOut.kr(bus, osc)}).add;