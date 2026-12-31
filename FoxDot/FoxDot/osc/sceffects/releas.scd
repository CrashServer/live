SynthDef.new(\releas,
{|bus, r, sus, rc|
var osc,env;
osc = In.ar(bus, 2);

env = EnvGen.ar(Env.new(levels: [1,0,0], times:[r*sus, sus - r*sus], curve:[rc,0]));
osc = osc*env;
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\releas_m,
{|bus, r, sus, rc, r_, r_d, rlfo, rlfomul, rlfoadd, rlfophase, rc_, rc_d, rclfo, rclfomul, rclfoadd, rclfophase|
var osc,env;
osc = In.ar(bus, 2);
r = if(r_<=0, r, Line.kr(r, r_, sus*r_d));
r = if(rlfo<=0, r, r * SinOsc.kr(rlfo, rlfophase, rlfomul, rlfoadd));
rc = if(rc_<=0, rc, Line.kr(rc, rc_, sus*rc_d));
rc = if(rclfo<=0, rc, rc * SinOsc.kr(rclfo, rclfophase, rclfomul, rclfoadd));
env = EnvGen.ar(Env.new(levels: [1,0,0], times:[r*sus, sus - r*sus], curve:[rc,0]));
osc = osc*env;
ReplaceOut.ar(bus, osc)}).add;