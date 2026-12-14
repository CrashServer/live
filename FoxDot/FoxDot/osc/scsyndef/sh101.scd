SynthDef.new(\sh101, {
    |bus=0, amp=1, sus=1, pan=0, freq=0, blur=1, fmod=0, saw=1, pul=0, sub=1, noise=0.1, pw=0.0, pwm=0.5, cutoff=40, rq=0.1, fenv=2.5, fdec=0.2, fsus=0, atk=0.002, rel=0.1, shdrive=1|

    var f, lfo, osc, ae, fe, cf, sig;

    sus = sus * blur;
    f = In.kr(bus, 1);
    f = Line.kr(f * (1.02), f, sus);
    f = [f, f + fmod];

    lfo = SinOsc.kr(0.6, Rand(0, 2pi));

    osc = Mix([
        Saw.ar(f) * saw,
        Pulse.ar(f, (pw + (lfo * pwm * 0.4)).clip(0.05, 0.95)) * pul,
        Pulse.ar(f / 2, 0.5) * sub,
        WhiteNoise.ar * noise * 0.5
    ]);

    ae = EnvGen.ar(Env([0, 1, 1, 0], [atk, (sus - atk).max(0.001), rel], [0, 0, -4]));
    fe = EnvGen.kr(Env([0, 1, fsus, fsus, 0],
                       [atk, fdec, (sus - atk - fdec).max(0.001), rel],
                       [-2, -4, 0, -4]));

    cf = ((cutoff + (f * 0.5)) * 2.pow(fenv * fe)).clip(20, 18000);

	  sig = VALadder.ar((osc * (1 + shdrive)).tanh, cf, rq, shdrive);
	  //sig = MoogFF.ar((osc * (1 + shdrive)).tanh, cf, rq * 3.6);

	  sig = LeakDC.ar(sig) * ae * amp * 0.5;
    sig = Pan2.ar(sig, pan);

    ReplaceOut.ar(bus, sig)},
    metadata: (
	  credit: "CrashServer",
	  description: "",
	  category: \iconic,
	  tags: []
	  )
).add;
