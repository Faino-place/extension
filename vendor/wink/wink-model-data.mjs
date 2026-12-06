// The data files of wink-eng-lite-web-model 1.8.1, unmodified, loaded as JSON modules. wink-pos.mjs imports this file
// first; the model code inside it reads each file from globalThis.winkEnglishModels by name.
import core from './models/eng-core-web-model.json' with { type: 'json' };
import ner from './models/eng-ner-model.json' with { type: 'json' };
import sbd from './models/eng-sbd-model.json' with { type: 'json' };
import pos from './models/eng-pos-model.json' with { type: 'json' };
import negation from './models/eng-negation-model.json' with { type: 'json' };
import sa from './models/eng-sa-model.json' with { type: 'json' };
import cerMeta from './models/eng-cer-meta-model.json' with { type: 'json' };

globalThis.winkEnglishModels = {
  'eng-core-web-model.json': core,
  'eng-ner-model.json': ner,
  'eng-sbd-model.json': sbd,
  'eng-pos-model.json': pos,
  'eng-negation-model.json': negation,
  'eng-sa-model.json': sa,
  'eng-cer-meta-model.json': cerMeta,
};
