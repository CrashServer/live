SynthDef.new(\attack,
{|bus, a, sus, ac|
var osc,env;
osc = In.ar(bus, 2);

env = EnvGen.ar(Env.new(levels: [0,1,1], times:[a*sus, sus - a*sus], curve:[ac,0]));
osc = osc*env;
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\attack_m,
{|bus, a, sus, ac, a_, a_d, alfo, alfomul, alfoadd, alfophase, ac_, ac_d, aclfo, aclfomul, aclfoadd, aclfophase|
var osc,env;
osc = In.ar(bus, 2);
a = if(a_<=0, a, Line.kr(a, a_, sus*a_d));
a = if(alfo<=0, a, a * SinOsc.kr(alfo, alfophase, alfomul, alfoadd));
ac = if(ac_<=0, ac, Line.kr(ac, ac_, sus*ac_d));
ac = if(aclfo<=0, ac, ac * SinOsc.kr(aclfo, aclfophase, aclfomul, aclfoadd));
env = EnvGen.ar(Env.new(levels: [0,1,1], times:[a*sus, sus - a*sus], curve:[ac,0]));
osc = osc*env;
ReplaceOut.ar(bus, osc)}).add;