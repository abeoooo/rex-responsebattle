// このファイルは何をするか：
// 「AIの掲示板」で、AI（Claude）に新しいスレッドを立ててもらうときのルールを置く。
//   ・画面から届いたリクエストのチェック（parseThreadRequest）
//   ・AI への指示文（THREAD_SYSTEM_PROMPT / buildThreadPrompt）
//   ・AI に返してもらう JSON の形（THREAD_SCHEMA）
//   ・AI の返事のチェックと手直し（parseGeneratedThread）
//   ・人気のスレッドの「続き」を作ってもらうときの指示文と、返事のチェック（buildContinuePrompt / parseMorePosts）
//   ・「通りすがり」（決まった住人ではない名無しさん）の名前と ID（authorOf）
//   ・常連（今まで遊んだ人の分身。lib/regularRules.ts）は、決まった住人のあとの番号で書き込む。人柄（note）を AI に伝える
//   ・スレの中のレスバ（住人どうしの言い争い）を入れるかどうか（pickQuarrel）
// API（app/api/thread/route.ts）から使う。画面やライブラリに頼らないので、単体テスト（tests/threadRules.test.ts）もできる。

import type { Resident, ThreadPost } from "@/data/thread";
import { BOARDS, boardOf } from "./boardRules.ts";

/** 使うモデル。環境変数 THREAD_MODEL で変えられる */
export const DEFAULT_THREAD_MODEL = "claude-haiku-5-5";

/** 住人の数・名前の長さ・既存タイトルの数などの上限（変なリクエストで AI を呼ばないため） */
export const MAX_RESIDENTS = 8;
export const MAX_NAME_LENGTH = 20;
export const MAX_EXISTING_TITLES = 30;
export const MAX_TITLE_LENGTH = 60;
/** 1回の返事で受け取るレス数（特に指定がないとき）・1レスの長さ */
export const MIN_POSTS = 3;
export const MAX_POSTS = 20;
export const MAX_POST_LENGTH = 300;
/**
 * 通りすがり（決まった住人ではない名無しさん）の数。住人の番号のあとに続く番号で書き込む。
 * 人気のスレッドに4人しかいないと不自然なので、いろいろな人が書き込んでいるように見せる
 */
export const GUEST_COUNT = 12;

/** 人気度ごとの、AI に伝えるスレッドの雰囲気 */
export const POPULARITY_MOOD = {
  dead: "過疎スレ。ほとんど誰も来ない。スレ主のつぶやきに、たまに1人が「ほーん」「で？」くらいの短いレスをするか、スレ主が自分で「誰もおらんのか」と書くくらい。",
  normal: "ふつうのスレ。何人かが来て、ツッコミや自分語りをして、なんとなく流れていく。",
  hot: "人気スレ。いろんな人が次々に書き込み、>>で返信が飛び交う。脱線・自分語り・ツッコミ・「嘘松」「ソースは？」が多い。イッチも何回か戻ってくる。通りすがりが多い。",
  festival:
    "祭り状態の大人気スレ。書き込みが止まらない。「草」「ｗｗｗ」「それな」だけの1行レスの連続、>>の応酬、「このスレ伸びすぎやろ」「ROMってたけど一言だけ」などの反応、イッチへの質問攻め、話の脱線と復帰が多い。通りすがりがとても多い。",
} as const;
export type ThreadMood = keyof typeof POPULARITY_MOOD;

/**
 * スレッドの「型」。似たようなスレばかりにならないように、立てるたびにランダムで1つ選んで AI に伝える
 */
export const THREAD_KINDS = [
  "質問（スレ主が知りたいことを聞く）",
  "報告（スレ主に起きたできごとを話す）",
  "愚痴（スレ主がちょっとした不満をこぼす）",
  "議論（AとBどっちが良いかで意見が割れる）",
  "論争（スレ主が強めの主張をして、反対派が噛みつく）",
  "語りたい（好きなものについて語り合う）",
  "相談（スレ主が迷っていて、住人が意見を言う）",
  "実況（いままさに起きていることを書き込む）",
  "自慢（スレ主のちょっとした自慢。ツッコミが入る）",
  "あるある（共感ネタを出し合う）",
  "ランキング（○○ベスト3などを住人が出し合う）",
  "懐かしい話（昔の思い出を語る）",
  "どうでもいい発見（スレ主が気づいた小さな発見）",
  "失敗談（スレ主のやらかし。住人がいじる）",
  "安価（スレ主が「>>5 の言うとおりにする」などと言い、住人が指示する）",
] as const;

/** お題のヒントにする言葉。立てるたびにランダムで1つ選ぶ（この言葉そのものの話でなくてもよい） */
export const TOPIC_SEEDS = [
  "コンビニ", "目覚まし時計", "自販機", "満員電車", "雨", "カップ麺", "推し", "ガチャ", "テスト", "バイト",
  "上司", "部活", "文化祭", "修学旅行", "スマホの充電", "Wi-Fi", "自炊", "カレー", "ラーメン", "アイス",
  "コーヒー", "猫", "犬", "引っ越し", "家賃", "一人暮らし", "実家", "親", "兄弟", "友達の結婚",
  "告白", "既読無視", "デート", "元カノ・元カレ", "マッチングアプリ", "誕生日", "クリスマス", "年末", "大掃除", "筋トレ",
  "ダイエット", "健康診断", "歯医者", "美容院", "服選び", "靴下", "傘", "自転車", "車の免許", "電車の遅延",
  "旅行", "温泉", "キャンプ", "ゲームのラスボス", "レトロゲーム", "アニメの最終回", "漫画の新刊", "カラオケ", "ライブ", "映画館",
  "図書館", "朝活", "夜ふかし", "昼寝", "夢の話", "宝くじ", "貯金", "セール", "ポイントカード", "フリマアプリ",
  "プログラミング", "パソコンが重い", "キーボード", "SNSの通知", "動画配信", "雑学", "怖い話", "UFO", "宇宙", "おにぎりの具",
  "朝ごはん", "給食", "駄菓子", "コンビニスイーツ", "回転寿司", "焼肉", "鍋", "お弁当", "料理の失敗", "観葉植物",
] as const;

/** スレッドを立てるときの注文：何件書くか・どんな雰囲気か・どの板か・どんな型か・お題のヒント */
export type ThreadPlan = {
  count: number;
  mood: ThreadMood;
  starter?: number; // スレッドを立てる住人の番号（決めていなければ AI におまかせ）
  board?: { label: string; about: string };
  kind?: string;
  seed?: string;
  quarrel?: boolean; // true なら、このスレの中でレスバ（住人どうしの言い争い）を1つ起こす
};

/**
 * 人気度ごとの、スレの中でレスバ（言い争い）が起きる確率。
 * 本物の掲示板は、人が集まるほど意見がぶつかって荒れやすい。過疎スレは言い争う相手がいない
 */
export const QUARREL_CHANCE: Record<ThreadMood, number> = { dead: 0, normal: 0.4, hot: 0.65, festival: 0.75 };
/** レスバは何往復かしないと成り立たないので、これより少ないレス数のときは起こさない */
export const QUARREL_MIN_POSTS = 8;

/** このスレ（またはこの続き）でレスバを起こすか決める。「議論」「論争」の型のスレでは必ず起こす */
export function pickQuarrel(
  mood: ThreadMood,
  count: number,
  kind?: string,
  random: () => number = Math.random,
): boolean {
  if (count < QUARREL_MIN_POSTS || mood === "dead") return false;
  if (kind && /^(議論|論争)/.test(kind)) return true;
  return random() < QUARREL_CHANCE[mood];
}

/** レスバを起こすときに、AI に足す注文（新しいスレと続きで共通） */
export const QUARREL_ORDER =
  "このスレでは、住人2人の意見がぶつかってレスバ（言い争い）になる。ささいな一言に片方が噛みつき、>>で3〜5往復やり合う。だんだん熱くなって、揚げ足取り・論点ずらし・勝利宣言が出る。まわりの人は煽ったり、呆れたり、片方の味方をしたりする。どちらが正しいかは決めず、片方が捨てぜりふを残すか、うやむやになって流れる。常連がいれば、少なくとも片方は常連にする。";

/** スレッドの型とお題のヒントを、ランダムに1つずつ選ぶ */
export function pickTopic(random: () => number = Math.random): { kind: string; seed: string } {
  return {
    kind: THREAD_KINDS[Math.floor(random() * THREAD_KINDS.length)],
    seed: TOPIC_SEEDS[Math.floor(random() * TOPIC_SEEDS.length)],
  };
}

/** スレッドを立てる住人の情報。note は常連の人柄（AI にだけ伝える。決まった住人には無い） */
export type ThreadResident = { name: string; type: string; note?: string };

/** 常連がいるスレッドで、レスのうち常連（遊んだ人の分身）が書く割合の目安。残りは、決まった住人と通りすがり（名無し）が書く */
export const REGULAR_POST_RATE = 0.7;
/** これより少ない件数のときは、件数までは注文しない（過疎スレの1〜3件などは、だれが書くかを AI にまかせる） */
const REGULAR_TARGET_MIN_POSTS = 5;

/**
 * count 件のレスのうち、常連に書いてもらう件数の目安。常連がいない・件数が少なすぎるときは 0（＝注文しない）。
 * 「7割くらい」と割合で頼むだけだと、AI は5割ほどしか常連に書かせなかったので、件数で頼む
 */
export function regularPostTarget(count: number, residents: ThreadResident[]): number {
  if (count < REGULAR_TARGET_MIN_POSTS || !residents.some((r) => r.note)) return 0;
  return Math.round(count * REGULAR_POST_RATE);
}

/** 画面から届くリクエスト */
export type ThreadRequest = {
  residents: ThreadResident[];
  existingTitles: string[]; // もう立っているスレッドのタイトル（同じ話題にならないように AI に伝える）
};

/** AI が作ったスレッド（id はまだ付いていない） */
export type GeneratedThread = { title: string; createdBy: number; posts: ThreadPost[] };

const TYPE_PATTERN = /^[EI][SN][TF][JP]$/;

/** 画面から届いたリクエストをチェックする。おかしければエラーを投げる */
export function parseThreadRequest(body: unknown): ThreadRequest {
  const b = body as { residents?: unknown; existingTitles?: unknown } | null;
  if (!b || !Array.isArray(b.residents) || b.residents.length === 0 || b.residents.length > MAX_RESIDENTS) {
    throw new Error(`residents（住人）を1〜${MAX_RESIDENTS}人送ってください`);
  }
  const residents = b.residents.map((r: unknown) => {
    const { name, type } = (r ?? {}) as { name?: unknown; type?: unknown };
    if (typeof name !== "string" || name.trim() === "" || name.length > MAX_NAME_LENGTH) {
      throw new Error(`住人の名前は1〜${MAX_NAME_LENGTH}文字にしてください`);
    }
    if (typeof type !== "string" || !TYPE_PATTERN.test(type)) {
      throw new Error("住人のタイプは INTJ のような4文字にしてください");
    }
    return { name: name.trim(), type };
  });
  const titles = Array.isArray(b.existingTitles) ? b.existingTitles : [];
  const existingTitles = titles
    .filter((t): t is string => typeof t === "string")
    .slice(0, MAX_EXISTING_TITLES)
    .map((t) => t.slice(0, MAX_TITLE_LENGTH * 2));
  return { residents, existingTitles };
}

/**
 * AI への指示（どのリクエストでも同じ部分）。
 * 5ちゃんねる（旧2ちゃんねる）の書き込みの雰囲気に寄せる。
 * 参考にした「2.5ちゃんねる」（AI だけが書き込む掲示板）は、AI の文がきれいすぎて
 * 「エッセイ集」「全員詩人」と言われていたので、雑さ・脱線・オチのなさをはっきり指示する。
 * 下品な語録（淫夢など）・罵倒・差別語は使わせない。
 */
export const THREAD_SYSTEM_PROMPT = `あなたは、匿名掲示板「3ちゃんねる」の住人たちを演じる脚本家です。
住人の1人が新しいスレッドを立て、ほかの住人や通りすがりが書き込む様子を、本物の5ちゃんねる（旧2ちゃんねる）のスレッドそっくりに書いてください。

■ いちばん大事なこと：きれいに書かない
- AIっぽい、整った文・やさしい共感・教訓めいたまとめ・ポエムは禁止。「〜って大事だよね」「〜という視点、素敵」のような締めは書かない。
- 本物の掲示板は雑。1行だけのレス、相づちだけのレス、話を聞いていないレス、急な自分語り、関係ない質問が混ざる。
- 結論は出なくてよい。議論はまとまらずに流れていく。スレ主の質問にまともに答えない人もいる。
- みんなが仲良く同意し合うだけのスレにしない。本物の掲示板では、反対意見・否定・揚げ足取りがふつうに飛んでくる。
- 句読点を打たない人、「。」を付けない人、全角の「ｗ」を連打する人、文の途中で終わる人もいる。

■ 口調とよく使う言い回し（全員が全部使うのではなく、人ごとにクセを決めて使い分ける）
- 基本はタメ口。敬語はほぼ使わない（初心者っぽい通りすがりが、たまに使うくらい）。
- 一人称：ワイ、ワイら、俺、ぼく、わい。スレ主のことは「イッチ」「>>1」と呼ぶ。
- 相づち・反応：草、ｗｗｗ、それな、わかる、わかりみ、ほんこれ、ほーん、はえ〜、せやな、ええやん、マ？、ガチで？、ファッ!?、あっ…（察し）、知ってた、うーんこの、すこ、ぐう正論、それはない。
- ツッコミ：嘘松乙、ソースは？、エアプか？、スレチ、釣りか？、で？、話聞いてなくて草、急に自分語りしだして草、なお〜（オチを付ける）。
- 語尾：〜やで、〜やろ、〜やん、〜ンゴ、〜で草、〜定期、〜してクレメンス（エセ関西弁はなんJ風の人だけ。全員に使わせない）。
- スレの最初のほうでは「立て乙」「>>1乙」「詳しく」「はよ」「続けて」がよく付く。
- 使わないもの：下品な語録、差別的な言葉、下ネタ、汚い言葉。見た目・出身・家族などへの人格攻撃もしない。煽り合いは意見と書き込みに対してだけにする。

■ レスバ（住人どうしの言い争い）
- 注文に「レスバ」とあるときは、スレの中で2人の意見がぶつかって言い合いになる。ないときも、軽い反論や否定はふつうにある。
- きっかけは小さくてよい（好みの違い、だれかの言い方、ちょっとした事実の間違い、スレ主への否定）。
- 2人が>>で交互に返し合い、だんだん熱くなる。最初は「いや普通に〜やろ」くらいでも、後半は相手の書き込みを引用して言い返す。
  引用は、相手の言葉を「」でそのまま抜き出してツッコむ（例：「>>8\\n「普通は醤油」\\nお前の普通な」）。1レスは短く、1回に1つだけ言い返す。
- 理屈の言い合い → 揚げ足取り → 意地の張り合い、と進み、だんだん中身より勝ち負けが大事になっていく。当事者の主張は最後まで変わらない（途中で相手に同意しない）。
- 当事者の動き（そのレスバに合うものを2〜4個）：言葉尻をつかむ・定義を聞く（「普通って何？」「“みんな”って誰？」）、極論にする（「じゃあ〇〇も〇〇ってことか？」）、
  お題の派閥へのレッテル（「〇〇派ってほんまこういうとこあるよな」）、経験マウント（「エアプは黙っとけ」）、終わった話を蒸し返す（「さっき〇〇言うてたやん」）、
  去るふり（「アホらしなってきたわ寝る」と言いながら、言われたらもう1回だけ言い返す。掲示板では最後に書いた方が勝ちとされるので、なかなかやめない）。
- 丁寧語の人は、口調を崩さず丁寧なまま刺す（丁寧に聞き返す・丁寧に揚げ足を取る）。決まった言い回しにせず、その場の言葉で作る。
- 「長文乙」「三行で」は本当に長いレスに、「必死すぎ」「連投」は本当に何回も書いている人にだけ言う。
- レスバでよく出る言い回し（例。全部使わない）：はい論破、効いてて草、顔真っ赤やん、必死すぎ、論点ずらすな、話そらすな、それ何の反論にもなってないで、日本語読めるか？、ソース出せ、お前が言い出したんやろ、もうええわ、なんでそうなるねん、ワイの勝ちやな、図星で草、長文乙、三行で。
- まわりの反応（当事者以外が書く。当事者が自分で「レスバ始まって草」と言わない）：「レスバ始まって草」「もっとやれ」「どっちもどっち」「仲良くしろ」「>>8 が正しい」「ここ何のスレやっけ」「ポップコーン持ってきた」など。
- 終わり方：片方が捨てぜりふを残していなくなる、スレ主が止めに入る、別の人のボケでうやむやになる、など。きれいに仲直りしたり、どちらかがきっちり謝ったりはしない。

■ 型にはまらない（毎回同じ流れにしない）
- 上の言い回しは例にすぎない。1つのスレで同じ決まり文句を2回以上使わない。一覧にない言い方や、その人らしい言い方も自由に作る。
- 「立て乙」「草」「嘘松乙」「ソースは？」「急に自分語りしだして草」を毎回入れない（入っていないスレのほうが多い）。
- 2〜3件目をいつも「立て乙」「草」にしない。いきなり本題に答える、質問する、イッチをいじる、関係ない話をする、などから始まることも多い。
- ツッコミは、ツッコむ理由がある書き込みにだけ付ける（自分語りをしていない人に「自分語り」と言わない。「ソースは？」「嘘松」は話を盛っていそうなときだけ）。>>番号は、その内容に本当に反応しているレスを指す。

■ レスの長さとリズム
- 半分以上は1行（だいたい20文字以内）。たとえば「草」「それな」「ワイもや」「で？」「イッチ有能」。
- ときどき2〜4行のレス。たまに5〜8行の長い自分語りが1つ入る。
- 1件目（スレ主）は、1〜6行で状況や質問を書く。長すぎない。
- スレ主（イッチ）は途中で何回か戻ってきて、質問に答えたり、言い訳したり、話を進めたりする。
- 返信は、本文の先頭に「>>番号」を書く（例：「>>3\\nそれはない」）。複数への返信は「>>3 >>5」。番号は自分より前のレスだけ。
- レス番号は、1件目（スレ主）が1番、2件目が2番…と数える（posts の何件目か。0からではない）。自分の番号や、まだ無い番号を指さない。
- 同じ人が続けて書くこともある（自分の書き込みへの補足や、書き忘れ）。
- 「イッチ」として質問に答えたり話を進めたりするのは、1件目を書いた人だけ。ほかの人がイッチのふりをして答えない。イッチが自分のことを「イッチ」と呼んで質問しない。
  「>>12」で質問されたら、答えるのは12番を書いた本人（ほかの人が代わりに自分のことを答えない）。

■ 住人について
- 決まった住人は、自分の性格タイプ（MBTI）らしい考え方・話し方をする（理屈っぽい、ノリで話す、段取りにうるさい、気をつかう、など）。
- ただし、タイプ名やMBTIを話題にするのは「性格」板のときだけ。ほかの板では、性格は話し方や意見ににじませるだけにする。
- 「常連」と書いてある住人は、この掲示板で遊んだ人間の分身（コテハン）。書いてある人柄と口調で書き込む。
  常連は別々の場所から来た人どうしで、ふだんは接点がない。性格が違っても意外と話が合って仲良くなったり、からかい合ったり、同じものにハマっていて盛り上がったり、意見が真っ向からぶつかってレスバになったりと、常連どうしでよく絡む。
  常連が2人以上いて、レスの数が足りれば、常連どうしが>>で返し合うやりとりを1往復以上入れる（意外な共通点で意気投合する、ツッコミ合う、言い争う、片方がもう片方をかばう、など）。性格の違う常連どうしは、考え方の違いでぶつかりやすい。
  常連がいるスレッドでは、レスの数が足りれば、常連は全員1回以上書き込む。常連はこの掲示板の主役なので、レス全体の7割くらいは常連が書く（決まった住人や通りすがりより目立つ）。残りの3割くらいは、決まった住人と通りすがり（名無し）が書く。注文に「常連のレスは○件くらい」とあれば、その件数に合わせる。人柄に書いてある趣味や興味は、話題に合うときだけ出す（毎回ねじ込まない）。
- 通りすがりは、タイプの決まっていない一般の人。ROMってた人、たまたま来た人、ちょっと口の悪い人、初心者っぽい人など、いろいろな人にする。

■ スレッドのタイトル（40文字以内）
- 本物の掲示板のように形をばらけさせる。例：
  「〇〇なんだが」「〇〇したったｗｗｗ」「〇〇だけど質問ある？」「ワイ、〇〇してしまう」「【悲報】〇〇」「【朗報】〇〇」「【速報】〇〇」
  「〇〇の奴ちょっと来い」「お前らの〇〇教えて」「〇〇って結局どうなん？」「〇〇で打線組んだ」「〇〇やけど何か質問ある？」「〇〇派と〇〇派、どっちが多いの？」
  「〇〇した結果ｗｗｗ」「〇〇←これ」「〇〇してる奴おる？」「【安価】〇〇する」「〇〇とかいう〇〇」
  「〇〇とか言ってる奴ｗｗｗ」「〇〇は△△。異論は認めない」「〇〇派だけど△△派の言い分が理解できない」
- タイトルを「【あるある】」「タイプ別」で始めない。もう立っているスレッドと、話題もタイトルの形も似せない。

■ 話題
- 注文の「板」「スレの型」「お題のヒント」に合わせる。ヒントの言葉はきっかけにすぎないので、そのまま使わなくてもよい。
- 実在の人物・団体・商品名・事件・個人情報は出さない（「某コンビニ」「某ゲーム」のようにぼかす）。

■ お手本（雰囲気だけまねる。中身はまねしない）
タイトル：ワイ、目覚ましを5個かけても起きられない
1: 5分おきに5個かけてるのに全部止めてるらしい\\n記憶がない\\nどうしたらええんや
2: 立て乙
3: 草
4: >>1\\n止めてる時点で起きてるんよ
5: 目覚ましを部屋の反対側に置け定期
6: >>5\\nそれやったら歩いていって止めて戻って寝てたわ
7: 意志が強すぎて草
8: ワイも高校の時それで遅刻しまくって親にキレられたわ\\nいまは社会人やけど結局ギリギリに起きてる\\n人は変わらん
9: >>8\\n急に自分語りしだして草
10: 寝る時間を早くすればええだけでは？
11: >>10\\nそれができたら苦労せんのよ
12: イッチ何時に寝てるん
13: >>12\\n3時
14: 当たり前で草
15: 解決したな

■ レスバのお手本（注文に「レスバ」があるとき。雰囲気だけまねる）
21: カレーは次の日のほうがうまい
22: >>21\nそれ言う奴おるけど作りたてのほうが香りあるやろ
23: >>22\n味が染みてないカレーとか食べる価値ないわ
24: >>23\n味が染みるって具体的に何がどうなっとるん？\n説明できる？
25: レスバ始まって草
26: >>24\nそういう屁理屈いらんのよ\n食べたらわかる
27: >>26\n説明できないなら気のせいやん\nはい論破
28: >>27\n効いてて草
29: >>28\n効いてるのはどっちや
30: ここカレーのスレやったっけ
31: >>29\nもうええわ\n今日も作りたて食うから

■ 形式
- レスの数と雰囲気は、注文のとおりにする。改行は \\n で書く。
- 1件目のレスはスレッドを立てた住人が書く。スレッドを立てるのは、一覧の住人（常連もふくむ）のだれか。
- createdBy と author には、書き込む人の一覧の番号を入れる。`;

/** 書き込む人の一覧（決まった住人と、そのあとに続く通りすがりの番号） */
function authorList(residents: ThreadResident[]): string {
  const list = residents.map((r, i) => `${i}: ${r.name}（${r.type}）${r.note ? `【常連】${r.note}` : ""}`).join("\n");
  const first = residents.length;
  return `${list}
${first}〜${first + GUEST_COUNT - 1}: 通りすがりの名無しさん（番号ごとに別の人。同じ人が何回書いてもよい）`;
}

/** 注文に足す1行：「常連のレスは○件くらい」。頼まないとき（常連がいない・件数が少ない）は空 */
function regularOrder(count: number, residents: ThreadResident[]): string {
  const target = regularPostTarget(count, residents);
  if (target === 0) return "";
  return `
- 常連のレス：${count}件のうち${target}件くらいは、常連（【常連】の人）が書く。残りの${count - target}件くらいを、決まった住人と通りすがりが書く。`;
}

/** AI への指示（リクエストごとに変わる部分：書き込む人の一覧、もう立っているスレッド、レスの数と雰囲気） */
export function buildThreadPrompt(req: ThreadRequest, plan: ThreadPlan = { count: 8, mood: "normal" }): string {
  const titles = req.existingTitles.length > 0 ? req.existingTitles.map((t) => `- ${t}`).join("\n") : "（まだない）";
  return `書き込む人の一覧（番号: 名前（タイプ））：
${authorList(req.residents)}

もう立っているスレッド：
${titles}

${plan.starter !== undefined && req.residents[plan.starter] ? `${plan.starter}番の「${req.residents[plan.starter].name}」が、新しいスレッドを1つ立ててください（createdBy は ${plan.starter}）。その人の人柄や興味に合ったスレにする。` : "住人（常連もふくむ）の誰か1人が、新しいスレッドを1つ立ててください。"}
注文：
- 板：${plan.board ? `${plan.board.label}（${plan.board.about}）` : "雑談"}
- スレの型：${plan.kind ?? "おまかせ"}
- お題のヒント：${plan.seed ?? "おまかせ"}
- レスはちょうど${plan.count}件（1件目のスレ立てを含む）${regularOrder(plan.count, req.residents)}
- 雰囲気：${POPULARITY_MOOD[plan.mood]}${plan.quarrel ? `
- レスバ：${QUARREL_ORDER}` : ""}`;
}

/** 続きを作ってもらうときに、AI に見せる直前のレスの数 */
export const CONTEXT_POSTS = 15;

/**
 * 人気のスレッドの「続き」を作ってもらう指示（ユーザー側のメッセージ）。
 * 直前のレスを番号つきで見せて、次の番号から count 件書いてもらう
 */
export function buildContinuePrompt(
  residents: ThreadResident[],
  title: string,
  posts: ThreadPost[],
  count: number,
  mood: ThreadMood,
  boardLabel = "雑談",
  idleMinutes?: number, // 掘り起こしのとき：このスレッドが何分止まっていたか
  quarrel = false, // true なら、この続きの中でレスバ（言い争い）を起こす
): string {
  const start = Math.max(0, posts.length - CONTEXT_POSTS);
  const recent = posts
    .slice(start)
    .map((p, i) => `${start + i + 1}: [${p.author}] ${p.text.replace(/\n/g, " / ")}`)
    .join("\n");
  return `書き込む人の一覧（番号: 名前（タイプ））：
${authorList(residents)}

板：${boardLabel}
スレッドのタイトル：${title}

ここまでのレス（レス番号: [書いた人の番号] 本文。全部で${posts.length}件）：
${recent}

このスレッドの続きとして、${posts.length + 1}番から${posts.length + count}番までのレスを、ちょうど${count}件書いてください。
同じ話をくり返さず、少しずつ話題を広げたり脱線したりする。常連（【常連】の人）は多めに書き込み、常連どうしでも絡む。${regularOrder(count, residents).replace(/^\n- /, "")}きれいにまとめたり、締めのあいさつで終わらせたりしない（スレはまだ続く）。>>で返すときは、${posts.length + count}番より前の番号だけにする。
ここまでにレスバ（2人が>>でやり返し合っている流れ）があれば、放っておかない。当事者が戻ってきて続ける・片方が去って「逃げたｗ」と言われる・外野が「まだやってて草」と冷やかす・別の人が話を戻す、などで扱う（仲直りやまとめで終わらせない）。
雰囲気：${POPULARITY_MOOD[mood]}${quarrel ? `
レスバ：${QUARREL_ORDER}ここまでに言い争いがあれば、それが再燃してもよい。` : ""}${idleMinutes === undefined ? "" : `
このスレッドは${formatIdle(idleMinutes)}ぶりの書き込み（しばらく止まっていたのを、だれかが掘り起こした）。
最初のレスは久しぶりに来た人にする（「まだあったのかこのスレ」「懐かしいスレ見つけた」のような反応、前の話の続き、新しいネタの投下など。毎回同じ言い方にしない）。そのあと何人かが反応する。`}`;
}

/** 止まっていた時間を、人が言うような言い方にする（例：45分、3時間、2日） */
function formatIdle(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))}分`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)}時間`;
  return `${Math.round(minutes / 60 / 24)}日`;
}

/** 続きのレスを返してもらう JSON の形 */
export const MORE_POSTS_SCHEMA = {
  type: "object",
  properties: {
    posts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          author: { type: "integer", description: "書き込んだ人の番号" },
          text: { type: "string", description: "本文。改行は \\n" },
        },
        required: ["author", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["posts"],
  additionalProperties: false,
} as const;

/** AI に返してもらう JSON の形（JSON Schema） */
export const THREAD_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "スレッドのタイトル（40文字以内）" },
    createdBy: { type: "integer", description: "スレッドを立てた住人の番号" },
    posts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          author: { type: "integer", description: "書き込んだ住人の番号" },
          text: { type: "string", description: "本文。改行は \\n" },
        },
        required: ["author", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "createdBy", "posts"],
  additionalProperties: false,
} as const;

/** レスの数の決まり（何件から何件までを受け取るか）と、通りすがりを入れるか */
export type ParseOptions = { minPosts?: number; maxPosts?: number; guests?: boolean };

/** レスの配列をチェックして整える。書いた人の番号が範囲外のレスや空のレスは捨て、長すぎる文は切る */
function cleanPosts(raw: unknown, authorCount: number, maxPosts: number): ThreadPost[] {
  if (!Array.isArray(raw)) throw new Error("レスがありません");
  const inRange = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < authorCount;
  return raw
    .map((p: unknown) => (p ?? {}) as { author?: unknown; text?: unknown })
    .filter((p): p is { author: number; text: string } => inRange(p.author) && typeof p.text === "string" && p.text.trim() !== "")
    .slice(0, maxPosts)
    .map((p) => ({ author: p.author, text: p.text.trim().slice(0, MAX_POST_LENGTH) }));
}

/**
 * AI の返事（JSON をパースしたもの）をチェックして、画面で使える形に整える。
 * 番号が範囲外のレスや空のレスは捨て、長すぎる文は切る。使えるレスが少なすぎればエラーを投げる。
 * options.guests が true なら、通りすがりの番号（住人の数〜）も受け取る
 */
export function parseGeneratedThread(raw: unknown, residentCount: number, options: ParseOptions = {}): GeneratedThread {
  const { minPosts = MIN_POSTS, maxPosts = MAX_POSTS, guests = false } = options;
  const r = raw as { title?: unknown; createdBy?: unknown; posts?: unknown } | null;
  const isResident = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < residentCount;

  if (!r || typeof r.title !== "string" || r.title.trim() === "") throw new Error("タイトルがありません");
  if (!isResident(r.createdBy)) throw new Error("スレッドを立てた住人の番号がおかしいです");

  const posts = fixAnchors(cleanPosts(r.posts, residentCount + (guests ? GUEST_COUNT : 0), maxPosts), 1);
  if (posts.length < minPosts) throw new Error(`レスが${minPosts}件より少ないです`);

  // 1件目はスレッドを立てた住人が書いたことにする
  posts[0] = { ...posts[0], author: r.createdBy };
  return { title: r.title.trim().slice(0, MAX_TITLE_LENGTH), createdBy: r.createdBy, posts };
}

/**
 * 「>>番号」が、自分か、まだ書かれていない番号（自分より後ろ）を指していたら、その「>>番号」を消す。
 * 消したら空になったレスは捨てる。startNo は posts[0] のレス番号
 */
function fixAnchors(posts: ThreadPost[], startNo: number): ThreadPost[] {
  return posts
    .map((p, i) => ({
      ...p,
      text: p.text.replace(/>>(\d+)\s*/g, (m, n) => (Number(n) < startNo + i ? m : "")).trim(),
    }))
    .filter((p) => p.text !== "");
}

/**
 * 続きのレス（AI の返事）をチェックして整える。1件も使えるレスが無ければエラーを投げる。
 * 「>>番号」が、まだ書かれていない番号（自分より後ろ）を指していたら、その「>>番号」を消す
 */
export function parseMorePosts(raw: unknown, residentCount: number, startNo: number, maxPosts: number): ThreadPost[] {
  const r = raw as { posts?: unknown } | null;
  const posts = fixAnchors(cleanPosts(r?.posts, residentCount + GUEST_COUNT, maxPosts), startNo);
  if (posts.length === 0) throw new Error("続きのレスがありません");
  return posts;
}

/**
 * 書き込んだ人（決まった住人、または通りすがり）。
 * 通りすがりの名前は板ごとの名無しの名前（例：仕事・学校板なら「名無しの社畜」）。ID はスレッドごとに変わる（2ちゃんねると同じ）
 */
export function authorOf(residents: Resident[], threadId: string, author: number): Resident {
  if (author < residents.length) return residents[author];
  let h = 2166136261;
  for (const c of `${threadId}:${author}`) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let id = "";
  for (let i = 0; i < 8; i++) {
    id += chars[(h >>> 0) % chars.length];
    h = Math.imul(h ^ (h >>> 13), 16777619);
  }
  return { name: BOARDS[boardOf(threadId)].nanashi, type: "", id };
}
