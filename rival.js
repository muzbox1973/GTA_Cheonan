// Pose the skeleton around the hips so the feet and shoulders can move independently.
const { sin, cos, PI, min, max } = Math;
const smooth = (x) => {
  x = max(0, min(1, x));
  return x * x * (3 - 2 * x);
};
export const recovering = (p) => ["fall", "down", "rise"].includes(p.state);
export const labels = {
  hurt: "휘청임",
  close: "접근",
  ready: "공격 준비",
  strike: "반격",
  back: "후퇴",
  fall: "쓰러짐",
  down: "다운",
  rise: "일어나는 중",
  leave: "물러나는 중",
};
export function rigFighter(g, hips, chest, head, limbs) {
  g.resetFighter = () => {
    hips.rotation.set(0, 0, 0);
    hips.position.set(0, 0.88, 0);
    for (const { arm, leg } of limbs) {
      leg.rotation.z = 0;
      arm.rotation.y = 0;
    }
  };
  g.fightPose = (state, t, kick, side, clock) => {
    const bob = sin(clock * 7);
    if (state === "fall" || state === "down" || state === "rise") {
      const f =
        state === "fall" ? smooth(t) : state === "down" ? 1 : 1 - smooth(t);
      const bend = state === "rise" ? sin(PI * t) : 0.25 * sin(PI * f);
      const a = (f * PI) / 2;
      hips.rotation.x = -a;
      hips.position.y = 0.88 * cos(a) + 0.144 * sin(a) - 0.19 * bend;
      hips.rotation.z = 0.08 * sin(f * PI);
      chest.rotation.x = 0.025 * f + 0.56 * bend;
      head.rotation.x = 0.04 * f + 0.16 * bend;
      for (const { arm, leg, calf, elbow, k } of limbs) {
        leg.rotation.x =
          -(k > 0 ? 0.22 : 0.085) * f - bend * (k > 0 ? 1.18 : 0.69);
        calf.rotation.x =
          (k > 0 ? 0.33 : 0.12) * f + bend * (k > 0 ? 1.67 : 1.02);
        leg.rotation.z = k * 0.15 * f;
        arm.rotation.z = k * (0.15 + 0.66 * f + 0.38 * sin(PI * f));
        arm.rotation.x = 0.13 * f - 0.37 * bend;
        elbow.rotation.x = -0.16 * f - 0.53 * bend;
      }
      // Align the lower heel with the street during the push back to standing.
      let heel = Infinity;
      for (const { calf } of limbs) {
        for (let z of [-0.095, 0.172]) {
          let v = calf.position.clone().set(0, -0.47, z);
          heel = min(heel, calf.localToWorld(v).y);
        }
      }
      hips.position.y += max(0.145 * sin(a) - hips.position.y, -heel + 0.014);
      return;
    }
    if (state === "hurt") {
      const f = sin(PI * Math.sqrt(t));
      chest.rotation.x = -0.47 * f;
      head.rotation.x = -0.22 * f;
      chest.rotation.z = side * 0.26 * f;
      hips.position.y -= f * 0.085;
      for (const { arm, elbow, k, leg, calf } of limbs) {
        arm.rotation.x = -0.54 * f;
        arm.rotation.z = k * (0.16 + f * 0.71);
        elbow.rotation.x = -0.8 * f;
        leg.rotation.x = -f * (0.48 + k * 0.32);
        calf.rotation.x = 0.85 * f;
      }
      return;
    }
    const stride = state === "close" || state === "back" || state === "leave";
    const wind =
      state === "ready"
        ? smooth(t)
        : state === "strike"
          ? 1 - smooth(t * 2.2)
          : 0;
    const hit =
      state === "strike"
        ? smooth(t / 0.41) * (1 - smooth((t - 0.41) / 0.59))
        : 0;
    hips.position.y -= 0.04 + 0.065 * wind + 0.014 * bob;
    chest.rotation.y = side * (0.18 + 0.53 * wind - 0.68 * hit);
    chest.rotation.x = 0.115 + 0.09 * wind + hit * (kick ? -0.46 : 0.25);
    head.rotation.y = -chest.rotation.y * 0.78;
    head.rotation.x = -chest.rotation.x * 0.58;
    for (const { k, arm, elbow, leg, calf } of limbs) {
      const lead = k === side;
      if (!stride) {
        leg.rotation.x = -0.31 - k * side * 0.23 - wind * 0.26;
        calf.rotation.x = 0.56 + wind * 0.52;
      } else {
        leg.rotation.x -= 0.21;
        calf.rotation.x += 0.35;
      }
      arm.rotation.z = k * (0.2 + 0.05 * bob);
      arm.rotation.x = -0.51 - 0.05 * bob;
      elbow.rotation.x = -1.91;
      if (kick) {
        if (lead) {
          leg.rotation.x -= wind * 0.76 + hit * 1.12;
          calf.rotation.x = (calf.rotation.x + wind * 0.41) * (1 - hit);
        }
        arm.rotation.z += k * hit * 0.73;
        arm.rotation.x += hit * 0.61;
      } else if (lead) {
        arm.rotation.x += wind * 0.68 - hit * 1.03;
        arm.rotation.z += k * (0.32 * wind - 0.16 * hit);
        elbow.rotation.x += 1.82 * hit;
      }
    }
  };
}
export function setState(p, state, duration) {
  p.state = state;
  p.timer = 0;
  p.duration = duration;
  p.fired = false;
}
export function beginFight(p, angle) {
  p.face = angle;
  p.turns = 0;
  p.hits = 0;
  p.stun = 0;
  p.side = 1;
  p.kick = false;
  p.engaged = 0;
  setState(p, "close", 3.2);
}
export function takeHit(p, a, points, heavy) {
  if (!p.state || p.state === "leave") beginFight(p, a + PI);
  p.hits += points;
  p.push = a;
  p.face = a + PI;
  p.engaged = 0;
  p.force = heavy ? 2.5 : points === 2 ? 1.25 : 0.64;
  p.stun = 0.42;
  setState(p, heavy || p.hits >= 3 ? "fall" : "hurt", 0.42);
}
export function advanceFighter(p, dt, env) {
  const { range, toPlayer, move, hit, clear, foot, time, land } = env;
  p.timer += dt;
  p.engaged += dt;
  p.stun = max(0, p.stun - dt);
  let t = min(1, p.timer / p.duration);
  if (
    !recovering(p) &&
    p.state !== "leave" &&
    p.state !== "hurt" &&
    (!foot || range > 10 || p.engaged > 15)
  )
    setState(p, "leave", 1.35);
  if (["close", "ready", "back", "leave"].includes(p.state)) {
    const delta = toPlayer - p.face;
    p.face += Math.atan2(sin(delta), cos(delta)) * min(1, dt * 14);
  }
  let stride = 0;
  switch (p.state) {
    case "hurt":
    case "fall":
      move(p.push, p.force * (1 - t) * dt);
      if (t >= 1) {
        if (p.state === "fall") {
          setState(p, "down", 1.45);
          land();
        } else if (p.hits === 2) setState(p, "back", 0.48);
        else setState(p, "close", 3.2);
      }
      break;
    case "down":
      if (t >= 1) setState(p, "rise", 0.86);
      break;
    case "rise":
      if (t >= 1) {
        p.hits = 0;
        setState(p, "leave", 1.65);
      }
      break;
    case "close":
      if (range < (p.kick ? 1.49 : 1.13) && clear()) {
        setState(p, "ready", p.kick ? 0.66 : 0.5);
      } else if (t >= 1) setState(p, "leave", 1.25);
      else if (move(p.face, dt * 2.38) || move(p.face + p.side * 1.2, dt * 1.5))
        stride = 1;
      break;
    case "ready":
      if (t >= 1) setState(p, "strike", p.kick ? 0.52 : 0.4);
      break;
    case "strike":
      if (!p.fired && t >= 0.41) {
        p.fired = true;
        if (
          range < (p.kick ? 1.77 : 1.42) &&
          cos(toPlayer - p.face) > 0.64 &&
          clear()
        )
          hit(p.kick);
      }
      if (t >= 1) {
        p.turns++;
        p.side *= -1;
        p.kick = !p.kick;
        setState(p, p.turns >= 3 ? "leave" : "back", 0.86);
      }
      break;
    case "back":
    case "leave":
      if (
        move(p.face + PI, dt * 1.91) ||
        move(p.face + p.side * 1.42, dt * 1.57)
      )
        stride = -1;
      if (t >= 1) setState(p, p.state === "back" ? "close" : null, 3.2);
      break;
  }
  p.g.rotation.set(0, p.face, 0, "YXZ");
  p.g.walk(time * stride * 10, stride ? 0.76 : 0);
  if (p.state)
    p.g.fightPose(p.state, min(1, p.timer / p.duration), p.kick, p.side, time);
}
