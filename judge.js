export function interpret(scores, frames, t, repeat) {
  const recent = frames.filter((f) => Math.abs(t - f.t) < 850);
  const { Meow = 0, Cat = 0, Caterwaul = 0, Speech = 0, Music = 0 } = scores;
  const call = Math.max(Meow, Caterwaul);
  if (call < 0.12 && !(Cat > 0.5 && call > 0.045)) return null;
  if (
    Math.max(Speech, Music) > 0.45 ||
    recent.length < 2 ||
    recent.some((f) => f.boxes.length !== 1)
  )
    return null;
  const first = recent[0].boxes[0],
    last = recent.at(-1).boxes[0];
  const shift =
    (last.originX + last.width / 2 - first.originX - first.width / 2) /
    first.width;
  if (Math.abs(shift) > 1) return null;
  const moving = Math.abs(shift) > 0.24;
  const loud = Caterwaul > Meow;
  const words = loud
    ? "ねえ、聞いてよー！"
    : repeat
      ? "ねえ、聞こえてる？"
      : moving
        ? "こっちだよ。"
        : "ねえ、こっち見て。";
  const reason =
    (repeat
      ? "続けて猫の声が聞こえました。"
      : "猫の鳴き声に似た音を検出しました。") +
    (moving
      ? "画面内の猫の位置が横に変わりました。カメラが動いた可能性もあります。"
      : "画面には猫が1匹映っていました。") +
    "呼びかけを想像した字幕です。何を求めているかは分かりません。";
  return { words, reason };
}
