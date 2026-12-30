// The app opens in Japanese; most tests assert the English source text, so they start in English.
// Japanese rendering is covered in tests/i18n.test.jsx, which switches the language itself.
import { loadListening } from '../src/harmony/listening.js';
import { setLang } from '../src/ui/i18n/index.js';

setLang('en');
// The page fetches these after it is shown; tests that play a sound at once need them there.
await loadListening();
