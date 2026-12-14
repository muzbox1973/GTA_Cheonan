export const WALK_SPEED = 2.55;
export const RUN_SPEED = 5.2;
export const strideLength = (run) => 1.48 + 1.07 * run;
const { PI, min, max, cos, sin, acos, atan2, hypot } = Math;
const unit = (t) => max(0, min(1, t));
function ease(t) {
  t = unit(t);
  return t * t * (3 - 2 * t);
}
function bump(t, a, b, c) {
  return ease((t - a) / (b - a)) * (1 - ease((t - b) / (c - b)));
}
export function installMotion(g, hips, chest, head, limbs, device) {
  const joints = [
    hips,
    chest,
    head,
    ...limbs.flatMap((l) => [l.leg, l.calf, l.ankle, l.arm, l.elbow]),
  ];
  const last = joints.map((j) => j.quaternion.clone());
  let prevHeight = 0.88,
    valid = false,
    charge = 0,
    air = 0,
    groundLift = 0;
  function settle(dt, clock, motion, active) {
    const alpha = valid ? 1 - Math.exp(-dt * (active ? 53 : 25)) : 1;
    for (let i = 0; i < joints.length; i++) {
      last[i].slerp(joints[i].quaternion, alpha);
      joints[i].quaternion.copy(last[i]);
    }
    prevHeight += (hips.position.y - prevHeight) * alpha;
    hips.position.y = prevHeight;
    g.details?.(clock, motion);
    device?.tick(clock, charge);

    if (g.shadowPad) {
      const onBack = Math.abs(hips.rotation.x) > 0.55;
      g.shadowPad.scale.y = onBack ? 1.96 : 1;
      g.shadowPad.position.y = 0.046 - g.position.y;
      if (!onBack) {
        let bottom = Infinity;
        for (const { ankle } of limbs)
          for (const z of [-0.096, 0.179]) {
            const v = ankle.position.clone().set(0, -0.101, z);
            bottom = min(bottom, ankle.localToWorld(v).y);
          }
        hips.position.y += max(
          -0.17,
          min(0.15, 0.019 + groundLift + 0.305 * air - bottom),
        );
      }
    }
    valid = true;
  }
  g.settle = settle;
  g.locomotion = (phase, amount, run, clock) => {
    charge = 0;
    air = 0;
    g.resetFighter();
    const cycle = phase / (2 * PI);
    // A planted foot travels backward by the distance covered during stance.
    // Running has a shorter stance and a brief flight phase between contacts.
    const stance = 0.58 - 0.18 * run;
    const travel = strideLength(run) * stance;
    const withinStep = (((cycle * 2) % 1) + 1) % 1;
    const flight = unit((withinStep - stance * 2) / max(0.001, 1 - stance * 2));
    groundLift = sin(PI * flight) ** 2 * 0.06 * run * amount;
    const height =
      0.849 -
      amount * (0.036 + 0.039 * run) -
      cos(phase * 2) * amount * (0.015 + 0.018 * run);
    hips.position.set(0.018 * cos(phase) * amount, height, 0);
    g.position.y = 0;
    for (const { k, leg, calf, ankle, arm, elbow } of limbs) {
      const footPhase = (((cycle + (k === 1 ? 0.5 : 0)) % 1) + 1) % 1;
      const swing = unit((footPhase - stance) / (1 - stance));
      const support = footPhase < stance;
      const progression = support
        ? 0.5 - footPhase / stance
        : ease(swing) - 0.5;
      const forward = amount * travel * progression + k * 0.05 * (1 - amount);
      const clearance = sin(PI * swing) ** 2 * (0.1 + 0.17 * run) * amount;
      const down = height - 0.1 - clearance;
      const upper = 0.402,
        lower = 0.37;
      const reach = min(upper + lower - 0.002, hypot(down, forward));
      const thigh = acos(
        unit((upper ** 2 + reach ** 2 - lower ** 2) / (2 * upper * reach)),
      );
      const bend =
        PI -
        acos(
          max(
            -1,
            min(
              1,
              (upper ** 2 + lower ** 2 - reach ** 2) / (2 * upper * lower),
            ),
          ),
        );
      leg.rotation.set(
        -atan2(forward, down) - thigh,
        0,
        k * (0.038 + 0.022 * (1 - amount)),
      );
      calf.rotation.x = bend;
      const toeOff = support
        ? bump(footPhase / stance, 0.69, 1, 1.3)
        : 1 - ease(swing / 0.42);
      const heelStrike = bump(footPhase, -0.05, 0, 0.14);
      ankle.rotation.x =
        -leg.rotation.x -
        bend +
        amount * (toeOff * (0.28 + 0.25 * run) - heelStrike * 0.14);
      const armSwing = cos(phase - 0.17) * k;
      arm.rotation.x =
        0.035 - 0.12 * run * amount + armSwing * amount * (0.44 + 0.25 * run);
      arm.rotation.z = k * (0.095 + 0.037 * run);
      elbow.rotation.x = -0.3 - amount * (0.36 + 0.72 * run - armSwing * 0.16);
    }
    hips.rotation.y = 0.105 * cos(phase) * amount;
    chest.rotation.set(
      0.037 + amount * (0.069 + 0.144 * run) + 0.012 * sin(clock * 3),
      -0.22 * cos(phase) * amount,
      0.028 * sin(phase) * amount,
    );
    head.rotation.set(
      -chest.rotation.x * 0.74,
      -chest.rotation.y * 0.81 + 0.066 * sin(clock * 1.24) * (1 - amount),
      0,
    );
  };
  g.perform = (type, t, side, finish, heading) => {
    groundLift = 0;
    const gather = bump(t, 0, 0.18, 0.39),
      extend = bump(t, 0.18, 0.4, 0.82),
      release = bump(t, 0.39, 0.65, 1),
      envelope = bump(t, 0, 0.35, 1);
    for (const l of limbs) l.ankle.rotation.x = 0;
    if (type === "k") {
      const recoil = bump(t, 0.28, 0.46, 0.99);
      charge = 0.23 + 0.77 * bump(t, 0, 0.34, 0.96);
      chest.rotation.set(0.045 - 0.15 * recoil, 0.16, -0.045);
      head.rotation.set(-0.04, -0.16, 0);
      for (const { arm, elbow, k } of limbs) {
        arm.rotation.set(
          k < 0 ? -1.47 - 0.12 * recoil : -0.87,
          0,
          k < 0 ? -0.24 : -0.36,
        );
        elbow.rotation.x = k < 0 ? -0.134 - 0.27 * recoil : -0.86;
      }
      return;
    }
    if (type === "q") {
      const tilt = sin(PI * t),
        dir = cos(heading),
        lateral = sin(heading);
      hips.position.y = 0.84 - 0.24 * tilt;
      chest.rotation.x = 0.18 + tilt * (0.4 + 0.38 * dir);
      chest.rotation.z = -lateral * 0.63 * tilt;
      head.rotation.x = -chest.rotation.x * 0.64;
      for (let { leg, calf, arm, elbow, k } of limbs) {
        leg.rotation.x = -(0.4 + 0.63 * tilt) + k * dir * 0.89 * tilt;
        leg.rotation.z = k * 0.16 + lateral * tilt * 0.58;
        calf.rotation.x = 0.67 + 0.89 * tilt - k * 0.35 * dir * tilt;
        arm.rotation.x = k * tilt * 0.82 - 0.15;
        arm.rotation.z = k * (0.16 + tilt * 0.65);
        elbow.rotation.x = -0.96;
      }
      return;
    }
    const jump = finish ? bump(t, 0.15, 0.51, 0.9) : 0;
    air = jump;
    const kick = type === "l",
      footSide = kick ? 1 : side;
    let peak = finish ? bump(t, 0.38, 0.55, 0.78) : extend;
    const twist = footSide * (0.51 * gather - 0.78 * peak - 0.16 * release);
    hips.position.y =
      0.833 -
      0.087 * gather +
      0.043 * peak +
      0.335 * jump -
      0.062 * bump(t, 0.81, 0.91, 1);
    hips.position.z = 0.144 * peak - 0.052 * gather;
    hips.rotation.y = twist * 0.38;
    hips.position.x = kick ? -0.096 * envelope : side * 0.046 * peak;
    chest.rotation.set(
      kick ? 0.12 - 0.42 * peak : 0.12 + 0.23 * peak,
      twist * 0.75,
      footSide * (kick ? 0.45 : -0.175) * peak,
    );
    head.rotation.set(
      -chest.rotation.x * 0.7,
      -twist * 0.79,
      -chest.rotation.z * 0.68,
    );
    if (finish) g.rotation.y += 2 * PI * ease(t / 0.56);
    for (const { k, arm, leg, calf, ankle, elbow } of limbs) {
      const lead = k === footSide;
      leg.rotation.x = -0.34 + (lead ? -0.26 : 0.22) - gather * 0.17;
      calf.rotation.x = 0.63 + 0.27 * gather;
      ankle.rotation.x = -leg.rotation.x - calf.rotation.x;
      arm.rotation.z = k * 0.2;
      arm.rotation.x = -0.54;
      elbow.rotation.x = -1.77;
      if (kick) {
        if (lead) {
          leg.rotation.x = -0.46 - 1.26 * peak - 0.86 * gather - 0.46 * release;
          leg.rotation.z = 0.21 * peak;
          calf.rotation.x =
            (0.74 + 0.92 * gather + 0.48 * release) * (1 - peak * 0.93);
          ankle.rotation.x = 0.27 * peak;
        } else {
          leg.rotation.x = -0.29 - 0.51 * jump;
          calf.rotation.x = 0.55 + 0.9 * jump;
          leg.rotation.z = -0.12 * envelope;
        }
        arm.rotation.z = k * (0.18 + envelope * (finish ? 1.06 : 0.76));
        arm.rotation.x += k * peak * 0.53;
        elbow.rotation.x += envelope * 1.29;
      } else if (lead) {
        arm.rotation.x += 0.6 * gather - 1.35 * peak;
        arm.rotation.y = side * 0.39 * peak;
        arm.rotation.z =
          k * (0.14 + 0.25 * gather + (side > 0 ? 0.25 : 0.02) * peak);
        elbow.rotation.x += 1.69 * peak;
      }
    }
  };
}
