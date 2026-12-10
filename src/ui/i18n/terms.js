// Japanese names for music terms that come from data (genres, instruments, keys, references).
// Each helper returns the original English when English is selected or no translation exists.
import { getLang, translateWord } from './index.js';

const GENRES = Object.freeze({
  // Colour families
  Pop: 'ポップ', Rock: 'ロック', 'Hip hop & R&B': 'ヒップホップ & R&B', Electronic: 'エレクトロニック',
  Ambient: 'アンビエント', 'Jazz & Blues': 'ジャズ & ブルース', Classical: 'クラシック',
  'Country & Folk': 'カントリー & フォーク', World: 'ワールド', 'Vocal & Spiritual': 'ボーカル & 宗教音楽',
  // Discogs top-level genres (MAEST)
  Blues: 'ブルース', 'Brass & Military': 'ブラス & 軍楽', "Children's": '子ども向け',
  'Folk, World, & Country': 'フォーク・ワールド・カントリー', 'Funk / Soul': 'ファンク / ソウル', 'Hip Hop': 'ヒップホップ',
  Jazz: 'ジャズ', Latin: 'ラテン', 'Non-Music': '音楽以外', Reggae: 'レゲエ', 'Stage & Screen': '舞台・映画音楽',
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

// Traditional Japanese key names: ハ長調 = C major, 嬰ヘ短調 = F♯ minor, 変ロ長調 = B♭ major.
const KEY_TONICS = Object.freeze({
  C: 'ハ', 'C♯': '嬰ハ', 'D♭': '変ニ', D: 'ニ', 'D♯': '嬰ニ', 'E♭': '変ホ', E: 'ホ', F: 'ヘ', 'F♯': '嬰ヘ',
  'G♭': '変ト', G: 'ト', 'G♯': '嬰ト', 'A♭': '変イ', A: 'イ', 'A♯': '嬰イ', 'B♭': '変ロ', B: 'ロ',
});
const KEY_PATTERN = /^([A-G][♯♭#b]?) (major|minor)$/;

/** "C major" → "ハ長調（C major）" in Japanese. Anything that is not a key label is returned unchanged. */
export function keyLabel(label) {
  if (getLang() !== 'ja' || typeof label !== 'string') return label;
  const match = KEY_PATTERN.exec(label);
  if (!match) return label;
  const tonic = KEY_TONICS[match[1].replace('#', '♯').replace(/^([A-G])b$/, '$1♭')];
  if (!tonic) return label;
  return `${tonic}${match[2] === 'major' ? '長調' : '短調'}（${label}）`;
}
