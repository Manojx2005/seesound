// Japanese label, explanation and method for every sound parameter in src/sound/registry.js.
// The registry keeps the English text (and the ids used in review files); this only changes what is shown.
import { getLang } from './index.js';

const P = (label, explain, method) => Object.freeze({ label, explain, method });

const FIXED = Object.freeze({
  'level.rms': P('信号レベル', 'デジタル音声信号の平均的な強さ。', 'モノラル化したサンプルの二乗平均平方根（RMS）。直流成分を含みます。'),
  'rhythm.beat': P('ビート', 'この音源で規則的な拍が来る位置。', 'スペクトルフラックスからテンポと位相を求め、少し先読みして推定します。'),
  'rhythm.tempo': P('テンポ', '拍の速さの推定値。', '各拍節レベルでの自己相関とオンセットの一致度から求めます。半分・倍のテンポの候補も表示します。'),
  'harmony.chord': P('コード', '現在の音に最も合うコード。テンションやベース音（転回形）も含みます。', 'チューニング補正したクロマとベースの手がかりを、三和音・セブンス・サスペンデッド・パワーコードと照合し、1秒間のビタビ窓で平滑化します。'),
  'harmony.key': P('キー', '音楽が落ち着く中心の調（主音と長調・短調）。', '蓄積したチューニング補正済みクロマと、長調・短調のキープロファイルとの相関で求めます。'),
  'pitch.classes[12]': P('ピッチクラス', '12の音名それぞれが、全オクターブを通してどれだけ強く鳴っているか。', '補間した FFT ピークのエネルギーを、チューニング補正後に最も近いピッチクラスへ割り当てます。'),
  'style.genre': P('ジャンル', '簡易モデルが最も強く感じている音楽スタイル。', '既存の「音楽らしさ」とジャンルのしきい値を使った AudioSet のジャンルスコア。'),
  'style.detail': P('詳細スタイル', '詳細分類モデル（MAEST）による具体的なジャンルとスタイル。', '直近30秒間の MAEST Discogs スタイルスコアの最上位。'),
  'level.loudnessMomentary': P('瞬時ラウドネス', '直近0.4秒間の聴感上の音の大きさ（デジタル入力基準）。', 'BS.1770-4 の K 特性で重み付けしたモノラルのパワー。100 ms ごとに更新します。'),
  'level.loudnessShortTerm': P('短時間ラウドネス', '直近3秒間の聴感上の音の大きさ（デジタル入力基準）。', 'BS.1770-4 の K 特性で重み付けしたモノラルのパワー。100 ms ごとに更新します。'),
  'level.accent': P('音量アクセント', '約6 dB 以上の急な音量の上昇。', '瞬時ラウドネスに使う K 特性パワーのピーク検出。直前20 ms と比較します。'),
  'level.dynamics': P('ラウドネスレンジ', '最近の音量の振れ幅と、ピーク対平均の比（クレストファクター）。', 'ゲート付き EBU Tech 3342 ラウドネスレンジ（3秒ブロックの10%〜95%点）と0.4秒のクレストファクター。'),
  'timbre.spectralCentroid': P('スペクトルの明るさ', '音の周波数成分の重心。値が高いほど明るい音に聞こえます。', '元のサンプルレートでの 2048 点ハン窓 FFT による振幅加重平均周波数。20 Hz 未満は除外します。'),
  'timbre.harmonicity': P('調和性', '音のうち、はっきりした音高をもって繰り返す部分の割合。高いほど楽音的です。', '正規化自己相関のピークから求めた調波対雑音比（HNR）と、基本周波数の整数倍付近のスペクトルエネルギー。'),
  'timbre.percussiveLoudness': P('打楽器成分の大きさ', '全体に対する打楽器的な成分の大きさ。0 に近いほど打楽器が多い。', '時間・周波数方向のメディアン HPSS（ソフトマスク）と K 特性パワー。約100 ms の先読みがあります。'),
  'timbre.richness': P('倍音の豊かさ', '聞こえる倍音の数と、その強さの分布。', '最も強い倍音から 40 dB 以内の倍音を数えます。トライスティミュラスは基音・第2〜4倍音・第5倍音以上の3グループです。'),
  'timbre.flatness': P('スペクトル平坦度', '雑音っぽいか楽音的かの指標。0に近いほど純音、1に近いほどノイズ。', '100 Hz〜12 kHz の平滑化スペクトルパワーにおける幾何平均と算術平均の比。'),
  'timbre.rolloff': P('スペクトルロールオフ', 'スペクトルエネルギーの85%が収まる上限周波数。', '2048点ハン窓スペクトルの累積パワーが85%に達する補間周波数。'),
  'timbre.bands[7]': P('7帯域エネルギー', '超低域から超高域まで7つの周波数帯域の強さ。', 'パーセバル補正した20 Hz〜ナイキスト周波数の7オクターブ帯域 dBFS エネルギー。'),
  'timbre.mfcc[13]': P('音色の指紋（MFCC）', 'スペクトル包絡を13個の数値に要約した特徴量。', '40帯域の三角メルフィルタバンク対数エネルギーに対する正規直交 DCT-II。'),
  'timbre.attack': P('立ち上がりの鋭さ', '音の出だしが静かな状態から最大まで立ち上がる速さ。', '1 ms RMS 包絡が10%から90%へ立ち上がる時間の常用対数。'),
  'timbre.distortion': P('歪み・粗さ', 'クリーンな音と比べてどれだけ歪みやザラつきがあるか。', 'クレスト比の圧縮と高次倍音の割合に、AudioSet の Distortion スコアを組み合わせます。'),
  'timbre.roughness': P('感覚的粗さ', '近い周波数どうしのうなりによるザラつき。', '目立つスペクトルピーク間の Sethares / Plomp–Levelt 臨界帯域うなり和。'),
  'timbre.sharpness': P('鋭さ（シャープネス）', '高周波による聴感上の鋭さ（acum）。', '24バーク帯域の特定ラウドネスに基づく DIN 45692 / Zwicker シャープネス（1 kHz = 1 acum 基準）。'),
  'rhythm.onsetRate': P('発音の頻度', '新しい音の出だしや打撃がどれくらいの頻度で来るか。', '適応的なスペクトルフラックスの正のピークを2秒間数えます。'),
  'rhythm.pulseClarity': P('拍の明瞭さ', '音の出だしが規則的な拍にどれだけはっきり揃っているか。', '選んだテンポでの正規化自己相関の強さ。予測した拍にオンセットが無い場合は値を下げます。'),
  'rhythm.beatStrength': P('ビートの強さ', '直近に測定したビートの打撃の強さ。', '拍付近の短時間エネルギーを、最近の最も強い打撃と比べた値。予測した拍の直後に更新します。'),
  'rhythm.syncopation': P('シンコペーション', '拍と拍の間に来るオンセットのエネルギーの割合。', '選んだ拍のグリッドから外れたオンセットエネルギーの割合。'),
  'rhythm.meter': P('拍子', '拍が3拍子（3/4）か4拍子（4/4）のどちらにまとまっているか。', '3拍周期と4拍周期での小節レベルの自己相関と強拍のコントラストを比較します。'),
  'tuning.offsetCents': P('チューニングのずれ', 'A = 440 Hz を基準に、音高が最も近い音名からどれだけ上下にずれているか。', '確信度の高いスペクトルピークを最大24秒間、円周平均したもの（1セントのヒステリシス付き）。'),
  'notes.events': P('音符イベント', '今鳴っている音、終わったばかりの音、それぞれの開始時刻。', 'Basic Pitch を重なり窓で適用し、チューニング補正とヒステリシスを加えます。モデルが使えない場合はスペクトル推定を使います。'),
  'notes.name': P('音名', '鳴っている音の名前。調に合わせた綴り（♯/♭）で表示します。', '五度圏上の位置と旋律の方向で綴りを決めます。調がはっきりしない場合は ♯ を使い、綴りの確信度を下げます。'),
  'pitch.height': P('音の高さ', '全体として音域が高いか低いか。', '鳴っている音符のラウドネス加重平均。音符が得られない間は、確信度の低いスペクトル推定で補います。'),
  'pitch.melody': P('メロディ音高', '有声の主旋律が鳴っているときの中心音高。', 'ヒステリシスとオクターブ飛び抑制付きの周期性追跡。多声モデルがある場合は最上声で補正します。'),
  'pitch.contour': P('メロディの輪郭', 'メロディが上行しているか下行しているかとその速さ。', '直近1.2秒間の有声メロディ音高の線形回帰傾き（半音/秒）。'),
  'pitch.vibrato': P('ビブラート', '持続音の周期的な音高の揺れの速さと深さ。', '線形傾向を除いた有声ピッチ軌跡の 3.5〜8.5 Hz 自己相関。'),
  'pitch.bass': P('ベース音', '最も低く目立つ音。コードのルートと異なる場合があります。', '長めのスペクトル窓から求めた、チューニング補正済みの最も低い基本周波数。55〜250 Hz のベース用クロマを別に使います。'),
  'space.pan': P('ステレオ定位', 'ステレオ信号の左右のエネルギーバランス（−1が左、+1が右）。', 'モノラル化前のステレオ左右チャンネルの定電力バランス。'),
  'space.width': P('ステレオの広がり', 'モノラル的な狭さ（0）から広がりのあるステレオ（1）までの幅。', '左右レベル補正付きのチャンネル間無相関度（1 − r）。'),
  'space.reverb': P('残響感', '乾いた音（0）か響きの豊かな空間（1）かの推定。', '減衰尾部の傾きから求めた残響時間推定と AudioSet の残響スコアを統合します。'),
  'structure.novelty': P('セクションの変化度', '和声・音色・音量が直前にどれだけ大きく変化したか。', '直前4秒間と直近1.5秒間のクロマ・帯域・ラウドネス特徴の距離。'),
  'structure.energyTrend': P('エネルギーの推移', '曲が盛り上がっている（+1）か落ち着いている（−1）かの傾向。', '直近8秒間のラウドネス・発音頻度・明るさの線形傾きを統合します。'),
  'harmony.keyClarity': P('キーの明瞭さ', 'ひとつの調が他の候補と比べてどれだけはっきりしているか。', '1位の調の相関と、2位の候補との差を組み合わせます。'),
  'harmony.mode': P('長調・短調のバランス', 'マイナスは短調寄り、プラスは長調寄り。', '最も強い長調と短調のキープロファイル相関の差。'),
  'harmony.intervals': P('音程', '同時に鳴っている2音の間の距離。', '鳴っている音符のベロシティで重み付けしたピッチクラス間の音程。音符が得られない間はスペクトルの音高を使います。'),
  'harmony.consonance': P('協和度', '近い周波数どうしが滑らかに響くか、濁って響くか。', 'Sethares / Plomp–Levelt 曲線による感覚的な粗さの逆数。弱い方の部分音で重み付けします。'),
  'harmony.tension': P('調的緊張', '今のコードが主調からどれだけ離れて感じられるか。', 'トーナル・インターバル空間での、主音中心の調ベクトルからのコードの距離。調に無い音にはペナルティを加えます。'),
  'harmony.changeRate': P('コードの変化頻度', '直近8秒間でどれくらい頻繁に和声が変わるか。', 'ルートまたはコードの種類の変化を数えます。ベースの転回だけでは同じコードとみなします。'),
  'affect.valence': P('感情価（快・不快）', '音楽の感情がネガティブかポジティブか。', '読み込まれていれば CLAP 音声埋め込みに対する線形回帰。無い場合はムード・長短・ラウドネスからの低確信度の推定。'),
  'affect.arousal': P('覚醒度', '落ち着いて静かか、エネルギッシュで激しいか。', '読み込まれていれば CLAP 音声埋め込みに対する線形回帰。無い場合はラウドネス・発音頻度・テンポ・ムードからの低確信度の推定。'),
});

const DESCRIPTORS = Object.freeze({
  warm: '温かい', bright: '明るい', dark: '暗い', dreamy: '夢のような', aggressive: '攻撃的',
  smooth: 'なめらか', metallic: '金属的', airy: '空気感のある',
});

const AST_LABELS = Object.freeze({
  'Happy music': '楽しい音楽', 'Sad music': '悲しい音楽', 'Tender music': '優しい音楽', 'Exciting music': '興奮する音楽',
  'Angry music': '怒りの音楽', 'Scary music': '怖い音楽', 'Funny music': 'おどけた音楽',
  Singing: '歌声', 'Male singing': '男性の歌声', 'Female singing': '女性の歌声', 'Child singing': '子どもの歌声',
  Choir: '合唱', Rapping: 'ラップ', Speech: '話し声', Humming: 'ハミング',
  'Musical instrument': '楽器', 'Plucked string instrument': '撥弦楽器', Guitar: 'ギター', 'Electric guitar': 'エレキギター',
  'Bass guitar': 'ベースギター', 'Acoustic guitar': 'アコースティックギター', 'Steel guitar, slide guitar': 'スチールギター / スライドギター',
  Banjo: 'バンジョー', Sitar: 'シタール', Mandolin: 'マンドリン', Zither: 'ツィター', Ukulele: 'ウクレレ',
  'Keyboard (musical)': '鍵盤楽器', Piano: 'ピアノ', 'Electric piano': 'エレクトリックピアノ', Organ: 'オルガン',
  'Electronic organ': '電子オルガン', 'Hammond organ': 'ハモンドオルガン', Synthesizer: 'シンセサイザー', Sampler: 'サンプラー',
  Harpsichord: 'チェンバロ', Percussion: '打楽器', 'Drum kit': 'ドラムセット', 'Drum machine': 'ドラムマシン', Drum: 'ドラム',
  'Snare drum': 'スネアドラム', 'Bass drum': 'バスドラム', Timpani: 'ティンパニ', Tabla: 'タブラ', Cymbal: 'シンバル',
  'Hi-hat': 'ハイハット', 'Wood block': 'ウッドブロック', Tambourine: 'タンバリン', 'Rattle (instrument)': 'ラトル',
  Maraca: 'マラカス', Gong: 'ゴング', 'Tubular bells': 'チューブラーベル', 'Mallet percussion': '鍵盤打楽器',
  'Marimba, xylophone': 'マリンバ / 木琴', Glockenspiel: 'グロッケンシュピール', Vibraphone: 'ビブラフォン',
  Steelpan: 'スティールパン', Orchestra: 'オーケストラ', 'Brass instrument': '金管楽器', 'French horn': 'ホルン',
  Trumpet: 'トランペット', Trombone: 'トロンボーン', 'Bowed string instrument': '擦弦楽器', 'String section': '弦楽セクション',
  'Violin, fiddle': 'バイオリン / フィドル', Cello: 'チェロ', 'Double bass': 'コントラバス',
  'Wind instrument, woodwind instrument': '管楽器 / 木管楽器', Flute: 'フルート', Saxophone: 'サックス',
  Clarinet: 'クラリネット', Harp: 'ハープ', Bell: 'ベル', 'Church bell': '教会の鐘', 'Jingle bell': 'ジングルベル',
  'Tuning fork': '音叉', Chime: 'チャイム', 'Wind chime': 'ウィンドチャイム', Harmonica: 'ハーモニカ',
  Accordion: 'アコーディオン', Bagpipes: 'バグパイプ', Didgeridoo: 'ディジュリドゥ', Shofar: 'ショファー',
  Theremin: 'テルミン', 'Singing bowl': 'シンギングボウル',
  Applause: '拍手', Cheering: '歓声', Crowd: '観客・人混み', Silence: '無音',
  'Speech between songs': '曲間のMC・話し声',
  Laughter: '笑い声', 'Alarm / siren': '警報・サイレン', Rain: '雨音', Thunder: '雷',
  Bird: '鳥の声', 'Traffic noise': '交通音',
});

function generated(param) {
  if (param.id.startsWith('descriptor.')) {
    const label = DESCRIPTORS[param.id.slice('descriptor.'.length)];
    if (!label) return null;
    return P(label, `音楽が「${label}」という性質にどれだけ合うか。`,
      `CLAP の音声埋め込みと、英語のテキストプロンプトとのコサイン類似度。（${param.method}）`);
  }
  const label = AST_LABELS[param.label];
  if (!label) return null;
  const isMood = param.id.startsWith('mood.');
  return P(label, isMood ? 'この音楽のムードにどれだけ似ているか。' : 'モデルがこの音をどれだけ強く聞き取っているか。',
    `AudioSet の独立したシグモイドスコア（${param.label}）。`);
}

/** { label, explain, method } for a registry parameter, in the current language. */
export function paramText(param) {
  if (getLang() !== 'ja') return param;
  const text = FIXED[param.id] ?? generated(param);
  return text ? { label: text.label, explain: text.explain, method: text.method } : param;
}

/** Short label for a parameter id (falls back to the id when unknown). */
export function paramLabel(param, id) {
  return param ? paramText(param).label : id;
}
