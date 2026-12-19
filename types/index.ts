// このファイルは何をするか：
// アプリ全体で使う「データの形（型）」をまとめて定義する。
// 画面・API・診断データはすべてここの型を使うので、形を変えたいときはまずここを直す。

/** 分身のステータス（どれも 1〜10） */
export type Stats = {
  logic: number; // 論理力：筋の通った反論をする力（攻撃力に影響）
  provoke: number; // 煽り力：相手を挑発する力（攻撃力に影響）
  mental: number; // メンタル：ダメージを受けにくくする力（防御力）
  humor: number; // ユーモア：笑いを取る力（攻撃力に影響）
};

/** 診断の4つの軸のスコア（どれも -9〜+9 の奇数。プラスなら前の文字、マイナスなら後ろの文字。0 にはならない） */
export type AxisScores = {
  EI: number; // E（外向）↔ I（内向）
  SN: number; // S（現実）↔ N（直感）
  TF: number; // T（論理）↔ F（感情）
  JP: number; // J（計画）↔ P（臨機応変）
};

/** 攻撃性（診断 Q13） */
export type Aggression = "挑発的" | "普通" | "穏やか";

/** 打たれ強さ（診断 Q14） */
export type Resilience = "鉄メンタル" | "普通" | "繊細";

/** 診断結果（レスバキャラ診断の仕様書 2-5 の形） */
export type Profile = {
  type: string; // 4文字のタイプ（例："INTJ"）
  scores: AxisScores; // 各軸のスコア
  archetype: string; // キャラの型（例：「理屈屋」）
  aggression: Aggression; // 攻撃性
  resilience: Resilience; // 打たれ強さ
  fightingStyle: string[]; // 戦い方（|スコア| の大きい軸から順）
  weaknesses: string[]; // 弱点（|スコア| の大きい軸から順）
};

/** AI分身 */
export type Avatar = {
  name: string; // 名前（プレイヤーが入力）
  type: string; // タイプ名（例：「理屈屋タイプ」）
  stats: Stats; // ステータス（診断結果から計算）
  tone: string; // 口調の説明（LLMに渡して話し方を決める。診断結果から作る）
  profile: Profile; // 診断結果（結果画面で表示する）
  // Discord のアイコン画像の URL。Discord でログインして参加した人だけ入る（入っていなければ、今まで通りのアイコンを出す）。
  // PC の待機画面で開始したときに、部屋の参加者の情報から付ける（lib/roomRules.ts の pickFighters）
  iconUrl?: string;
  // 人物メモ：その人らしさを AI がまとめた短い文章（lib/persona.ts）。レスバの AI への指示文にだけ使い、画面には出さない。
  // PC の待機画面で開始したときに、サーバーが付ける（Discord でログインした人で、メモがあるときだけ）
  persona?: string;
};

/** プレイヤー番号。0 = プレイヤー1、1 = プレイヤー2、2 = プレイヤー3、3 = プレイヤー4（レスバは2〜4人） */
export type PlayerIndex = 0 | 1 | 2 | 3;

/** 審判の採点（どれも 0〜10） */
export type Scores = {
  logic: number; // 論理性
  counter: number; // 反論のうまさ
  fun: number; // 面白さ
};

/** レスバの1発言 */
export type Turn = {
  speaker: PlayerIndex; // 発言者
  target: PlayerIndex; // 言い返した相手（ダメージを受ける人）。2人のときは、いつも相手
  text: string; // 発言内容
  scores: Scores; // 審判の採点
  comment: string; // 審判のコメント
  damage: number; // target に与えたダメージ（コード側で計算）
};

/** バトル全体の結果 */
export type Battle = {
  avatars: Avatar[]; // レスバに出た分身（2〜4体。番号が PlayerIndex）
  turns: Turn[]; // 発言の配列（時系列順）
  winner: PlayerIndex | "draw"; // 勝者（引き分けもあり）
  // レスバの要約（200〜300字・AI が作る。作れなかったときは無い）。コミュニティーノートの本文に使う（lib/summary.ts）
  summary?: string;
};
