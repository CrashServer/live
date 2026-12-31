SynthDef.new(\noiz,
{|bus, noiz, noizr, noizt, sus|
var osc,noizType,env;
osc = In.ar(bus, 2);

env=EnvGen.ar(Env.perc(attackTime: 0,releaseTime: noizr*sus, level: noiz,curve: \linear), doneAction: 0);
noizType = Select.ar(noizt, [BrownNoise.ar(0.1), WhiteNoise.ar(0.1), ClipNoise.ar(0.1),	GrayNoise.ar(0.1), PinkNoise.ar(0.1)]);
osc = osc + (noizType * env);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\noiz_m,
{|bus, noiz, noizr, noizt, sus, noiz_, noiz_d, noizlfo, noizlfomul, noizlfoadd, noizlfophase, noizr_, noizr_d, noizrlfo, noizrlfomul, noizrlfoadd, noizrlfophase, noizt_, noizt_d, noiztlfo, noiztlfomul, noiztlfoadd, noiztlfophase|
var osc,noizType,env;
osc = In.ar(bus, 2);
noiz = if(noiz_<=0, noiz, Line.kr(noiz, noiz_, sus*noiz_d));
noiz = if(noizlfo<=0, noiz, noiz * SinOsc.kr(noizlfo, noizlfophase, noizlfomul, noizlfoadd));
noizr = if(noizr_<=0, noizr, Line.kr(noizr, noizr_, sus*noizr_d));
noizr = if(noizrlfo<=0, noizr, noizr * SinOsc.kr(noizrlfo, noizrlfophase, noizrlfomul, noizrlfoadd));
noizt = if(noizt_<=0, noizt, Line.kr(noizt, noizt_, sus*noizt_d));
noizt = if(noiztlfo<=0, noizt, noizt * SinOsc.kr(noiztlfo, noiztlfophase, noiztlfomul, noiztlfoadd));
env=EnvGen.ar(Env.perc(attackTime: 0,releaseTime: noizr*sus, level: noiz,curve: \linear), doneAction: 0);
noizType = Select.ar(noizt, [BrownNoise.ar(0.1), WhiteNoise.ar(0.1), ClipNoise.ar(0.1),	GrayNoise.ar(0.1), PinkNoise.ar(0.1)]);
osc = osc + (noizType * env);
ReplaceOut.ar(bus, osc)}).add;