// Importing this gives corpus.js its songs (110 kB compressed). The page gets it with listeningParts.js, scripts import it themselves.
import { setCorpus } from './corpus.js';
import data from './patterns.json' with { type: 'json' };

setCorpus(data);
