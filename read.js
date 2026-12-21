// What the signs mean. Everything here follows published research on cat
// behaviour; `strength` is how well a sign is supported there:
//   強 several independent studies or a validated scale agree
//   中 one or two studies, a review or a clinical guideline
//   弱 descriptive, expert opinion, or the meaning depends on the situation
// Weights say how strongly a sign points to a state. No sign decides alone.

export const PARTS = {
  voice: "声",
  ears: "耳",
  eyes: "目",
  mouth: "口",
  tail: "しっぽ",
  posture: "姿勢",
  action: "動き",
  breath: "息",
  scene: "場面",
};

export const STATES = {
  relaxed: {
    label: "くつろいでいる",
    good: true,
    lines: ["ここ、落ち着くなあ。", "いまは、のんびりしたい気分。"],
    advice: [
      "そのまま見守るのがいちばんです。",
      "なでるなら、ほおやあごの下を短く。猫が離れたらそこでおしまいにします。",
    ],
  },
  friendly: {
    label: "親しみ・あいさつ",
    good: true,
    lines: ["そばに行ってもいい？", "あいさつしにきたよ。"],
    advice: [
      "ゆっくりまばたきを返すと、猫も返してくれることがあります。",
      "手を差し出して、猫のほうから寄ってくるのを待ちます。",
    ],
  },
  asking: {
    label: "なにかをお願いしている",
    good: true,
    lines: ["ねえ、こっち見て。", "ねえ、お願いがあるんだけど。"],
    advice: [
      "鳴き声だけでは「ごはん」か「かまって」かは分かりません。時刻と場所を手がかりにします。",
      "ごはん・水・トイレ・閉まったドア・遊びの順に確かめてみてください。",
      "急に鳴く回数が増えた、いつもと違う鳴き方が続くときは、体調も確認します。",
    ],
  },
  curious: {
    label: "気になるものがある",
    good: true,
    lines: ["あれ、なんだろう？", "じーっ。なにしてるの？"],
    advice: [
      "視線の先に何があるか見てみます。",
      "耳が横に倒れる、体を低くするようになったら、興味から警戒に変わっています。",
    ],
  },
  playful: {
    label: "遊び・狩りの気分",
    good: true,
    lines: ["あそぼう！", "それ、つかまえたい！"],
    advice: [
      "手ではなく、おもちゃで遊びます。",
      "耳が横に倒れる、しっぽを強く振るようになったら、遊びを止めます。",
    ],
  },
  annoyed: {
    label: "いやがっている・やめてほしい",
    good: false,
    lines: ["いまは、そっとしておいて。", "それ、もうやめてほしいな。"],
    advice: [
      "触っているなら手を止めて、少し離れます。",
      "猫が自分で離れられるように、道をあけておきます。",
    ],
  },
  scared: {
    label: "不安・こわがっている",
    good: false,
    lines: ["こわいよ…近づかないで。", "ここ、落ち着かない…。"],
    advice: [
      "近づかない、見つめない、大きな音を立てない。",
      "隠れられる場所と逃げ道を残します。無理に抱き上げません。",
    ],
  },
  angry: {
    label: "怒り・身を守ろうとしている",
    good: false,
    lines: ["それ以上、近づかないで！", "あっちへ行って！"],
    advice: [
      "すぐに手を引いて離れます。目を合わせ続けません。",
      "落ち着くまで時間をおきます。多くは「攻めたい」ではなく「来ないで」の合図です。",
    ],
  },
  unwell: {
    label: "痛み・不調のサイン",
    good: false,
    lines: ["なんだか、つらいかも…。"],
    advice: [
      "無理に触らず、食欲・トイレ・呼吸・歩き方を確かめます。",
      "サインが続くときは、今日のうちに動物病院へ相談してください。",
    ],
  },
};

const s = (part, label, strength, means, extra = {}) => ({
  part,
  label,
  strength,
  means,
  ...extra,
});

// `pick: true` signs can be chosen by the person watching. `auto: true`
// signs are found by the app itself.
export const SIGNS = {
  // ---- voice ----
  meow: s("voice", "ニャー", "強", { asking: 1 }, { auto: true, note: "人に向けたニャーは注意を引く合図です。場面ごとの「単語」はありません。" }),
  "meow-rising": s("voice", "語尾が上がるニャー", "中", { asking: 2 }, { auto: true, note: "ごはん待ちなど前向きな場面で多い鳴き方です（重なりも大きい）。" }),
  "meow-falling": s("voice", "語尾が下がるニャー", "中", { asking: 0.8, scared: 1.2 }, { auto: true, note: "病院の待合やキャリーの中など、不安な場面で多い鳴き方です。" }),
  "meow-long-low": s("voice", "長くて低いニャー", "中", { annoyed: 1.5, asking: 0.5 }, { auto: true, note: "嫌なものに向けた場面で多い鳴き方です。" }),
  "meow-repeat": s("voice", "くり返し鳴いている", "中", { asking: 1.5 }, { auto: true }),
  purr: s("voice", "ゴロゴロ", "中", { relaxed: 1, friendly: 1 }, { auto: true, pick: true, note: "くつろぎで出ますが、ストレスや痛みでも出ます。これだけでは決められません。" }),
  trill: s("voice", "短い「ルルッ」（トリル）", "弱", { friendly: 1.5, asking: 0.5 }, { pick: true }),
  chatter: s("voice", "カカカと歯を鳴らす", "弱", { playful: 2.5 }, { pick: true, note: "手の届かない獲物を見ているときの反応です。" }),
  hiss: s("voice", "シャー", "強", { angry: 3, scared: 2 }, { auto: true, pick: true, note: "驚きや防御の警告で、ほぼ反射的に出ます。" }),
  growl: s("voice", "うなり声", "強", { angry: 3, unwell: 1 }, { auto: true, pick: true, note: "「近づくな」の警告です。強い痛みでも出ます。" }),
  yowl: s("voice", "長く大きな声", "中", { asking: 1.5, annoyed: 1.2, angry: 1.2 }, { auto: true, note: "強く訴える声です。威嚇やケンカの前、発情でも出るので、耳としっぽで見分けます。高齢の猫で急に増えたら受診の目安です。" }),

  // ---- ears ----
  "ears-forward": s("ears", "立って前を向いている", "強", { relaxed: 1, friendly: 1, curious: 1, playful: 0.5 }, { auto: true, pick: true }),
  "ears-apart": s("ears", "やや外向き", "中", { annoyed: 0.7, scared: 0.5 }, { auto: true }),
  "ears-side": s("ears", "横に回っている・倒れている（イカ耳）", "強", { annoyed: 2, scared: 2, angry: 1.5, unwell: 1 }, { auto: true, pick: true, pain: true }),
  "ears-flat": s("ears", "ぺたんと後ろに伏せている", "強", { scared: 2.5, angry: 2 }, { pick: true }),

  // ---- eyes ----
  "slow-blink": s("eyes", "ゆっくりまばたき", "中", { friendly: 2, relaxed: 1 }, { auto: true, pick: true, note: "前向きなやりとりで見られます。人が返すと猫も返すことがあります。" }),
  "eyes-soft": s("eyes", "目を細めている", "中", { relaxed: 1, friendly: 0.5, unwell: 0.5 }, { auto: true, pick: true, pain: true, note: "くつろぎでも、痛みでも細めます。耳や姿勢と合わせて見ます。" }),
  "eyes-closed": s("eyes", "目を閉じている", "弱", { relaxed: 1 }, { auto: true, pain: true }),
  "eyes-wide": s("eyes", "目を見開いている", "中", { curious: 1.2, scared: 1, playful: 1 }, { auto: true, note: "興味でも、こわいときでも見開きます。耳が立っていれば興味、横に倒れていれば警戒です。" }),
  "pupils-wide": s("eyes", "瞳孔が大きく開いている", "中", { scared: 1.5, playful: 1 }, { pick: true, note: "暗い場所でも開きます。耳としっぽで見分けます。" }),

  // ---- mouth ----
  "mouth-open": s("mouth", "口を開けている", "弱", {}, { auto: true }),
  "nose-lick": s("mouth", "鼻をぺろっとなめる", "弱", { annoyed: 1 }, { pick: true, note: "なでている最中なら「やめて」の兆候のひとつです。" }),
  "mouth-breathing": s("mouth", "口を開けて息をしている・あえいでいる", "中", { unwell: 3 }, { pick: true, alert: "breathing" }),

  // ---- tail ----
  "tail-up": s("tail", "まっすぐ上に立てている", "強", { friendly: 3 }, { pick: true, note: "「敵意がない、関わりたい」の合図です。" }),
  "tail-lash": s("tail", "横に大きく振る・打ちつける", "中", { annoyed: 2.5, angry: 0.5 }, { pick: true }),
  "tail-tip": s("tail", "先だけ小さく動かす", "弱", { annoyed: 0.7 }, { pick: true, note: "緊張や不快などで出ます。これだけでは決められません。" }),
  "tail-tucked": s("tail", "体の下に巻き込む・体にぴったり付ける", "中", { scared: 2.5 }, { pick: true }),
  "tail-puffed": s("tail", "毛が立って太くなっている", "弱", { scared: 2, angry: 2 }, { pick: true }),

  // ---- posture ----
  stretched: s("posture", "横向きや仰向けで足を伸ばしている", "中", { relaxed: 3 }, { pick: true }),
  crouched: s("posture", "うずくまって体を小さくしている", "強", { scared: 2.5, unwell: 1.5 }, { pick: true, pain: true }),
  arched: s("posture", "背中を弓なりにして毛を逆立てている", "中", { angry: 2.5, scared: 2 }, { pick: true }),
  frozen: s("posture", "固まって動かない", "中", { scared: 2, unwell: 1 }, { pick: true, pain: true, note: "「おとなしい」と誤解されやすいサインです。" }),
  "head-low": s("posture", "頭を肩より下げている", "強", { unwell: 2 }, { pick: true, pain: true }),
  hiding: s("posture", "隠れて出てこない", "強", { scared: 2, unwell: 1.5 }, { pick: true, pain: true }),

  // ---- action ----
  rubbing: s("action", "頭や体をこすりつけてくる", "強", { friendly: 3 }, { pick: true, note: "親しみの行動です。「もっとなでて」とは限りません。" }),
  kneading: s("action", "前足でふみふみ", "弱", { relaxed: 1.5, friendly: 1.5 }, { pick: true }),
  "belly-up": s("action", "ごろんと転がっておなかを見せる", "中", { friendly: 1.5, playful: 1, relaxed: 0.5 }, { pick: true, note: "おなかを触ってよい合図ではありません。" }),
  pounce: s("action", "おしりを振る・とびかかる", "弱", { playful: 3 }, { pick: true }),
  twitch: s("action", "背中の皮が波打つ・急に毛づくろいを始める", "中", { annoyed: 2 }, { pick: true }),
  limping: s("action", "足をかばう・ジャンプをためらう", "強", { unwell: 3 }, { pick: true, alert: "move" }),
  straining: s("action", "トイレで力む・何度も行くのに出ない", "強", { unwell: 3 }, { pick: true, alert: "urine" }),
  still: s("action", "じっとしている", "弱", {}, { auto: true }),

  // ---- breath ----
  "breath-ok": s("breath", "眠っているときの呼吸が1分30回未満", "強", {}, {}),
  "breath-fast": s("breath", "眠っているときの呼吸が1分30回以上", "強", { unwell: 2 }, { alert: "breath" }),

  // ---- scene: where and when, not a behaviour of the cat ----
  "scene-food": s("scene", "ごはんの時間・食器のそば", "中", { asking: 1.5 }, { auto: true, pick: true }),
  "scene-door": s("scene", "閉まったドアや窓の前", "中", { asking: 1.2 }, { pick: true }),
  "scene-petting": s("scene", "なでている最中", "中", { annoyed: 0.8, relaxed: 0.5 }, { pick: true }),
  "scene-play": s("scene", "遊んでいる最中", "中", { playful: 1.5 }, { pick: true }),
  "scene-prey": s("scene", "窓の外の鳥や虫を見ている", "弱", { playful: 1.5, curious: 1 }, { pick: true }),
  "scene-strange": s("scene", "病院・キャリー・知らない人や猫", "中", { scared: 1.5, angry: 0.5 }, { pick: true }),
};

/** The sign ids one voice event stands for. */
export function voiceSigns(event) {
  if (event.kind !== "meow") return [event.kind];
  const ids = [];
  // A call shorter than a quarter of a second has no shape worth naming.
  if (event.hz === null || event.duration < 0.25) ids.push("meow");
  else if (
    event.duration >= 0.9 &&
    (event.versusUsual !== null ? event.versusUsual <= -2 : event.hz < 420)
  )
    ids.push("meow-long-low");
  else if (event.shape === "falling") ids.push("meow-falling");
  else if (event.shape === "rising" && event.duration < 0.9)
    ids.push("meow-rising");
  else ids.push("meow");
  if (event.repeat >= 3) ids.push("meow-repeat");
  return ids;
}

const ALERTS = {
  breathing: {
    level: "now",
    title: "口を開けた呼吸は、すぐ受診の目安です",
    text: "口を開けて息をする、あえぐ、音を立てて息をするときは、家で様子を見ずに動物病院へ連絡してください。",
  },
  "mouth-check": {
    level: "check",
    title: "口を開けたままです",
    text: "鳴いたりあくびをしたりしているのでなければ、口を開けて息をしていないか確かめてください。口を開けた呼吸はすぐ受診の目安です。",
  },
  breath: {
    level: "soon",
    title: "眠っているときの呼吸が速めです",
    text: "ぐっすり眠っているときにもう一度数えてください。何度数えても1分30回以上なら、早めに動物病院で相談してください。",
  },
  urine: {
    level: "now",
    title: "おしっこが出ないのは、すぐ受診です",
    text: "トイレで力む、何度も行くのにほとんど出ないときは、尿道がつまっていることがあります。すぐ動物病院へ連絡してください。",
  },
  pain: {
    level: "today",
    title: "痛みのときに見られるサインが重なっています",
    text: "こわがっているときにも似た姿になりますが、落ち着ける場所でも続くなら、今日のうちに動物病院へ相談してください。ゴロゴロしていても、おとなしくしていても、痛みがないとは言えません。",
  },
  move: {
    level: "today",
    title: "歩き方やジャンプの変化は、痛みでよく見られます",
    text: "足をかばう、ジャンプをためらう、動きたがらない様子が続くときは、動物病院で相談してください。",
  },
  "pain-face": {
    level: "check",
    title: "耳が外に開き、目を細めています",
    text: "怒っているときにも同じ顔になります。落ち着いて休んでいるときにもこの顔つきが続くなら、痛みのサインのことがあります。",
  },
};

const NEGATIVE = Object.keys(STATES).filter((id) => !STATES[id].good);

/**
 * signs: [{ id, confidence 0..1, source "auto" | "pick", detail }]
 * Returns the reading: the state the signs point to (or none), how sure,
 * the signs for and against it, alerts, and what to do.
 */
export function read(signs) {
  const present = signs.filter((x) => SIGNS[x.id]);
  const has = (id) => present.some((x) => x.id === id);
  const totals = {};
  for (const id in STATES) totals[id] = { behaviour: 0, scene: 0, parts: new Set() };
  for (const sign of present) {
    const def = SIGNS[sign.id];
    for (const [state, weight] of Object.entries(def.means)) {
      const amount = weight * (sign.confidence ?? 1);
      if (def.part === "scene") totals[state].scene += amount;
      else {
        totals[state].behaviour += amount;
        totals[state].parts.add(def.part);
      }
    }
  }
  // The place and time say nothing about the cat by themselves: they can at
  // most double what its behaviour already shows.
  const score = (id) =>
    totals[id].behaviour + Math.min(totals[id].scene, totals[id].behaviour);
  const ranked = Object.keys(STATES).sort((a, b) => score(b) - score(a));
  let top = ranked[0];
  const worst = NEGATIVE.slice().sort((a, b) => score(b) - score(a))[0];
  // People and software miss discomfort far more often than they miss
  // contentment, so a clear negative reading wins a close call.
  if (STATES[top].good && score(worst) >= 2.5 && score(top) - score(worst) < 1.5)
    top = worst;
  const second = ranked.find((id) => id !== top);
  const total = score(top);
  const parts = totals[top].parts;

  let band = "none";
  if (total >= 1.5) {
    band =
      parts.size >= 2 && total >= 4 && total - score(second) >= 1
        ? "strong"
        : "maybe";
  }
  const state = band === "none" ? null : top;

  const describe = (sign) => ({
    id: sign.id,
    part: SIGNS[sign.id].part,
    label: SIGNS[sign.id].label,
    strength: SIGNS[sign.id].strength,
    note: SIGNS[sign.id].note || "",
    source: sign.source || "auto",
    detail: sign.detail || "",
  });
  const evidence = [];
  const other = [];
  for (const sign of present) {
    const def = SIGNS[sign.id];
    if (state && def.means[state]) evidence.push(describe(sign));
    else if (Object.keys(def.means).length) other.push(describe(sign));
  }

  // A second, unwelcome reading the person should not overlook.
  let caution = null;
  if (state && worst !== state && score(worst) >= 1.5 && STATES[state].good)
    caution = { state: worst, label: STATES[worst].label };

  // ---- alerts: independent of the reading above ----
  const alerts = [];
  const alert = (id) => {
    if (!alerts.some((a) => a.id === id)) alerts.push({ id, ...ALERTS[id] });
  };
  for (const sign of present) {
    const kind = SIGNS[sign.id].alert;
    if (kind) alert(kind);
  }
  const open = present.find((x) => x.id === "mouth-open");
  if (open?.long && !has("mouth-breathing")) alert("mouth-check");
  const painSigns = present.filter((x) => SIGNS[x.id].pain);
  const painParts = new Set(painSigns.map((x) => SIGNS[x.id].part));
  const loud = has("hiss") || has("growl") || has("yowl");
  if (
    !alerts.some((a) => a.id === "pain") &&
    ((painParts.size >= 3 && !loud) || (has("growl") && painParts.has("posture")))
  )
    alert("pain");
  else if (has("ears-side") && (has("eyes-soft") || has("eyes-closed")) && !loud && !alerts.some((a) => a.id === "pain"))
    alert("pain-face");
  const order = { now: 0, today: 1, soon: 2, check: 3 };
  alerts.sort((a, b) => order[a.level] - order[b.level]);

  // ---- the line the cat "says" ----
  let line = "";
  if (state) {
    const lines = STATES[state].lines;
    line = lines[0];
    if (state === "asking") {
      if (has("scene-food")) line = "ごはん、まだかな？";
      else if (has("scene-door")) line = "ここ、あけてほしいな。";
      else if (has("yowl")) line = "ねえ！ちゃんと聞いてよ！";
      else if (has("meow-repeat")) line = "ねえ、聞こえてる？";
      else if (has("meow-falling")) line = "ねえ、そばにいてよ。";
    } else if (state === "annoyed" && has("scene-petting"))
      line = "なでるのは、もうおしまい。";
    else if (state === "playful" && (has("chatter") || has("scene-prey")))
      line = lines[1];
    else if (state === "friendly" && (has("rubbing") || has("slow-blink")))
      line = lines[1];
    else if (state === "scared" && has("scene-strange")) line = lines[1];
    else if (state === "relaxed" && has("eyes-closed")) line = lines[1];
    else if (state === "curious" && !has("scene-prey") && has("eyes-wide"))
      line = lines[1];
  }

  const seen = new Set(present.map((x) => SIGNS[x.id].part));
  const missing = ["ears", "eyes", "tail", "posture", "voice"].filter(
    (part) => !seen.has(part),
  );

  return {
    state,
    band,
    label: state ? STATES[state].label : "",
    good: state ? STATES[state].good : null,
    line,
    evidence,
    other,
    caution,
    alerts,
    advice: state ? STATES[state].advice : [],
    missing,
    voiceOnly: state !== null && parts.size === 1 && parts.has("voice"),
  };
}
