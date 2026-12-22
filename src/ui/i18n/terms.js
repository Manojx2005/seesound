// Japanese names for music terms that come from data (genres, instruments, keys, references).
// Each helper returns the original English when English is selected or no translation exists.
import { getLang, translateWord } from './index.js';

const GENRES = Object.freeze({
  // Colour families
  Pop: 'ポップ', Rock: 'ロック', 'Hip hop & R&B': 'ヒップホップ & R&B', Electronic: 'エレクトロニック',
  Ambient: 'アンビエント', 'Jazz & Blues': 'ジャズ & ブルース', Classical: 'クラシック',
  'Country & Folk': 'カントリー & フォーク', World: 'ワールド', 'Vocal & Spiritual': 'ボーカル & 宗教音楽',
  // AudioSet genres (the quick model)
  'Pop music': 'ポップ', 'Independent music': 'インディーズ', 'Music for children': '子ども向けの音楽', 'Rock music': 'ロック',
  'Heavy metal': 'ヘヴィメタル', 'Punk rock': 'パンクロック', Grunge: 'グランジ', 'Progressive rock': 'プログレッシブロック',
  'Rock and roll': 'ロックンロール', 'Psychedelic rock': 'サイケデリックロック', Ska: 'スカ', 'Hip hop music': 'ヒップホップ',
  'Rhythm and blues': 'リズム＆ブルース', 'Soul music': 'ソウル', Soul: 'ソウル', Funk: 'ファンク', Disco: 'ディスコ', 'Electronic music': '電子音楽',
  'House music': 'ハウス', Techno: 'テクノ', Dubstep: 'ダブステップ', 'Drum and bass': 'ドラムンベース', Electronica: 'エレクトロニカ',
  'Electronic dance music': 'EDM', 'Trance music': 'トランス', 'Ambient music': 'アンビエント', 'New-age music': 'ニューエイジ',
  'Swing music': 'スウィング', 'Classical music': 'クラシック', Opera: 'オペラ', Country: 'カントリー', Bluegrass: 'ブルーグラス',
  'Folk music': 'フォーク', 'Traditional music': '伝統音楽', 'Middle Eastern music': '中東の音楽', 'Music of Latin America': 'ラテン音楽',
  'Salsa music': 'サルサ', Flamenco: 'フラメンコ', 'Music of Africa': 'アフリカの音楽', Afrobeat: 'アフロビート', 'Music of Asia': 'アジアの音楽',
  'Carnatic music': 'カルナータカ音楽', 'Music of Bollywood': 'ボリウッド音楽', 'Vocal music': '声楽', 'A capella': 'アカペラ',
  'Christian music': 'キリスト教音楽', 'Gospel music': 'ゴスペル',
  // Discogs top-level genres (MAEST)
  Blues: 'ブルース', 'Brass & Military': 'ブラス & 軍楽', "Children's": '子ども向け',
  'Folk, World, & Country': 'フォーク・ワールド・カントリー', 'Funk / Soul': 'ファンク / ソウル', 'Hip Hop': 'ヒップホップ',
  Jazz: 'ジャズ', Latin: 'ラテン', 'Non-Music': '音楽以外', Reggae: 'レゲエ', 'J-pop': 'J-POP', 'J-Pop': 'J-POP', 'Stage & Screen': '舞台・映画音楽',
});

/** Genre-family or Discogs genre name. Detailed style names (e.g. "City Pop") stay as they are. */
export const genreName = (name) => translateWord(name, GENRES);

const REFERENCES = Object.freeze({
  'reference/a4-440': 'A4（440 Hz）の正弦波',
  'reference/c-major': 'C メジャー（ハ長調）の三和音',
  'reference/click-120': '120 BPM のクリック',
  'reference/click-180': '180 BPM のクリック',
  'reference/lufs-minus-23': '1 kHz で −23 LUFS',
  'reference/a4-432': 'A4（432 Hz）の正弦波',
  'reference/harmony-cadence': 'セブンスを含む C メジャーの終止形',
});

export const referenceLabel = (clip) => (getLang() === 'ja' ? REFERENCES[clip.id] ?? clip.label : clip.label);

const VISUAL = Object.freeze({
  hue: '色相', lightness: '明度', saturation: '彩度', size: '大きさ', shape: '形', motion: '動き',
  height: '高さ', texture: '質感', intensity: '強さ', position: '位置', depth: '奥行き',
});
export const visualWord = (word) => translateWord(word, VISUAL);

const KEY_PATTERN = /^([A-G][♯♭#b]?) (major|minor)$/;
const MODES = Object.freeze({ major: 'メジャー', minor: 'マイナー' });

/** "C major" → "Cメジャー" in Japanese. Anything that is not a key label is returned unchanged. */
export function keyLabel(label) {
  if (getLang() !== 'ja' || typeof label !== 'string') return label;
  const match = KEY_PATTERN.exec(label);
  return match ? match[1] + MODES[match[2]] : label;
}
