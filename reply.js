// What the person can do in answer to the animal, and what the animal did
// next. The replies follow published studies of how cats and dogs take what
// people do (see licenses/THIRD-PARTY.txt); `grade` is how well each one is
// supported, in the same three steps as the signs. The app never plays a
// sound to the animal: the person answers, the app watches.

export const GRADES = {
  強: "複数の研究で確かめられています",
  中: "一部の研究で確かめられています",
  弱: "専門団体の助言や、小さな研究によります",
};

// `watch`: seconds the reaction is watched. Faces, ears and voices answer
// within about ten seconds; coming closer takes a cat half a minute.
// `speech`: the watch starts when the person's voice is heard.
// `for`: the readings a reply fits, best first; `open`: also offered before anything is read.
export const REPLIES = {
  cat: [
    {
      id: "offer-hand",
      label: "手をそっと差し出して、待つ",
      grade: "中",
      how: [
        "猫より低い位置に、指先をそっと差し出します。",
        "近づくかどうかは、猫に任せます。追わない、抱き上げない。",
      ],
      basis: "手を差し出して猫に選ばせると、すり寄りが増え、いやがるサインが減りました（保護施設の猫100頭の実験）。",
      watch: 30,
      open: true,
      for: ["friendly", "curious", "relaxed", "asking"],
    },
    {
      id: "slow-blink",
      label: "ゆっくりまばたきを返す",
      grade: "中",
      how: [
        "目が合ったら、目を細めて、半秒より長く閉じてから開きます。",
        "数回くり返します。じっと見つめ続けません。",
      ],
      basis: "人がゆっくりまばたきをすると、猫が目を細める回数が増えました（18頭ずつ、3つの実験）。",
      watch: 12,
      open: true,
      for: ["friendly", "relaxed", "curious"],
    },
    {
      id: "call-name",
      label: "名前を1回、呼ぶ",
      grade: "強",
      how: [
        "いつもの声で、名前を1回だけ呼びます。",
        "耳や頭が動けば、聞こえています。鳴いて返す猫は1割もいません。",
      ],
      basis: "猫は自分の名前を聞き分けます。反応の多くは、耳と頭の小さな動きでした（4つの実験）。",
      watch: 10,
      speech: true,
      open: true,
      for: ["asking", "curious", "relaxed", "friendly"],
    },
    {
      id: "pet-pause",
      label: "ほおやあごを少しなでて、手を止める",
      grade: "中",
      how: [
        "耳の付け根・ほお・あごの下を、3〜5秒なでます。",
        "手を止めて、猫がもっとと寄ってくるかを見ます。寄ってこなければ、おしまいです。",
        "しっぽの付け根とおなかは避けます。",
      ],
      basis: "なでる途中で手を止めて猫に選ばせる接し方で、いやがるサインが減りました（同じ100頭の実験）。",
      watch: 20,
      for: ["friendly", "relaxed"],
    },
    {
      id: "play",
      label: "おもちゃで遊びに誘う",
      grade: "弱",
      how: [
        "手ではなく、おもちゃを使います。",
        "耳が横に倒れる、しっぽを強く振るようになったら、やめます。",
      ],
      basis: "遊びが猫と人の両方から始まる家では、関係がよいという調査があります（原因と結果は分かっていません）。",
      watch: 30,
      for: ["playful", "asking", "curious"],
    },
  ],
  dog: [
    {
      id: "call-name",
      label: "目を合わせて、名前を呼ぶ",
      grade: "強",
      how: [
        "短く目を合わせて、いつもの明るい声で名前を1回呼びます。",
        "見つめ続けません。",
      ],
      basis: "目を合わせて呼びかけると、犬の注意がこちらに向きます（視線を追う実験など）。",
      watch: 10,
      speech: true,
      open: true,
      for: ["asking", "curious", "relaxed", "friendly", "playful"],
    },
    {
      id: "invite",
      label: "しゃがんで呼び、来るのを待つ",
      grade: "弱",
      how: [
        "横向きにしゃがんで、足を軽くたたいて呼びます。",
        "来たら、近い側の胸や肩を3回ほどなでて、手を止めます。もっとと寄ってくれば続けます。",
        "頭の上から手を出さない、抱きしめない。",
      ],
      basis: "専門団体がすすめる手順です。犬はほめ言葉だけより、なでられるほうを選び、頭まわりより胸や肩を好みました。",
      watch: 30,
      open: true,
      for: ["friendly", "relaxed", "asking"],
    },
    {
      id: "dog-talk",
      label: "犬に話す声で、話しかける",
      grade: "中",
      how: [
        "高めの明るい声で、「おさんぽ」「いいこ」など、犬向けの言葉をかけます。",
        "言葉と声の調子をそろえます。",
      ],
      basis: "犬向けの話し方と言葉がそろうと、犬は話し手を長く見て、そばにいました（成犬での実験。録音だけでは差が出ていません）。",
      watch: 15,
      speech: true,
      open: true,
      for: ["friendly", "asking", "curious", "relaxed"],
    },
    {
      id: "play",
      label: "しぐさで、遊びに誘う",
      grade: "中",
      how: [
        "おじぎのように上体を下げる、さっと駆け出すしぐさで誘います。明るい声を添えます。",
        "犬の体が固くなる、しっぽを巻く、逃げようとするときは、やめます。",
      ],
      basis: "人のおじぎや駆け出すしぐさで、犬の遊びが増えました（ラブラドール20頭の実験）。",
      watch: 20,
      for: ["playful", "friendly", "asking"],
    },
  ],
};

// Doing nothing for the same time: what the other replies are compared with.
export const WAIT = {
  id: "wait",
  label: "なにもせず、見守る",
  grade: "",
  how: ["比べるための回です。なにもせずに、同じ時間だけ見ます。"],
  // By animal: what it does anyway, without being answered.
  basis: {
    cat: "猫は何もしなくても1分に5回ほど目を細めます。返したときと比べて、はじめて反応かどうかが分かります。",
    dog: "犬は何もしなくても、人のほうを見たり近づいたりします。返したときと比べて、はじめて反応かどうかが分かります。",
  },
  watch: 20,
};

/** One reply by its id (or null). */
export const replyById = (pet, id) =>
  id === "wait" ? WAIT : REPLIES[pet].find((r) => r.id === id) || null;

/**
 * What to offer now.
 * book: { STATES, SIGNS }; reading: the book's reading; signs: what holds now;
 * asleep: the animal seems to sleep; tried: { replyId: times }.
 * Returns { stop, rest, replies, because }:
 *   stop     the only right answer is to back off (a text), no reply is offered
 *   rest     the animal is sleeping (a text), no reply is offered
 *   because  with `stop`: the ids of the signs that call for it
 */
export function suggest(pet, book, reading, signs, asleep = false, tried = {}) {
  const negative = reading.state && !book.STATES[reading.state].good;
  const warning = signs.filter((x) => {
    const sign = book.SIGNS[x.id];
    if (!sign) return false;
    const m = sign.means;
    return sign.alert || m.angry >= 2 || m.scared >= 2 || m.annoyed >= 2 || m.unwell >= 2;
  });
  // What speaks for unease, also where it is the second reading behind a
  // pleasant one: shown with the advice to back off.
  const uneasy = signs.filter((x) => {
    const sign = book.SIGNS[x.id];
    return sign && (sign.alert || Object.entries(sign.means).some(([state, w]) => !book.STATES[state].good && w >= 1));
  });
  const because = [...new Set(uneasy.map((x) => x.id))];
  if (reading.alerts.length || reading.state === "unwell")
    return { stop: "返し方より先に、体調を確かめましょう。", rest: null, replies: [], because };
  if (negative || warning.length || reading.caution)
    return { stop: "いまは、離れて静かに待ちましょう。", rest: null, replies: [], because };
  if (asleep)
    return { stop: null, rest: "眠っているようです。起こさずに見守りましょう。", replies: [] };
  const fits = REPLIES[pet].filter((r) => (reading.state ? r.for.includes(reading.state) : r.open));
  // The same reply is not offered every time: among those that fit, the ones
  // tried less often come first (a reply that "works" would otherwise be the
  // only one ever tried). Among those, the one made for this reading leads:
  // `for` lists the readings a reply fits, best first.
  const order = (r) => Math.floor((tried[r.id] || 0) / 3);
  const fit = (r) => (reading.state ? r.for.indexOf(reading.state) : 0);
  return {
    stop: null,
    rest: null,
    replies: [...fits].sort((a, b) => order(a) - order(b) || fit(a) - fit(b)),
  };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[sorted.length >> 1] : null;
};
const share = (list, test) => (list.length ? list.filter(test).length / list.length : 0);

export const OUTCOMES = {
  stop: "いまは、離れて静かに待ちましょう。",
  away: "今日はここまでにしましょう。追わないことが、いちばん確かな返し方です。",
  toward: "続けるときも、いやがるサインが出たら、そこでおしまいにします。",
  none: "大きな動きはありませんでした。聞こえていても動かないことは、よくあります。",
  unseen: "よく見えませんでした。画面に入るようにして、もう一度試せます。",
};
// The same after a turn of doing nothing, where nothing was answered.
const IDLE = {
  away: "離れていきました。追わずに、そのままにします。",
  toward: "なにもしなくても、こちらを見たり、鳴いたり、近づいたりします。返したときと比べる材料になります。",
  none: "大きな動きはありませんでした。返したときと比べる材料になります。",
};

/**
 * Watches what the animal does after a reply.
 *
 * Observations, one every few hundred ms:
 *   { t, seen, size, facing, ear, narrow, call, warn }
 *   seen    exactly one animal is in the picture
 *   size    how large it is in the picture (root of its box area, 0..1)
 *   facing  its head points at the camera (true / false / null: not known)
 *   ear     cats: how far the ears lean outward, degrees (null: not known)
 *   narrow  cats: the eyes are narrowed or closed (null: not known)
 *   call    the animal's own voice in this moment (a name, or null)
 *   warn    a growl or a hiss in this moment (a name, or null)
 */
export class Watch {
  /** t: the moment the person said "now"; before: observations up to then. */
  constructor(reply, t, before = []) {
    this.reply = reply;
    this.before = before.filter((o) => o.t > t - 10000);
    this.after = [];
    this.start = t;
    // A reply that is spoken is timed from the voice, not from the tap.
    this.listening = !!reply.speech;
    this.unheard = false;
  }

  /** The person's voice was heard. */
  speech(t) {
    if (!this.listening) return;
    this.listening = false;
    this.start = t;
  }

  add(o) {
    if (this.listening && o.t - this.start > 6000) {
      // No voice heard: watch anyway, from here.
      this.listening = false;
      this.unheard = true;
      this.start = o.t;
    }
    if (this.listening) this.before.push(o);
    else this.after.push(o);
  }

  /** Seconds still to watch. */
  left(t) {
    return this.listening ? this.reply.watch : Math.max(0, this.reply.watch - (t - this.start) / 1000);
  }

  /**
   * What happened: { kind, facts: [{ id, text }], note }.
   * kind: "stop" (a warning), "away", "toward", "none" or "unseen".
   */
  result() {
    const before = this.before.filter((o) => o.seen);
    const after = this.after.filter((o) => o.seen);
    // Eyes and voice in the first half second are reflexes to the sound or
    // the movement itself, not an answer.
    const settled = after.filter((o) => o.t - this.start > 500);
    const facts = [];
    const say = (id, text, kind) => facts.push({ id, text, kind });

    const warn = this.after.find((o) => o.warn);
    if (warn) say("warned", warn.warn === "hiss" ? "シャーと言いました" : "うなりました", "stop");

    const seenShare = share(this.after, (o) => o.seen);
    const sizeBefore = median(before.map((o) => o.size).filter(Number.isFinite));
    const late = after.slice(-Math.max(3, Math.ceil(after.length * 0.4)));
    const sizeAfter = median(late.map((o) => o.size).filter(Number.isFinite));
    const tail = this.after.slice(-6);
    const gone = this.after.length >= 8 && before.length >= 3 && tail.every((o) => !o.seen);
    if (gone && sizeBefore && sizeAfter && sizeAfter < sizeBefore * 0.9)
      say("left", "離れて、画面から見えなくなりました", "away");
    else if (sizeBefore && sizeAfter && after.length >= 5) {
      if (sizeAfter >= sizeBefore * 1.2) say("closer", "近づいてきました", "toward");
      else if (sizeAfter <= sizeBefore * 0.8) say("further", "離れました", "away");
    }

    const known = (list) => list.filter((o) => o.facing !== null && o.facing !== undefined);
    const fb = known(before);
    const fa = known(after);
    if (fb.length >= 3 && fa.length >= 4) {
      const was = share(fb, (o) => o.facing);
      const is = share(fa, (o) => o.facing);
      if (was < 0.34 && is >= 0.6) say("turned", "顔がこちらを向きました", "toward");
      else if (was >= 0.66 && is < 0.3) say("looked-away", "顔をそむけました", "away");
    }

    const earBefore = median(before.map((o) => o.ear).filter(Number.isFinite));
    const ears = after.map((o) => o.ear).filter(Number.isFinite);
    if (earBefore !== null && ears.length >= 3) {
      const now = median(ears);
      if (now - earBefore >= 12) say("ears-out", "耳が外へ回りました", "away");
      else if (earBefore - now >= 12) say("ears-front", "耳が前を向きました", "toward");
      else if (ears.some((e) => Math.abs(e - earBefore) >= 12)) say("ears-moved", "耳が動きました", "toward");
    }

    const nb = before.filter((o) => o.narrow !== null && o.narrow !== undefined);
    const na = settled.filter((o) => o.narrow !== null && o.narrow !== undefined);
    if (nb.length >= 3 && na.length >= 4 && share(na, (o) => o.narrow) >= share(nb, (o) => o.narrow) + 0.25)
      say("narrowed", "目を細めました", "toward");

    const call = settled.find((o) => o.call);
    // Where nothing was said to it, a call is a call, not an answer.
    if (call && !warn) say("called", this.reply.id === "wait" ? "鳴きました" : "声で返しました", "toward");

    let kind = "none";
    if (facts.some((f) => f.kind === "stop")) kind = "stop";
    else if (facts.some((f) => f.kind === "away")) kind = "away";
    else if (facts.some((f) => f.kind === "toward")) kind = "toward";
    else if (this.after.length < 5 || seenShare < 0.4) kind = "unseen";
    const note = (this.reply.id === "wait" && IDLE[kind]) || OUTCOMES[kind];
    return { kind, facts, note, unheard: this.unheard };
  }
}

// What the person can say they saw, and what it counts as when the app could
// not see the animal itself. Observed facts only: no "it liked it".
export const SAID = {
  closer: { label: "近づいてきた", counts: "toward" },
  stayed: { label: "その場にいた", counts: "none" },
  left: { label: "離れた", counts: "away" },
  unsure: { label: "見ていなかった", counts: null },
};

/**
 * How often each reply was tried and how it went:
 * { id: { tried, toward, away, none } }. What the app saw counts; where it
 * saw nothing, what the person says they saw counts instead.
 */
export function tally(entries) {
  const out = {};
  for (const e of entries) {
    if (e.kind !== "exchange") continue;
    const result = e.result === "unseen" ? SAID[e.said]?.counts : e.result;
    if (!result) continue;
    const row = (out[e.reply] ??= { tried: 0, toward: 0, away: 0, none: 0 });
    row.tried++;
    row[result === "stop" ? "away" : result]++;
  }
  return out;
}

// Replies and doing nothing each have to be tried this often before the app
// says anything about what works for this animal. A handful of tries proves
// nothing: owners rate their animals as better off even on a dummy treatment.
export const ENOUGH = 10;

/** A sentence comparing a reply with doing nothing, or how many tries are still needed. */
export function compare(counts, id) {
  const mine = counts[id] || { tried: 0, toward: 0 };
  const idle = counts.wait || { tried: 0, toward: 0 };
  const missing = Math.max(0, ENOUGH - mine.tried);
  const missingIdle = Math.max(0, ENOUGH - idle.tried);
  if (missing || missingIdle) {
    const need = [];
    if (missing) need.push(`この返し方をあと${missing}回`);
    if (missingIdle) need.push(`「なにもせず見守る」をあと${missingIdle}回`);
    return { known: false, text: `まだ分かりません（${need.join("、")}）` };
  }
  return {
    known: true,
    text: `返したとき ${mine.tried}回中${mine.toward}回、なにもしないとき ${idle.tried}回中${idle.toward}回、こちらへの反応がありました`,
  };
}
