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

/** AI分身 */
export type Avatar = {
  name: string; // 名前（プレイヤーが入力）
  type: string; // タイプ名（例：「論破王タイプ」）
  stats: Stats; // ステータス
  tone: string; // 口調の説明（LLMに渡して話し方を決める）
};

/** プレイヤー番号。0 = プレイヤー1、1 = プレイヤー2 */
export type PlayerIndex = 0 | 1;

/** 審判の採点（どれも 0〜10） */
export type Scores = {
  logic: number; // 論理性
  counter: number; // 反論のうまさ
  fun: number; // 面白さ
};

/** レスバの1発言 */
export type Turn = {
  speaker: PlayerIndex; // 発言者
  text: string; // 発言内容
  scores: Scores; // 審判の採点
  comment: string; // 審判のコメント
  damage: number; // 相手に与えたダメージ（コード側で計算）
};

/** バトル全体の結果 */
export type Battle = {
  avatars: [Avatar, Avatar]; // 2体の分身
  turns: Turn[]; // 発言の配列（時系列順）
  winner: PlayerIndex | "draw"; // 勝者（引き分けもあり）
};
