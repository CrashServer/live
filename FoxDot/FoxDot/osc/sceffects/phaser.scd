SynthDef.new(\phaser,
{|bus, phaser, phaserdepth, sus|
var osc,delayedSignal;
osc = In.ar(bus, 2);

delayedSignal = osc;
for(1, 4, {|i| delayedSignal = AllpassL.ar(delayedSignal, 0.01 * 4.reciprocal, LFPar.kr(LinExp.kr(phaser, 0, 1, 0.275, 16), i + 0.5.rand, LinExp.kr(phaserdepth*4.reciprocal, 0, 1, 0.0005, 0.01 * 0.5), LinExp.kr(phaserdepth*4.reciprocal, 0, 1, 0.0005, 0.01 * 0.5)), 0)});
osc = osc + delayedSignal;
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\phaser_m,
{|bus, phaser, phaserdepth, phaser_, phaser_d, phaserlfo, phaserlfomul, phaserlfoadd, phaserlfophase, phaserdepth_, phaserdepth_d, phaserdepthlfo, phaserdepthlfomul, phaserdepthlfoadd, phaserdepthlfophase, sus|
var osc,delayedSignal;
osc = In.ar(bus, 2);
phaser = if(phaser_<=0, phaser, Line.kr(phaser, phaser_, sus*phaser_d));
phaser = if(phaserlfo<=0, phaser, phaser * SinOsc.kr(phaserlfo, phaserlfophase, phaserlfomul, phaserlfoadd));
phaserdepth = if(phaserdepth_<=0, phaserdepth, Line.kr(phaserdepth, phaserdepth_, sus*phaserdepth_d));
phaserdepth = if(phaserdepthlfo<=0, phaserdepth, phaserdepth * SinOsc.kr(phaserdepthlfo, phaserdepthlfophase, phaserdepthlfomul, phaserdepthlfoadd));
delayedSignal = osc;
for(1, 4, {|i| delayedSignal = AllpassL.ar(delayedSignal, 0.01 * 4.reciprocal, LFPar.kr(LinExp.kr(phaser, 0, 1, 0.275, 16), i + 0.5.rand, LinExp.kr(phaserdepth*4.reciprocal, 0, 1, 0.0005, 0.01 * 0.5), LinExp.kr(phaserdepth*4.reciprocal, 0, 1, 0.0005, 0.01 * 0.5)), 0)});
osc = osc + delayedSignal;
ReplaceOut.ar(bus, osc)}).add;