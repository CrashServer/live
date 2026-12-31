SynthDef.new(\lofi,
{|bus, lofi, lofiwow, lofiamp, sus|
var osc,minWowRate,wowRate,maxDepth,maxLfoDepth,depth,depthLfoAmount,wowMul,maxDelay,ratio,threshold,gain;
osc = In.ar(bus, 2);

osc = HPF.ar(osc, 25);
ratio = LinExp.kr(lofiamp, 0, 1, 0.15, 0.01);
threshold = LinLin.kr(lofiamp, 0, 1, 0.8, 0.33);
gain = 1/(((1.0-threshold) * ratio) + threshold);
osc = Limiter.ar(Compander.ar(osc, osc, threshold, 1.0, ratio, 0.1, 1, gain), dur: 0.0008);
minWowRate = 0.5;
wowRate = LinExp.kr(lofiwow, 0, 1, minWowRate, 4);
maxDepth = 35;
maxLfoDepth = 5;
depth = LinExp.kr(lofiwow, 0, 1, 1, maxDepth - maxLfoDepth);
depthLfoAmount = LinLin.kr(lofiwow, 0, 1, 1, maxLfoDepth).floor;
depth = LFPar.kr(depthLfoAmount * 0.1, mul: depthLfoAmount, add: depth);
wowMul = ((2 ** (depth * 1200.reciprocal)) - 1)/(4 * wowRate);
maxDelay = (((2 ** (maxDepth * 1200.reciprocal)) - 1)/(4 * minWowRate)) * 2.5;
osc = DelayC.ar(osc, maxDelay, SinOsc.ar(wowRate, 2, wowMul, wowMul + ControlRate.ir.reciprocal));
osc = ((osc * LinExp.kr(lofiamp, 0, 1, 1, 2.5))).tanh;
osc = LPF.ar(osc, LinExp.kr(lofi, 0, 1, 2500, 10000));
osc = HPF.ar(osc, LinExp.kr(lofi, 0, 1, 40, 1690));
osc = MoogFF.ar(osc, LinExp.kr(lofi, 0, 1, 1000, 10000), 0);
ReplaceOut.ar(bus, osc)}).add;

SynthDef.new(\lofi_m,
{|bus, lofi, lofiwow, lofiamp, lofi_, lofi_d, lofilfo, lofilfomul, lofilfoadd, lofilfophase, lofiwow_, lofiwow_d, lofiwowlfo, lofiwowlfomul, lofiwowlfoadd, lofiwowlfophase, lofiamp_, lofiamp_d, lofiamplfo, lofiamplfomul, lofiamplfoadd, lofiamplfophase, sus|
var osc,minWowRate,wowRate,maxDepth,maxLfoDepth,depth,depthLfoAmount,wowMul,maxDelay,ratio,threshold,gain;
osc = In.ar(bus, 2);
lofi = if(lofi_<=0, lofi, Line.kr(lofi, lofi_, sus*lofi_d));
lofi = if(lofilfo<=0, lofi, lofi * SinOsc.kr(lofilfo, lofilfophase, lofilfomul, lofilfoadd));
lofiwow = if(lofiwow_<=0, lofiwow, Line.kr(lofiwow, lofiwow_, sus*lofiwow_d));
lofiwow = if(lofiwowlfo<=0, lofiwow, lofiwow * SinOsc.kr(lofiwowlfo, lofiwowlfophase, lofiwowlfomul, lofiwowlfoadd));
lofiamp = if(lofiamp_<=0, lofiamp, Line.kr(lofiamp, lofiamp_, sus*lofiamp_d));
lofiamp = if(lofiamplfo<=0, lofiamp, lofiamp * SinOsc.kr(lofiamplfo, lofiamplfophase, lofiamplfomul, lofiamplfoadd));
osc = HPF.ar(osc, 25);
ratio = LinExp.kr(lofiamp, 0, 1, 0.15, 0.01);
threshold = LinLin.kr(lofiamp, 0, 1, 0.8, 0.33);
gain = 1/(((1.0-threshold) * ratio) + threshold);
osc = Limiter.ar(Compander.ar(osc, osc, threshold, 1.0, ratio, 0.1, 1, gain), dur: 0.0008);
minWowRate = 0.5;
wowRate = LinExp.kr(lofiwow, 0, 1, minWowRate, 4);
maxDepth = 35;
maxLfoDepth = 5;
depth = LinExp.kr(lofiwow, 0, 1, 1, maxDepth - maxLfoDepth);
depthLfoAmount = LinLin.kr(lofiwow, 0, 1, 1, maxLfoDepth).floor;
depth = LFPar.kr(depthLfoAmount * 0.1, mul: depthLfoAmount, add: depth);
wowMul = ((2 ** (depth * 1200.reciprocal)) - 1)/(4 * wowRate);
maxDelay = (((2 ** (maxDepth * 1200.reciprocal)) - 1)/(4 * minWowRate)) * 2.5;
osc = DelayC.ar(osc, maxDelay, SinOsc.ar(wowRate, 2, wowMul, wowMul + ControlRate.ir.reciprocal));
osc = ((osc * LinExp.kr(lofiamp, 0, 1, 1, 2.5))).tanh;
osc = LPF.ar(osc, LinExp.kr(lofi, 0, 1, 2500, 10000));
osc = HPF.ar(osc, LinExp.kr(lofi, 0, 1, 40, 1690));
osc = MoogFF.ar(osc, LinExp.kr(lofi, 0, 1, 1000, 10000), 0);
ReplaceOut.ar(bus, osc)}).add;