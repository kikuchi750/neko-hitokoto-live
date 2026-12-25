// What a dog's signs mean. Everything here follows published research on dog
// behaviour (see licenses/THIRD-PARTY.txt for the sources).
import { PARTS, makeReader, sign as s } from "./read.js";

export { PARTS };

export const STATES = {
  relaxed: {
    label: "くつろいでいる",
    good: true,
    lines: ["ここ、落ち着くなあ。", "いまは、のんびりしたい気分。"],
    advice: [
      "そのまま見守るのがいちばんです。",
      "なでるなら、胸や肩を短く。手を止めて、犬がもっとと寄ってくるか確かめます。",
    ],
  },
  friendly: {
    label: "親しみ・うれしい",
    good: true,
    lines: ["会えてうれしい！", "そばにいたいな。"],
    advice: [
      "落ち着いた声であいさつを返します。",
      "なでるなら胸や肩を短く。手を止めて、犬がもっとと寄ってくるか確かめます。",
    ],
  },
  asking: {
    label: "なにかをお願いしている",
    good: true,
    lines: ["ねえ、こっち見て。", "ねえ、お願いがあるんだけど。"],
    advice: [
      "吠え声だけでは「ごはん」か「遊び」か「外に出たい」かは分かりません。時刻と場所を手がかりにします。",
      "水・トイレ・散歩・ごはん・遊びの順に確かめてみてください。",
      "急に鳴く回数が増えた、夜に鳴くようになったときは、体調も確認します。",
    ],
  },
  curious: {
    label: "気になるものがある・警戒している",
    good: true,
    lines: ["あれ、なんだろう？", "だれか来たよ！"],
    advice: [
      "視線の先に何があるか見てみます。",
      "体が固くなる、しっぽが高く硬くなる、うなるようになったら、対象から距離をとります。",
    ],
  },
  playful: {
    label: "遊びたい",
    good: true,
    lines: ["あそぼう！", "もっとやろう！"],
    advice: [
      "おもちゃで遊びます。手をかませる遊びは避けます。",
      "体が固くなる、しっぽを巻く、逃げようとするなど、どちらかが楽しめなくなったら休憩します。",
    ],
  },
  annoyed: {
    label: "落ち着かない・やめてほしい",
    good: false,
    lines: ["ちょっと、落ち着かないな。", "それ、もうやめてほしいな。"],
    advice: [
      "触っているなら手を止めて、少し離れます。抱きしめる・顔を近づけるのは避けます。",
      "犬が自分で離れられるようにします。このサインを無視すると、うなる・かむに進むことがあります。",
    ],
  },
  scared: {
    label: "不安・こわがっている",
    good: false,
    lines: ["こわいよ…近づかないで。", "ここ、落ち着かない…。"],
    advice: [
      "こわがっているものから距離をとります。無理に近づけません。",
      "追いつめない、上からのぞき込まない。逃げ場と隠れられる場所を残します。",
    ],
  },
  angry: {
    label: "威嚇・身を守ろうとしている",
    good: false,
    lines: ["それ以上、近づかないで！", "これは、わたさないよ！"],
    advice: [
      "動きを止めて、目をそらし、ゆっくり離れます。手を出しません。",
      "うなり声は大事な警告です。叱って止めさせるより、原因から距離をとります。くり返すときは、獣医師や行動の専門家に相談します。",
    ],
  },
  unwell: {
    label: "痛み・不調のサイン",
    good: false,
    lines: ["なんだか、つらいかも…。"],
    advice: [
      "無理に触らず、食欲・水を飲む量・トイレ・呼吸・歩き方を確かめます。",
      "サインが続くときは、今日のうちに動物病院へ相談してください。",
    ],
  },
};

// `pick: true` signs can be chosen by the person watching. `auto: true`
// signs are found by the app itself.
export const SIGNS = {
  // ---- voice ----
  bark: s("voice", "ワンと吠える", "中", { asking: 0.7, curious: 0.7 }, { auto: true, note: "吠え声だけでは理由は決まりません。場面と体のサインで見分けます。" }),
  "bark-fast-rough": s("voice", "低く荒い声で、たて続けに吠える", "強", { curious: 1.5, angry: 1.2 }, { auto: true, note: "知らない人や物音に向けた警戒の吠えで多い型です。人が聞き分けられる数少ない吠え方です。" }),
  "bark-clear-spaced": s("voice", "高めの澄んだ声で、間をあけて吠える", "中", { asking: 1.5, scared: 1 }, { auto: true, note: "ひとりにされたときに多い型です。遊びの吠えも高めなので、場面で見分けます。" }),
  growl: s("voice", "うなり声", "強", { angry: 2.5, playful: 0.8 }, { auto: true, pick: true, note: "「それ以上は嫌だ」の警告です。遊びの最中にも出ます。声だけでは人も聞き分けられないので、体が固いか、ゆるんでいるかで見ます。" }),
  whine: s("voice", "クンクン・キュンキュン鳴く", "中", { asking: 1.2, annoyed: 0.8, scared: 0.5 }, { auto: true, pick: true, note: "要求・不安・あいさつのどれでも出ます。場面と合わせて見ます。" }),
  howl: s("voice", "遠吠え", "弱", { asking: 0.5 }, { auto: true, pick: true, note: "ひとりのとき、サイレンなどの音につられたときに出ます。意味ははっきり分かっていません。" }),
  yelp: s("voice", "キャンと鋭く鳴く", "弱", { unwell: 2, scared: 1 }, { pick: true, pain: true, note: "急な痛みや驚きで出ます。" }),

  // ---- ears ----
  "ears-forward": s("ears", "前に向けている・持ち上げている", "中", { curious: 1.5, playful: 0.5, angry: 0.5 }, { pick: true, note: "垂れ耳の犬は、耳の付け根が前に動くかで見ます。" }),
  "ears-loose": s("ears", "力が抜けている（その子のふだんの位置）", "弱", { relaxed: 1 }, { pick: true }),
  "ears-back": s("ears", "後ろに引いている・頭にぴったり付けている", "強", { scared: 2, annoyed: 1, friendly: 0.5 }, { pick: true, note: "あいさつのときにも軽く後ろへ引きます。これだけでは外れも多いので、体としっぽで見分けます。" }),

  // ---- eyes ----
  "eyes-soft": s("eyes", "目を細めた、やわらかい目つき", "弱", { relaxed: 1, friendly: 1 }, { pick: true }),
  "whale-eye": s("eyes", "白目が見える（顔をそむけて横目で見る）", "弱", { scared: 1.5, annoyed: 1.5, angry: 0.5 }, { pick: true }),
  stare: s("eyes", "じっと見つめて動かない（硬い目つき）", "弱", { angry: 1.5, curious: 0.5 }, { pick: true }),
  "look-away": s("eyes", "目をそらす・顔をそむける", "中", { annoyed: 1.2, scared: 0.5 }, { pick: true }),

  // ---- mouth ----
  "mouth-open": s("mouth", "口を開けている", "弱", { relaxed: 0.7, playful: 0.5 }, { auto: true, note: "暑いとき・運動のあとのハアハアは体温の調節です。涼しい場所で休んでいるのに続くときは、不安や痛みのこともあります。" }),
  "lip-lick": s("mouth", "鼻や口をぺろっとなめる（食べ物がないとき）", "中", { annoyed: 1, scared: 0.5 }, { pick: true, note: "期待しているときにも増えます。これだけでは決められません。" }),
  yawn: s("mouth", "あくび（眠くない場面で）", "弱", { annoyed: 1, scared: 0.5 }, { pick: true, note: "眠いときにも出ます。ほかのサインと重なるかで見ます。" }),
  "mouth-tight": s("mouth", "口をきつく閉じる・口角を後ろに引く", "弱", { scared: 1, annoyed: 1 }, { pick: true }),
  teeth: s("mouth", "唇をめくって歯を見せる", "中", { angry: 2.5 }, { pick: true }),
  "pant-rest": s("mouth", "涼しい場所で休んでいるのに、ハアハアが止まらない", "中", { unwell: 1.5, scared: 1, annoyed: 0.5 }, { pick: true, pain: true, alert: "pant" }),
  "heat-pant": s("mouth", "暑い中や運動のあと、激しいハアハアが止まらない・ふらつく", "強", { unwell: 3 }, { pick: true, alert: "heat" }),
  "breathing-hard": s("mouth", "息が苦しそう（首を伸ばす・おなかで息をする・舌が紫や白っぽい）", "強", { unwell: 3 }, { pick: true, alert: "breathing" }),

  // ---- tail ----
  "tail-wag-loose": s("tail", "ゆったり大きく振る・腰ごと振る", "中", { friendly: 2.5, playful: 0.5 }, { pick: true }),
  "tail-loose": s("tail", "力が抜けて自然に下がっている", "弱", { relaxed: 1.5 }, { pick: true }),
  "tail-high-stiff": s("tail", "高く上げて硬い・小刻みに速く振る", "弱", { angry: 1.5, curious: 1.5 }, { pick: true, note: "しっぽを振っていても、うれしいとは限りません。高く硬い振り方は強い緊張です。" }),
  "tail-low-wag": s("tail", "低い位置で小さく振る", "中", { scared: 1.2, annoyed: 1 }, { pick: true, note: "低い位置で振るのは、不安やなだめのことがあります。" }),
  "tail-tucked": s("tail", "低く下げる・後ろ足の間に巻き込む", "強", { scared: 3 }, { pick: true, note: "巻き尾や短い尾の犬では、ふだんの位置との違いで見ます。" }),

  // ---- posture ----
  // The `auto` postures are named from the joints of the body (posture.js).
  // Lying, sitting and standing say little by themselves: they are shown as
  // what was seen. The play bow is the one posture with a clear meaning.
  stretched: s("posture", "横向きや仰向けで、力を抜いて寝ている", "中", { relaxed: 3 }, { pick: true }),
  "play-bow": s("posture", "前足を伸ばして胸を下げ、おしりを上げる（遊びの誘い）", "強", { playful: 3 }, { auto: true, pick: true, note: "同じ形のまま動かない、くり返すときは、おなかの痛みのことがあります。" }),
  resting: s("posture", "あごをつけて伏せている・丸くなっている", "弱", { relaxed: 1 }, { auto: true, note: "休んでいる姿勢です。" }),
  down: s("posture", "伏せて、頭を上げている", "弱", {}, { auto: true }),
  sitting: s("posture", "座っている", "弱", {}, { auto: true }),
  upright: s("posture", "立っている・動いている", "弱", {}, { auto: true }),
  "leaning-forward": s("posture", "体を前に乗り出して固い・背中の毛が立つ", "弱", { angry: 2, curious: 1 }, { pick: true, note: "毛が立つのは強い興奮のしるしで、怒りとは限りません。" }),
  crouched: s("posture", "体を低くする・縮こまる", "強", { scared: 2.5, unwell: 1 }, { pick: true, pain: true }),
  frozen: s("posture", "固まって動かない", "中", { scared: 2, angry: 1, unwell: 0.5 }, { pick: true, note: "かむ直前にも固まります。「おとなしい」と誤解されやすいサインです。" }),
  hunched: s("posture", "背中を丸める・おなかをかばう", "中", { unwell: 2.5 }, { pick: true, pain: true }),
  prayer: s("posture", "胸を床につけ、おしりを上げたまま動かない（祈りの姿勢）", "中", { unwell: 3 }, { pick: true, pain: true, alert: "belly" }),
  hiding: s("posture", "隠れる・逃げようとする", "強", { scared: 2.5, unwell: 0.5 }, { pick: true }),

  // ---- action ----
  wiggle: s("action", "体をくねらせて寄ってくる", "中", { friendly: 3 }, { pick: true }),
  lean: s("action", "体を寄せる・もたれる", "弱", { friendly: 1.5, asking: 0.5 }, { pick: true }),
  pawing: s("action", "前足でちょんちょん触る・鼻でつつく", "弱", { asking: 2 }, { pick: true }),
  "bring-toy": s("action", "おもちゃを持ってくる", "弱", { playful: 2, asking: 1 }, { pick: true }),
  "belly-up": s("action", "ごろんと転がっておなかを見せる", "中", { playful: 1.5, friendly: 0.5, scared: 0.5 }, { pick: true, note: "遊びの最中なら遊びの動きです。「服従」や「なでて」の合図とは限りません。" }),
  "paw-lift": s("action", "前足を片方上げる", "中", { annoyed: 1, curious: 0.5 }, { pick: true, note: "猟犬のしぐさや、足の痛みでも上げます。" }),
  pacing: s("action", "落ち着きなく歩き回る・横になれない", "中", { scared: 1.5, unwell: 1.5 }, { pick: true, pain: true }),
  trembling: s("action", "震えている（寒くないのに）", "弱", { scared: 2, unwell: 1.5 }, { pick: true, pain: true }),
  licking: s("action", "体の同じ場所をしきりになめる・触られるのを嫌がる", "強", { unwell: 2 }, { pick: true, pain: true }),
  limping: s("action", "足をかばう・立ち上がりや階段をためらう", "強", { unwell: 3 }, { pick: true, alert: "move" }),
  retching: s("action", "吐こうとするのに何も出ない・おなかがふくれている", "強", { unwell: 3 }, { pick: true, alert: "bloat" }),
  straining: s("action", "おしっこが出ない・何度も力む", "強", { unwell: 3 }, { pick: true, alert: "urine" }),
  still: s("action", "じっとしている", "弱", {}, { auto: true }),

  // ---- breath ----
  "breath-ok": s("breath", "眠っているときの呼吸が1分30回未満", "強", {}, {}),
  "breath-fast": s("breath", "眠っているときの呼吸が1分30回以上", "強", { unwell: 2 }, { alert: "breath" }),

  // ---- scene: where and when, not a behaviour of the dog ----
  "scene-food": s("scene", "ごはんの時間・食器のそば", "中", { asking: 1.5 }, { auto: true, pick: true }),
  "scene-door": s("scene", "玄関やドアの前・リードを見た", "中", { asking: 1.2, playful: 0.5 }, { pick: true }),
  "scene-greeting": s("scene", "家族が帰ってきた", "中", { friendly: 1.5 }, { pick: true }),
  "scene-play": s("scene", "遊んでいる最中", "中", { playful: 1.5 }, { pick: true }),
  "scene-petting": s("scene", "なでている・抱いている最中", "中", { annoyed: 0.8, relaxed: 0.5 }, { pick: true }),
  "scene-guard": s("scene", "食べ物やおもちゃ、寝場所に近づかれた", "中", { angry: 1.5 }, { pick: true }),
  "scene-stranger": s("scene", "知らない人や犬・チャイム・物音", "中", { curious: 1, scared: 1, angry: 0.5 }, { pick: true }),
  "scene-alone": s("scene", "ひとりにされた・留守番の前後", "中", { scared: 1.5, asking: 0.5 }, { pick: true }),
  "scene-scary": s("scene", "病院・雷や花火・苦手な場所", "中", { scared: 1.5 }, { pick: true }),
};

// What the app may ask the person, one question at a time (ask.js picks the
// one whose answer would change the reading most). Each answer is a sign.
// `when`: only asked while one of these signs holds; `unless`: not asked
// while the app reads that part itself.
export const QUESTIONS = [
  {
    id: "tail",
    text: "しっぽは、どうしていますか？",
    options: [["tail-wag-loose", "ゆったり大きく振る"], ["tail-high-stiff", "高く上げて硬い"], ["tail-tucked", "足の間に巻いている"], ["tail-loose", "自然に下がっている"]],
  },
  {
    id: "ears",
    text: "耳は、どうしていますか？",
    options: [["ears-forward", "前に向けている"], ["ears-loose", "力が抜けている"], ["ears-back", "後ろに引いている"]],
  },
  {
    id: "body",
    unless: ["play-bow", "resting"],
    text: "体のようすは、どれに近いですか？",
    options: [["play-bow", "おしりを高く上げる"], ["stretched", "力を抜いて寝ている"], ["crouched", "低く縮こまっている"], ["leaning-forward", "前のめりで固い"]],
  },
  {
    id: "small",
    text: "こんなしぐさは、ありますか？",
    options: [["lip-lick", "鼻や口をなめる"], ["yawn", "あくびをする"], ["look-away", "目や顔をそらす"], ["whale-eye", "白目が見える"]],
  },
  {
    id: "scene",
    text: "いま、どんな場面ですか？",
    options: [["scene-greeting", "家族が帰ってきた"], ["scene-play", "遊んでいる"], ["scene-petting", "なでている・抱っこ"], ["scene-stranger", "知らない人や物音"]],
  },
];

// How the barks of one bout are named. Barks at a stranger come in fast runs
// of rough, low barks; barks of a dog left alone are clearer, higher and
// further apart (Yin & McCowan 2004; Pongrácz et al. 2005, 2006). The papers
// give no cut-off values, so these limits are this app's own, set on public
// recordings; the two kinds overlap, and a reading from barks alone stays a
// "maybe".
export const BARK = {
  fast: 0.5, // seconds from one bark to the next, at most
  spaced: 0.8, // at least
  rough: 0.35, // share of a bark with a clear pitch, at most
  clear: 0.5, // at least
};

/** The sign ids one voice event stands for. */
export function voiceSigns(event) {
  if (event.kind !== "bark") return [event.kind];
  const { count, interval, tonal } = event;
  if (count >= 3 && interval !== null && interval <= BARK.fast && tonal <= BARK.rough)
    return ["bark-fast-rough"];
  if (count >= 2 && interval >= BARK.spaced && tonal >= BARK.clear)
    return ["bark-clear-spaced"];
  return ["bark"];
}

const ALERTS = {
  breathing: {
    level: "now",
    title: "息が苦しそうなときは、すぐ受診の目安です",
    text: "首を伸ばして息をする、おなかを大きく動かして息をする、舌や歯ぐきが紫や白っぽいときは、家で様子を見ずに動物病院へ連絡してください。",
  },
  heat: {
    level: "now",
    title: "熱中症のおそれがあります",
    text: "すぐに涼しい場所へ移し、水で体をぬらして風を当てて冷やしながら、動物病院へ連絡してください。元気そうに戻っても受診してください。",
  },
  bloat: {
    level: "now",
    title: "吐こうとして出ないのは、すぐ受診です",
    text: "吐こうとするのに何も出ない、おなかがふくれる、落ち着かないときは、胃がねじれていることがあります（胃拡張・胃捻転）。数時間で命にかかわるので、すぐ動物病院へ連絡してください。",
  },
  urine: {
    level: "now",
    title: "おしっこが出ないのは、すぐ受診です",
    text: "何度も力むのにほとんど出ないときは、尿の通り道がつまっていることがあります。すぐ動物病院へ連絡してください。",
  },
  belly: {
    level: "today",
    title: "「祈りの姿勢」は、おなかの痛みで見られます",
    text: "遊びの誘いと形は似ていますが、楽しそうでなく、そのまま動かない・くり返すときは、今日のうちに動物病院へ相談してください。吐く、食べないが重なるときは急ぎます。",
  },
  pant: {
    level: "today",
    title: "休んでいるときのハアハアが続いています",
    text: "暑さや運動のあとでないのに続くときは、痛み・不安・心臓や呼吸の病気のことがあります。今日のうちに動物病院へ相談してください。息が苦しそうなら、すぐ連絡します。",
  },
  pain: {
    level: "today",
    title: "痛みのときに見られるサインが重なっています",
    text: "こわがっているときにも似た姿になりますが、落ち着ける場所でも続くなら、今日のうちに動物病院へ相談してください。しっぽを振っていても、食べていても、痛みがないとは言えません。",
  },
  move: {
    level: "today",
    title: "歩き方の変化は、痛みでよく見られます",
    text: "足をかばう、立ち上がりや階段をためらう、散歩に行きたがらない様子が続くときは、動物病院で相談してください。",
  },
  breath: {
    level: "soon",
    title: "眠っているときの呼吸が速めです",
    text: "ぐっすり眠っているときにもう一度数えてください。何度数えても1分30回以上なら、早めに動物病院で相談してください。",
  },
  "pant-check": {
    level: "check",
    title: "じっとしたまま、口を開けて息をしています",
    text: "暑いときや運動のあとなら、体温を下げるふつうの呼吸です。涼しい場所で休んでいるのに長く続く、息が苦しそうなときは、動物病院へ相談してください。",
  },
};

/** The line the dog "says" for a state, given which signs are present. */
function line(state, has, lines) {
  let line = lines[0];
  if (state === "asking") {
    if (has("scene-food")) line = "ごはん、まだかな？";
    else if (has("scene-door")) line = "おさんぽ、行きたいな。";
    else if (has("scene-alone")) line = "ひとりにしないで。";
    else if (has("whine")) line = lines[1];
  } else if (state === "annoyed" && has("scene-petting")) line = lines[1];
  else if (state === "playful" && (has("scene-play") || has("growl"))) line = lines[1];
  else if (state === "friendly" && (has("lean") || has("eyes-soft"))) line = lines[1];
  else if (state === "curious" && (has("scene-stranger") || has("bark-fast-rough")))
    line = lines[1];
  else if (state === "scared" && has("scene-alone")) line = "ひとりは、いやだよ…。";
  else if (state === "scared" && has("scene-scary")) line = lines[1];
  else if (state === "angry" && has("scene-guard")) line = lines[1];
  else if (state === "relaxed" && has("stretched")) line = lines[1];
  return line;
}

export const read = makeReader({
  STATES,
  SIGNS,
  ALERTS,
  loud: ["growl", "teeth"],
  // A dog's pain shows less in the face than a cat's: two kinds of pain
  // signs together are already worth a call to the vet.
  painParts: 2,
  missing: ["tail", "posture", "ears", "voice"],
  line,
  extra({ present, has, alert, alerts }) {
    const open = present.find((x) => x.id === "mouth-open");
    if (open?.long && !alerts.some((a) => ["pant", "heat", "breathing"].includes(a.id)))
      alert("pant-check");
  },
});
