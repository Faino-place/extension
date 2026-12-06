// The English model data is loaded by wink-model-data.mjs (a JSON module) before the library code below runs.
import './wink-model-data.mjs';
import winkNLP from 'wink-nlp';
import model from 'wink-eng-lite-web-model';
export const nlp = winkNLP(model, ['sbd', 'pos']);
export const its = nlp.its;
