// The two animals the app can read. Each entry says how the animal is found
// and measured, how its voice events become signs, and the words the screen
// uses for it.
import { DogVoice } from "./bark.js";
import * as cat from "./cat.js";
import * as dog from "./dog.js";
import { DogFaceTrack, measure as measureDog } from "./dogface.js";
import { FaceTrack, measure as measureCat } from "./expression.js";
import catPosture from "./posture-cat.js";
import dogPosture from "./posture-dog.js";
import { VoiceAnalyzer } from "./voice.js";

const hz = (value) => `約${Math.round(value / 10) * 10}Hz`;

function describeCall(event) {
  if (event.hz === null) return "";
  const words = [`${event.duration.toFixed(1)}秒`, hz(event.hz)];
  if (event.versusUsual !== null && Math.abs(event.versusUsual) >= 2)
    words.push(event.versusUsual > 0 ? "いつもより高い" : "いつもより低い");
  return words.join("・");
}

function describeBarks(event) {
  const words = [`${event.count}回`];
  if (event.interval !== null) words.push(`${event.interval.toFixed(1)}秒おき`);
  if (event.count >= 2 || event.hz)
    words.push(
      event.tonal >= dog.BARK.clear ? "澄んだ声" : event.tonal <= dog.BARK.rough ? "荒い声" : "中間の声",
    );
  if (event.hz) words.push(hz(event.hz));
  return words.join("・");
}

export const PETS = {
  cat: {
    id: "cat",
    brand: "ねこのひとこと",
    book: cat,
    // The postures the body network's joints are sorted into, the sign each
    // one stands for, and how sure the sorting must be before it is said
    // (measured on photographs: tests/eval/posture.mjs).
    posture: {
      model: catPosture,
      names: {
        lying: { id: "stretched", least: 0.7 },
        // Curled up is the posture most often mistaken (for lying stretched
        // out), so it has to be surer before it is said.
        curled: { id: "curled", least: 0.8 },
        low: { id: "low", least: 0.7 },
        sitting: { id: "sitting", least: 0.7 },
        upright: { id: "upright", least: 0.7 },
      },
    },
    face: {
      points: "models/face-points.tflite",
      count: 48,
      // The square around the face, in eye distances from the eyes the body
      // network found (tests/eval/face.mjs).
      fit: { up: 0.31, side: 3.3 },
      measure: measureCat,
      Track: FaceTrack,
      // What a trusted measurement adds to how this cat usually looks. Closed
      // eyes (asleep, blinking) are left out: the usual is of a cat awake.
      usual: (m) => ({ ear: m.ear, eye: m.eye >= 0.15 ? m.eye : null }),
      // Ears, eyes, lips and chin: the points the reading is made from.
      shown: [22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 4, 5, 38, 3, 8, 9, 39, 1, 17, 0, 46, 47],
      // A mouth held open while the cat is not calling is worth a look.
      longMouth: 5000,
    },
    Voice: VoiceAnalyzer,
    // What is learned about how this one cat usually measures, for the record.
    usual: [
      { name: "ear", label: "耳の傾き", text: (v) => `ふだんは外向きに約${Math.round(v)}度。耳の読み取りの基準に使います。` },
      { name: "eye", label: "目の開き", text: (v) => `ふだんは目の幅の約${Math.round(v * 100)}%。目を細めたかどうかの基準に使います。` },
      { name: "pitch", label: "鳴き声の高さ", text: (v) => `ふだんは${hz(v)}。「いつもより高い・低い」の基準に使います。` },
    ],
    /** One voice event -> what goes on the board. */
    heard(event) {
      const meow = event.kind === "meow";
      return {
        group: meow ? "meow" : null,
        ids: cat.voiceSigns(event),
        detail: meow ? describeCall(event) : "",
        life: { meow: 9000, purr: 13000 }[event.kind] || 10000,
        calling: event.kind !== "purr",
      };
    },
    text: {
      searching: "猫を探しています",
      empty: "猫の顔と体を映すか、「サイン」で見えたサインを教えてください。",
      voiceOnly: "声だけの手がかりです。耳やしっぽも合わせて見てください。",
      resting: null,
      missing:
        "しっぽは、質問に答えるか「サイン」で教えてください。耳と目は顔を正面から、姿勢は体全体を映すと自動で読みます。",
      limit: "研究で「その場面とよく一緒に見られた」サインからの推測です。猫の気持ちそのものを測ってはいません。",
    },
    /** Asleep, as far as the app can tell: time to offer the breath count. */
    asleep: (has) => has("still") && (has("eyes-closed") || has("curled")),
  },

  dog: {
    id: "dog",
    brand: "いぬのひとこと",
    book: dog,
    posture: {
      model: dogPosture,
      names: {
        // A running dog can look like a bow in one picture, and the bow is a
        // strong sign: it is only said when the sorting is almost certain.
        playbow: { id: "play-bow", least: 0.95 },
        rest: { id: "resting", least: 0.7 },
        down: { id: "down", least: 0.8 },
        sitting: { id: "sitting", least: 0.7 },
        upright: { id: "upright", least: 0.7 },
      },
    },
    face: {
      points: "models/dog-face-points.tflite",
      count: 46,
      fit: { up: 0.31, side: 3.3 },
      measure: measureDog,
      Track: DogFaceTrack,
      // Eye corners, nose, lips and chin.
      shown: [16, 17, 18, 19, 32, 38, 45, 41, 42, 43, 44],
      // Panting is normal; only a long spell while resting is pointed out.
      longMouth: 45000,
      longNeedsStill: true,
    },
    Voice: DogVoice,
    usual: [],
    heard(event) {
      const bark = event.kind === "bark";
      return {
        group: bark ? "bark" : null,
        ids: dog.voiceSigns(event),
        detail: bark ? describeBarks(event) : "",
        life: bark ? 9000 : 10000,
        calling: true,
      };
    },
    text: {
      searching: "犬を探しています",
      empty: "犬を映して声を聞かせるか、「サイン」で見えたサインを教えてください。",
      voiceOnly: "声だけの手がかりです。しっぽや姿勢も合わせて見てください。",
      resting: "じっと休んでいるようです。眠っているなら「呼吸」で1分あたりの回数を数えてみませんか。",
      missing:
        "耳としっぽは、質問に答えるか「サイン」で教えてください。犬の耳は犬種で形が違うため、自動では読みません。姿勢は体全体を映すと自動で読みます。",
      limit: "研究で「その場面とよく一緒に見られた」サインからの推測です。犬の気持ちそのものを測ってはいません。",
    },
    asleep: (has) => has("still") && has("resting"),
  },
};
