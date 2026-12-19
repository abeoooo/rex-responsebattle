// このファイルは何をするか：
// 診断の結果（INTJ のような4文字のタイプ）ごとの「キャラ」のデータを置く。全部で16人。
// 結果画面などで、タイプに合わせてキャラの名前・ひとこと・イラストを出すために使う。
//
// - 名前やひとことは、このアプリのオリジナル（ほかの性格診断サイトのキャラ名は使わない）
// - イラストは、docs/characters.md の手順で作って、public/characters/タイプ（小文字）.png に置く（例：public/characters/intj.png）
// - look は、イラストを AI に描いてもらうときの「見た目の説明」（docs/characters.md のプロンプトに入れる）
//   年齢・性別はキャラごとにばらばら。性格が伝わる見た目にしつつ、全員を「ネットでレスバしていそうな、冴えない陰キャ」にする。
//   美形にはしない（地味な顔立ち・メガネ・野暮ったい髪型と服）。ただし汚らしく・気持ち悪くはせず、笑える感じにする
// - キャラの「型」（理屈屋・理想家・現実派・人情派）は lib/diagnosis.ts の ARCHETYPES と同じ。型ごとにイメージカラーをそろえる
//
// 使い方：
//   import { characterOf } from "@/data/characters";
//   const character = characterOf(avatar.profile.type); // 例："INTJ" → 詰め将棋の軍師
//   <img src={character.image} alt={character.name} />

/** キャラの型（lib/diagnosis.ts の ARCHETYPES の名前と同じ） */
export type CharacterGroup = "理屈屋" | "理想家" | "現実派" | "人情派";

/** キャラ1人分 */
export type Character = {
  type: string; // タイプ（例："INTJ"）
  name: string; // キャラの名前（例：「詰め将棋の軍師」）
  group: CharacterGroup; // 型
  catchphrase: string; // 口ぐせ（結果画面のひとこと用）
  look: string; // 見た目の説明（イラストを描いてもらうとき用）
  image: string; // イラストの場所（public/ からの道筋）
};

/** 型ごとのイメージカラー（イラストの服の色・結果画面の色に使う） */
export const GROUP_COLORS: Record<CharacterGroup, { name: string; hex: string }> = {
  理屈屋: { name: "ネイビーブルー", hex: "#3B5BA9" },
  理想家: { name: "ラベンダー", hex: "#9B7BD4" },
  現実派: { name: "スレートグレー", hex: "#5F7380" },
  人情派: { name: "コーラルオレンジ", hex: "#F08A5D" },
};

/** 16人分のキャラ（並びは 型 → E/I → J/P の順） */
export const CHARACTERS: Character[] = [
  // ===== 理屈屋（N × T）：冷静で、やや上から目線 =====
  {
    type: "ENTJ",
    name: "仕切りたがりの議長",
    group: "理屈屋",
    catchphrase: "結論から言おう。",
    look: "30代くらいの女性。前髪ぱっつんの地味な黒髪に、丸メガネ。サイズの合っていないジャケット姿で腕を組み、木づち（ガベル）を片手に、まわりを見下ろすようなドヤ顔で場を仕切っている",
    image: "/characters/entj.png",
  },
  {
    type: "ENTP",
    name: "屁理屈ジャグラー",
    group: "理屈屋",
    catchphrase: "逆に考えてみない？",
    look: "大学生くらいの男性。マッシュルームカットに黒ぶちメガネ、チェックのシャツの上にヨレたパーカー。ニヤニヤと煽りたそうな顔で、吹き出しの形をしたボールを3つお手玉している",
    image: "/characters/entp.png",
  },
  {
    type: "INTJ",
    name: "詰め将棋の軍師",
    group: "理屈屋",
    catchphrase: "その手は、3手前に読んでいた。",
    look: "中年の男性。猫背で腕を組み、分厚いメガネが光って目が見えない。くたびれたロングコートの下はチェックのシャツ。足もとに将棋の駒が1つ浮かんでいる",
    image: "/characters/intj.png",
  },
  {
    type: "INTP",
    name: "深夜の考察班",
    group: "理屈屋",
    catchphrase: "ちょっと待って、前提がおかしい。",
    look: "20代くらいの、性別が分かりにくい人。ボサボサ頭に瓶底メガネ、目の下に濃いクマ、青白い顔。毛玉のついたカーディガン姿で、ノートPCを片腕に抱え、もう片方の手にエナジードリンクの缶",
    image: "/characters/intp.png",
  },

  // ===== 理想家（N × F）：熱く、価値観で語る =====
  {
    type: "ENFJ",
    name: "熱血キャプテン",
    group: "理想家",
    catchphrase: "みんなで勝ちにいこう！",
    look: "少しお腹の出た中年の男性。短く刈った髪に、メガネ。年季の入ったジャージに腕のキャプテンマーク。片手を高く上げて仲間を呼んでいるが、まわりにはだれもいない",
    image: "/characters/enfj.png",
  },
  {
    type: "ENFP",
    name: "思いつきロケット",
    group: "理想家",
    catchphrase: "それ、めっちゃ面白くない！？",
    look: "10代後半くらいの女の子。寝ぐせのまま、大きめのメガネ。ゆるい部屋着のパーカーとサンダル姿で小さくジャンプしている。片手にスマホを握りしめ、頭の上に電球とキラキラが飛んでいる",
    image: "/characters/enfp.png",
  },
  {
    type: "INFJ",
    name: "行間読みの賢者",
    group: "理想家",
    catchphrase: "本当に言いたいのは、そこじゃないよね。",
    look: "若い女性。長くて重い前髪で目がほとんどかくれ、地味なメガネ。毛布をフードのように頭からかぶり、胸の前で本を抱えて、すべてお見通しという顔で薄く笑っている",
    image: "/characters/infj.png",
  },
  {
    type: "INFP",
    name: "ポエム職人",
    group: "理想家",
    catchphrase: "言葉にできない気持ちも、あるんだよ。",
    look: "20代の男性。伸びっぱなしの髪をうしろで小さく結び、丸メガネ。毛玉のついたセーター姿で、羽ペンとスマホを持ち、少しすねた遠い目をしている。肩に小鳥がとまっている",
    image: "/characters/infp.png",
  },

  // ===== 現実派（S × T）：ドライで、データ重視 =====
  {
    type: "ESTJ",
    name: "正論の風紀委員",
    group: "現実派",
    catchphrase: "ルールはルールです。",
    look: "40代くらいの女性。ひっつめ髪に細いメガネ。ワイシャツに黒いアームカバー、クリップボードを持っている。眉間にしわを寄せた「注意してやる」という顔",
    image: "/characters/estj.png",
  },
  {
    type: "ESTP",
    name: "即レス勝負師",
    group: "現実派",
    catchphrase: "考えるより先に打つ！",
    look: "若い男性。マッシュルームカットに黒ぶちメガネ、キャップを後ろ向きにかぶっている。チェックのシャツにリュック姿で、スマホを両手で高速で打ちながら前のめり。勝ち誇ったニヤけ顔",
    image: "/characters/estp.png",
  },
  {
    type: "ISTJ",
    name: "ソース確認係",
    group: "現実派",
    catchphrase: "それ、ソースはどこ？",
    look: "中年の男性。おでこが少し広く、四角いメガネ。ベストとネクタイのきっちりした服装で、背中を丸め、大きな虫めがねで書類を疑い深いジト目で確かめている",
    image: "/characters/istj.png",
  },
  {
    type: "ISTP",
    name: "クールな修理屋",
    group: "現実派",
    catchphrase: "で、どこが壊れてるの？",
    look: "20代の女性。ぼさっとした短い髪にメガネ。くたびれた作業用のつなぎ姿で、スパナを肩にかつぎ、片手をポケットに入れて、さめたジト目で立っている",
    image: "/characters/istp.png",
  },

  // ===== 人情派（S × F）：親しみやすく、多数派を味方にする =====
  {
    type: "ESFJ",
    name: "みんなの幹事",
    group: "人情派",
    catchphrase: "とりあえず、みんなの意見を聞こっか。",
    look: "ぽっちゃりした中年の女性。メガネをかけた地味な見た目で、エプロン姿。小さな旗を持ってにこにこ手を振っているが、目は少しだけ笑っていない",
    image: "/characters/esfj.png",
  },
  {
    type: "ESFP",
    name: "盛り上げ隊長",
    group: "人情派",
    catchphrase: "いいじゃん、楽しんだもん勝ち！",
    look: "中年の男性。メガネに、頭にネクタイを巻いている。サイズが少し小さいラメのジャケットを着て、カラオケのマイクを片手に、ぎこちなくウインクしている",
    image: "/characters/esfp.png",
  },
  {
    type: "ISFJ",
    name: "こっそり気配り番",
    group: "人情派",
    catchphrase: "あったかいお茶、いる？",
    look: "物腰やわらかな初老の男性。メガネに、くたびれたカーディガン姿。湯のみをのせたおぼんを両手で持ち、遠慮がちにほほえんでいる（でも内心ちょっとめんどくさそう）",
    image: "/characters/isfj.png",
  },
  {
    type: "ISFP",
    name: "マイペース絵描き",
    group: "人情派",
    catchphrase: "わたしは、これが好きだから。",
    look: "若い男性。マッシュルームカットにベレー帽、黒ぶちメガネ。絵の具の付いたスウェット姿で、パレットと絵筆を持って、「わかってないな」という顔で首をかしげている",
    image: "/characters/isfp.png",
  },
];

/**
 * タイプ（例："INTJ"）から、キャラを探す。小文字でもよい。
 * 見つからないとき（タイプが4文字でない など）は undefined。
 */
export function characterOf(type: string): Character | undefined {
  const key = type.trim().toUpperCase();
  return CHARACTERS.find((character) => character.type === key);
}
