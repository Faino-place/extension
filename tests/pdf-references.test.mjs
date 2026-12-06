import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {findPDFReferences,parseReferenceText} from '../src/lib/pdf-references.js';
import {pdfTextLines} from '../src/lib/pdf-metadata.js';

const pages=(...texts)=>texts.map((text,index)=>({pageNumber:index+1,text}));
const foster='Foster, A. & Ford, N. (2003). Serendipity and Information Seeking: An Empirical Study. Journal of Documentation, 59(3), 321-340.';
const makriA='Makri, S. & Blandford, A. (2012a). Coming Across Information Serendipitously: Part 1 – A Process Model. Journal of Documentation, 68(5), 684-705.';
const makriB='Makri, S. & Blandford, A. (2012b). Coming Across Information Serendipitously: Part 2 – A Classification Framework. Journal of Documentation, 68(5), 706-724.';
const rieh='[48] Soo Young Rieh, Kevyn Collins-Thompson, Preben Hansen, and Hye Jung Lee. 2016. Towards searching as a learning process: A review of current perspectives and future directions. Journal of Information Science 42, 1 (2016), 19–34.';
const rosset='[49] Corbin Rosset, Chenyan Xiong, Xia Song, Daniel Campos, Nick Craswell, Saurabh Tiwary, and Paul Bennett. 2020. Leading Conversational Search by Suggesting Useful Questions. In Proceedings of The Web Conference 2020 (Taipei, Taiwan) (WWW ’20). Association for Computing Machinery, New York, NY, USA,1160–1170. https://doi.org/10.1145/3366423.3380193';

test('only bibliography content under an explicit heading is matched',()=>{
  assert.deepEqual(findPDFReferences(pages(foster),'Foster & Ford,2003'),[]);
  const source=pages(`${foster}\nReferences\n${makriA}\nAppendix A\n${foster}`);
  assert.deepEqual(findPDFReferences(source,'Foster & Ford,2003'),[]);
  assert.equal(findPDFReferences(source,'Makri & Blandford (2012a)').length,1);
});
test('wrapped APA entry supplies literal authors/title/year and retains its full text',()=>{
  const source=pages(`Bibliography\n${foster.replace('Journal of Documentation','Journal of\nDocumentation')}`),before=structuredClone(source);
  const [value]=findPDFReferences(source,'Foster & Ford, 2003');
  assert.deepEqual(value.authors,['Foster, A.','Ford, N.']);assert.equal(value.title,'Serendipity and Information Seeking: An Empirical Study');assert.equal(value.year,'2003');assert.equal(value.citationLabel,'Foster & Ford (2003)');assert.equal(value.doi,'');assert.match(value.text,/Journal of\nDocumentation/);assert.deepEqual(source,before);
});
test('all explicitly selected surnames and the first-author order must agree',()=>{
  const source=pages(`References\n${foster}\nFoster, A. & Reed, N. (2003). A different paper about serendipity. Another Journal.`);
  assert.equal(findPDFReferences(source,'Foster & Ford,2003').length,1);
  for(const query of ['Ford & Foster,2003','Foster & Unknown,2003','Ford,2003','Foster & Ford,2004'])assert.deepEqual(findPDFReferences(source,query),[]);
});
test('multi-citation sentences return separate candidates; suffixes distinguish a and b',()=>{
  const source=pages(`REFERENCES\n${foster}\n${makriA}\n${makriB}`);
  const selected=findPDFReferences(source,'Earlier evidence (Foster & Ford, 2003; Makri & Blandford, 2012a/b) informed this work.');
  assert.equal(selected.length,3);assert.deepEqual(selected.slice(1).map(value=>value.yearSuffix),['a','b']);
  assert.equal(findPDFReferences(source,'Makri and Blandford (2012b)')[0].title,parseReferenceText(makriB).title);
  assert.equal(findPDFReferences(source,'Foster (2003) and Makri & Blandford (2012a)').length,2);
});
test('missing printed a/b suffix never creates an invented association',()=>{
  const source=pages(`References\n${makriA.replace('2012a','2012')}\n${makriB.replace('2012b','2012')}`);
  const results=findPDFReferences(source,'Makri & Blandford,2012a');assert.equal(results.length,2);
  for(const value of results){assert.equal(value.yearSuffix,undefined);assert.equal(value.match,'author-year-suffix-unavailable');assert.equal(value.citationLabel,'Makri & Blandford (2012)');}
});
test('cross-page author/title wrapping and repeated running headers do not split a reference',()=>{
  const source=[{pageNumber:8,height:800,lines:[{text:'Running title',y:780},{text:'References',y:750},{text:'Foster, A. &',y:40}]},{pageNumber:9,height:800,lines:[{text:'Running title',y:780},{text:'Ford, N. (2003). Serendipity and Information Seeking:',y:720},{text:'An Empirical Study. Journal of Documentation, 59(3), 321-340.',y:700},{text:'9',y:20}]}];
  const [value]=findPDFReferences(source,'Foster & Ford,2003');assert.equal(value.pageNumber,8);assert.equal(value.endPage,9);assert.equal(value.title,parseReferenceText(foster).title);assert.doesNotMatch(value.text,/Running title/);
});
test('numbered references and ranges match exact labels without assigning a guessed title',()=>{
  const source=pages('Literature Cited\n[11] First unresolved reference text.\n[12] Another unresolved reference text.\n[13] Third unresolved reference text.\n[14] Fourth unresolved reference text.');
  assert.deepEqual(findPDFReferences(source,'As discussed in [12,13–14].').map(value=>value.number),['12','13','14']);
  const [value]=findPDFReferences(source,'[12]');assert.equal(value.title,'');assert.deepEqual(value.authors,[]);assert.equal(value.year,'');assert.equal(value.citationLabel,'[12]');assert.match(value.text,/Another unresolved/);
});
test('the actual ACM reference formats parse full names, plain years, and literal DOI',()=>{
  const first=parseReferenceText(rieh),second=parseReferenceText(rosset);
  assert.equal(first.title,'Towards searching as a learning process: A review of current perspectives and future directions');assert.deepEqual(first.authors,['Soo Young Rieh','Kevyn Collins-Thompson','Preben Hansen','Hye Jung Lee']);assert.equal(first.year,'2016');assert.equal(first.citationLabel,'Rieh et al. (2016)');assert.equal(first.isReference,true);
  assert.equal(second.title,'Leading Conversational Search by Suggesting Useful Questions');assert.equal(second.authors.length,7);assert.equal(second.doi,'10.1145/3366423.3380193');assert.equal(second.year,'2020');assert.equal(second.text,rosset);
  const source=pages(`References\n${rieh}\n${rosset}`);assert.equal(findPDFReferences(source,'[48,49]').length,2);assert.equal(findPDFReferences(source,'Rosset et al.,2020')[0].number,'49');
});
test('a whole ACM reference can wrap the number, authors, and year onto separate lines',()=>{
  const value=rosset.replace('[49] ','[49]\n').replace('Chenyan Xiong, ','Chenyan Xiong,\n').replace('. 2020. ','.\n2020.\n');
  const [result]=findPDFReferences(pages(`References\n${value}`),'[49]');assert.equal(result.title,parseReferenceText(rosset).title);assert.equal(result.authors.length,7);assert.equal(result.doi,'10.1145/3366423.3380193');
});
test('inline citations and ordinary sentences are not parsed as a complete reference',()=>{
  for(const text of ['Foster & Ford,2003','(Makri and Blandford, 2012a)','These findings in 2016 were later reconsidered.','[12]']){
    const value=parseReferenceText(text);assert.equal(value.isReference,false);assert.equal(value.title,'');assert.deepEqual(value.authors,[]);assert.equal(value.year,'');assert.equal(value.text,text);
  }
});
test('ambiguous DOI text is left blank while a single literal DOI is normalized',()=>{
  assert.equal(parseReferenceText(foster+' https://doi.org/10.1234/UPPER.').doi,'10.1234/upper');
  assert.equal(parseReferenceText(foster+' doi:10.1234/one; doi:10.1234/two.').doi,'');
});
test('two-column row segments retain bibliography order and unique IDs',()=>{
  const rows=[{text:'References',x:30,segments:[{text:'References',x:30}]}];
  for(let i=1;i<=4;i++)rows.push({text:`[${i}] Left reference. [${i+4}] Right reference.`,segments:[{text:`[${i}] Left reference.`,x:30},{text:`[${i+4}] Right reference.`,x:330}]});
  const result=findPDFReferences([{pageNumber:4,width:600,lines:rows}],'[1-8]');assert.deepEqual(result.map(value=>value.number),['1','2','3','4','5','6','7','8']);assert.equal(new Set(result.map(value=>value.id)).size,8);
});
test('malformed, empty and image-only input safely returns no candidates',()=>{
  for(const value of [null,{},[],[null],pages('')])assert.deepEqual(findPDFReferences(value,'Foster,2003'),[]);
  assert.deepEqual(findPDFReferences(pages(`References\n${foster}`),null),[]);assert.deepEqual(findPDFReferences(pages(`References\n${foster}`),''),[]);
  assert.equal(parseReferenceText(null).isReference,false);
});
// The UCL preprint is a third-party paper, so the public copy of this repository leaves it out (FAI-186).
const uclPDF=new URL('./fixtures/pdf/real-ucl-makri.pdf',import.meta.url);
test('real bundled UCL PDF finds Foster/Ford and both genuinely unsuffixed Makri entries',{skip:!existsSync(uclPDF)&&'third-party PDF not included in this copy'},async()=>{
  globalThis.DOMMatrix ||= class {};globalThis.ImageData ||= class {};globalThis.Path2D ||= class {};
  await import('../src/lib/pdf-polyfills.js');const {getDocument,GlobalWorkerOptions}=await import('../vendor/pdfjs/pdf.mjs');
  GlobalWorkerOptions.workerSrc=new URL('../src/lib/pdf-worker.js',import.meta.url).href;
  const job=getDocument({data:new Uint8Array(await readFile(uclPDF)),isEvalSupported:false,useWasm:false,disableFontFace:true,verbosity:0});
  const pdf=await job.promise;
  try{
    const source=[];
    for(let number=Math.max(1,pdf.numPages-3);number<=pdf.numPages;number++){
      const page=await pdf.getPage(number),content=await page.getTextContent();source.push({pageNumber:number,width:page.view[2]-page.view[0],height:page.view[3]-page.view[1],lines:pdfTextLines(content.items)});page.cleanup();
    }
    const [value]=findPDFReferences(source,'Foster & Ford,2003');assert.equal(value.pageNumber,19);assert.equal(value.title,'Serendipity and Information Seeking: An Empirical Study');assert.equal(value.doi,'');assert.deepEqual(value.authors,['Foster, A.','Ford, N.']);
    const makri=findPDFReferences(source,'Makri & Blandford,2012a/b');assert.equal(makri.length,2);assert.ok(makri.every(value=>value.pageNumber===20&&value.match==='author-year-suffix-unavailable'));assert.match(makri[0].title,/Part 1/);assert.match(makri[1].title,/Part 2/);
    const [across]=findPDFReferences(source,'Beale,2007');assert.equal(across.pageNumber,18);assert.equal(across.endPage,19);assert.match(across.title,/Data Mining and Web Browsing$/);
  }finally{await pdf.destroy();}
});

test('looseReference reads title, authors and year from the styles HTML publishers print', async () => {
  const { looseReference } = await import('../src/lib/pdf-references.js');
  const vancouver = looseReference('3. Mattson WJ, Addy ND. Phytophagous insects as regulators of forest primary production. Science. 1975;190(4214):515–522.');
  assert.equal(vancouver.title, 'Phytophagous insects as regulators of forest primary production');
  assert.equal(vancouver.citationLabel, 'Mattson & Addy (1975)');
  const nature = looseReference('Jaskolski, M., Dauter, Z. & Wlodawer, A. A brief history of macromolecular crystallography, illustrated by a family tree and its Nobel fruits. FEBS J. 281, 3985–4009 (2014).');
  assert.equal(nature.title, 'A brief history of macromolecular crystallography, illustrated by a family tree and its Nobel fruits');
  assert.equal(nature.citationLabel, 'Jaskolski et al. (2014)');
  const pages = looseReference('3. Zaki AM, van Boheemen S, et al. : Isolation of a novel coronavirus from a man with pneumonia in Saudi Arabia. N Engl J Med. 2012;367(19):1814–20.');
  assert.equal(pages.year, '2012');
  assert.equal(pages.citationLabel, 'Zaki et al. (2012)');
  assert.equal(looseReference('R Ratcliff, Connectionist models of recognition memory: Constraints imposed by learning. Psychol Rev 97, 285–308 (1990).').citationLabel, 'Ratcliff (1990)');
  assert.deepEqual(looseReference('NCBI C toolkit[http://www.ncbi.nlm.nih.gov/IEB/ToolBox/SDKDOCS/INDEX.HTML]'), { title: '', authors: [], year: '', citationLabel: '' });
});

test('findListedReferences matches numbered and author-year citations against an HTML reference list', async () => {
  const { findListedReferences } = await import('../src/lib/pdf-references.js');
  const entries = ['Smith J, Lee K. A first study of trails. J Read. 2019;1:1–9.', 'Mattson WJ, Addy ND. Phytophagous insects as regulators of forest primary production. Science. 1975;190:515–522.', 'Jaskolski, M., Dauter, Z. & Wlodawer, A. A brief history of macromolecular crystallography. FEBS J. 281, 3985–4009 (2014).'].map((text, index) => ({ index, text }));
  assert.deepEqual(findListedReferences(entries, '2').map(item => item.entryIndex), [1]);
  assert.deepEqual(findListedReferences(entries, '[1, 3]').map(item => item.entryIndex), [0, 2]);
  assert.deepEqual(findListedReferences(entries, 'Jaskolski et al., 2014').map(item => item.entryIndex), [2]);
  assert.deepEqual(findListedReferences(entries, 'Mattson and Addy (1975)').map(item => item.entryIndex), [1]);
  assert.deepEqual(findListedReferences(entries, 'Nobody 2001'), []);
  assert.deepEqual(findListedReferences(entries, ''), []);
});
