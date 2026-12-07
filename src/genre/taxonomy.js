// Music genres the AudioSet-trained AST model can recognise, grouped into
// families. Label strings must match the model's id2label exactly
// (verified by tests/taxonomy.test.js against the real label list).
// Colours are placeholders until the colour-mapping data/design lands.

export const MUSIC_LABEL = 'Music';

export const FAMILIES = Object.freeze([
  { id: 'pop', name: 'Pop', color: '#ff5fa2', genres: ['Pop music', 'Independent music', 'Music for children'] },
  {
    id: 'rock', name: 'Rock', color: '#ff4b2b',
    genres: ['Rock music', 'Heavy metal', 'Punk rock', 'Grunge', 'Progressive rock', 'Rock and roll', 'Psychedelic rock', 'Ska'],
  },
  { id: 'urban', name: 'Hip hop & R&B', color: '#a35cff', genres: ['Hip hop music', 'Rhythm and blues', 'Soul music', 'Funk', 'Disco'] },
  {
    id: 'electronic', name: 'Electronic', color: '#00c8ff',
    genres: ['Electronic music', 'House music', 'Techno', 'Dubstep', 'Drum and bass', 'Electronica', 'Electronic dance music', 'Trance music'],
  },
  { id: 'ambient', name: 'Ambient', color: '#4fe0b6', genres: ['Ambient music', 'New-age music'] },
  { id: 'jazz', name: 'Jazz & Blues', color: '#3b63ff', genres: ['Jazz', 'Swing music', 'Blues'] },
  { id: 'classical', name: 'Classical', color: '#ffc21a', genres: ['Classical music', 'Opera'] },
  { id: 'folk', name: 'Country & Folk', color: '#d08a3a', genres: ['Country', 'Bluegrass', 'Folk music', 'Traditional music'] },
  {
    id: 'world', name: 'World', color: '#ff8a1f',
    genres: ['Reggae', 'Middle Eastern music', 'Music of Latin America', 'Salsa music', 'Flamenco',
      'Music of Africa', 'Afrobeat', 'Music of Asia', 'Carnatic music', 'Music of Bollywood'],
  },
  { id: 'vocal', name: 'Vocal & Spiritual', color: '#f4ead2', genres: ['Vocal music', 'A capella', 'Christian music', 'Gospel music'] },
].map((family) => Object.freeze({ ...family, genres: Object.freeze([...family.genres]) })));

export const GENRE_LABELS = Object.freeze(FAMILIES.flatMap((family) => family.genres));

export const RELEVANT_LABELS = Object.freeze([MUSIC_LABEL, ...GENRE_LABELS]);

const FAMILY_BY_GENRE = new Map(FAMILIES.flatMap((family) => family.genres.map((genre) => [genre, family])));

export function familyOf(genre) {
  return FAMILY_BY_GENRE.get(genre) ?? null;
}

/** Shorter display names ("Rock music" → "Rock"). */
export function displayName(genre) {
  return genre.replace(/ music$/, '');
}
