import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupDOI, DOI_LOOKUP_ORIGINS } from '../src/lib/doi-lookup.js';

// Reduced actual Crossref/DataCite responses captured in doi-lookup-research.json,
// 2026-09-18. Fields below retain the public records' original values.
const ucl = { DOI:'10.1002/asi.23200',type:'journal-article',title:['“Making my own luck”: Serendipity strategies and how to support them in digital information environments'],author:[{given:'Stephann',family:'Makri'},{given:'Ann',family:'Blandford'},{given:'Mel',family:'Woods'},{given:'Sarah',family:'Sharples'},{given:'Deborah',family:'Maxwell'}],published:{'date-parts':[[2014,3,5]]},'published-print':{'date-parts':[[2014,11]]},score:82.003555};
const acl = { DOI:'10.18653/v1/2024.findings-emnlp.516',type:'proceedings-article',title:['Knowledge Navigator: LLM-guided Browsing Framework for Exploratory Search in Scientific Literature'],author:[{given:'Uri',family:'Katz'},{given:'Mosh',family:'Levy'},{given:'Yoav',family:'Goldberg'}],published:{'date-parts':[[2024]]},score:85.10884};
const arxiv = {doi:'10.48550/arxiv.1610.02484',creators:[{name:'Gabora, Liane',givenName:'Liane',familyName:'Gabora'}],titles:[{title:'Honing Theory: A Complex Systems Framework for Creativity'}],publisher:'arXiv',publicationYear:2016,types:{resourceType:'Article',resourceTypeGeneral:'Text'},url:'https://arxiv.org/abs/1610.02484',relatedIdentifiers:[],state:'findable'};
const input = record => ({title:record.title[0],authors:record.author.map(value=>`${value.given} ${value.family}`),year:String(record.published['date-parts'][0][0]),url:'https://publisher.example/article.pdf'});
const response = value => new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
const mock = (items=[],data=[]) => async url => response(new URL(url).hostname==='api.crossref.org'?{message:{items}}:{data});

test('public origins are fixed; actual ACL record matches by bibliographic evidence',async()=>{
  assert.deepEqual(DOI_LOOKUP_ORIGINS,['https://api.crossref.org/*','https://api.datacite.org/*']);
  const result=await lookupDOI(input(acl),{fetchImpl:mock([acl])});
  assert.equal(result.status,'matched');assert.equal(result.candidate.doi,acl.DOI);assert.equal(result.candidate.confidence,'high');
  assert.deepEqual(result.candidate.evidence,['exact-title','authors-match','year-match']);
});
test('actual UCL published title matches; visible manuscript title variation remains a candidate',async()=>{
  const fetchImpl=mock([ucl]);
  assert.equal((await lookupDOI(input(ucl),{fetchImpl})).status,'matched');
  const result=await lookupDOI({...input(ucl),title:'Strategies for Seeking Serendipity and how to Support them in Digital Information Environments'},{fetchImpl});
  assert.equal(result.status,'candidates');assert.equal(result.candidates[0].doi,ucl.DOI);assert.ok(result.candidates[0].evidence.includes('similar-title'));
});
test('wrong high-score first hit cannot displace the matching second record',async()=>{
  const wrong={...ucl,score:999999};
  const result=await lookupDOI(input(acl),{fetchImpl:mock([wrong,{...acl,score:0.01}])});
  assert.equal(result.status,'matched');assert.equal(result.candidate.doi,acl.DOI);
});
test('multiple plausible versions are candidates; a linked preprint never silently replaces the article',async()=>{
  const near={...acl,DOI:'10.9999/another-version',type:'posted-content',title:[acl.title[0]+' (extended version)']};
  assert.equal((await lookupDOI(input(acl),{fetchImpl:mock([acl,near])})).status,'candidates');
  assert.equal((await lookupDOI(input(acl),{fetchImpl:mock([{...acl,relation:{'has-preprint':[{id:'10.9999/preprint'}]}}])})).status,'candidates');
});
test('missing author or year cannot yield an automatic bibliographic match',async()=>{
  const a=await lookupDOI({...input(acl),authors:[]},{fetchImpl:mock([acl])});
  const b=await lookupDOI({...input(acl),year:''},{fetchImpl:mock([acl])});
  assert.equal(a.status,'candidates');assert.equal(b.status,'candidates');
});
test('author initials conflict rejects an otherwise exact title; publication year mismatch stays unconfirmed',async()=>{
  assert.equal((await lookupDOI({...input(acl),authors:['Other Katz']},{fetchImpl:mock([acl])})).status,'not-found');
  assert.equal((await lookupDOI({...input(acl),year:'2023'},{fetchImpl:mock([acl])})).status,'candidates');
  assert.equal((await lookupDOI({...input(acl),year:'2023'},{fetchImpl:mock([{...acl,'published-online':{'date-parts':[[2023]]}}])})).status,'matched');
});
test('punctuation normalization permits exact title agreement without partial title matching',async()=>{
  const result=await lookupDOI({...input(ucl),title:'Making my own luck — Serendipity strategies and how to support them in digital information environments',authors:['Makri, S.','Blandford, A.']},{fetchImpl:mock([ucl])});
  assert.equal(result.status,'matched');
});
test('full given-name collisions are not treated as matching initials',async()=>{
  const record={...acl,author:[{given:'Jane',family:'Smith'}]};
  const fetchImpl=mock([record]);
  assert.equal((await lookupDOI({...input(record),authors:['John Smith']},{fetchImpl})).status,'not-found');
  assert.equal((await lookupDOI({...input(record),authors:['J. Smith']},{fetchImpl})).status,'matched');
  assert.equal((await lookupDOI({...input(record),authors:['Jane Smith']},{fetchImpl})).status,'matched');
});
test('corrections, book reviews, components and unknown resource types are excluded',async()=>{
  for(const record of [{...acl,type:'peer-review'},{...acl,type:'component'},{...acl,title:['Correction: '+acl.title[0]]},{...acl,title:['Book review: '+acl.title[0]]}]){
    assert.equal((await lookupDOI(input(acl),{fetchImpl:mock([record])})).status,'not-found');
  }
});
test('no network for an existing DOI, invalid title or already aborted request',async()=>{
  const fetchImpl=()=>{throw new Error('must not be called');};
  assert.equal((await lookupDOI({...input(acl),doi:'10.9999/my-choice'},{fetchImpl})).reason,'doi-present');
  assert.equal((await lookupDOI({title:'Checking your browser'},{fetchImpl})).status,'not-found');
  const controller=new AbortController();controller.abort();
  assert.equal((await lookupDOI(input(acl),{fetchImpl,signal:controller.signal})).reason,'aborted');
});
test('only bounded public bibliographic fields are sent; notes, source quotes and URL secrets are absent',async()=>{
  const calls=[];const fetchImpl=async(url,options)=>{calls.push({url,options});return response({message:{items:[acl]}});};
  await lookupDOI({...input(acl),url:'https://private.example/token-SECRET',quote:'QUOTE-SECRET',abstract:'BODY-SECRET',notes:'NOTE-SECRET',source:{quote:'SOURCE-SECRET'}},{fetchImpl});
  assert.equal(calls.length,1);assert.doesNotMatch(calls[0].url,/SECRET|private\.example/);
  const query=new URL(calls[0].url);assert.equal(query.searchParams.get('rows'),'5');assert.ok(query.searchParams.has('query.bibliographic'));
  assert.equal(calls[0].options.credentials,'omit');assert.equal(calls[0].options.referrerPolicy,'no-referrer');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.body,undefined);
});
test('verified arXiv identity takes precedence over journal search and preserves version label',async()=>{
  const calls=[];const fetchImpl=async url=>{calls.push(url);return response({data:{attributes:arxiv}});};
  const result=await lookupDOI({title:arxiv.titles[0].title,authors:['Liane Gabora'],year:'2016',url:'https://arxiv.org/pdf/1610.02484v2.pdf'},{fetchImpl});
  assert.equal(calls.length,1);assert.equal(new URL(calls[0]).hostname,'api.datacite.org');
  assert.equal(result.status,'matched');assert.equal(result.candidate.doi,arxiv.doi);assert.equal(result.candidate.identity,'arxiv');assert.equal(result.candidate.version,'v2');assert.equal(result.candidate.type,'posted-content');
});
test('arXiv published-note year2017 versus registry2016 is an explicit candidate, never automatic mixing',async()=>{
  const result=await lookupDOI({title:arxiv.titles[0].title,authors:['Liane Gabora'],year:'2017',url:'https://arxiv.org/abs/1610.02484'},{fetchImpl:async()=>response({data:{attributes:arxiv}})});
  assert.equal(result.status,'candidates');assert.equal(result.candidates[0].year,'2016');assert.ok(result.candidates[0].evidence.includes('year-differs'));
});
test('arXiv inferred DOI is never returned when registry DOI or URL is not verified',async()=>{
  for(const record of [{...arxiv,doi:'10.9999/wrong'},{...arxiv,url:'https://arxiv.org/abs/9999.99999'},null]){
    let calls=0;const result=await lookupDOI({url:'https://arxiv.org/pdf/1610.02484'},{fetchImpl:async()=>{calls++;return response({data:record?{attributes:record}:null});}});
    assert.equal(result.status,'not-found');assert.equal(calls,1);
  }
});
test('DataCite fallback confirms scholarly metadata and never runs when Crossref already has a candidate',async()=>{
  const record={...arxiv,doi:'10.9999/datacite',titles:[{title:acl.title[0]}],creators:acl.author.map(author=>({givenName:author.given,familyName:author.family,name:`${author.given} ${author.family}`})),publicationYear:2024,types:{resourceTypeGeneral:'JournalArticle'}};
  const result=await lookupDOI(input(acl),{fetchImpl:mock([],[{attributes:record}])});assert.equal(result.status,'matched');assert.equal(result.candidate.source,'DataCite');
  let calls=0;await lookupDOI({...input(acl),authors:[]},{fetchImpl:async()=>{calls++;return response({message:{items:[acl]}});}});assert.equal(calls,1);
});
test('memory cache avoids repeat queries and caller edits cannot corrupt cached evidence',async()=>{
  let calls=0;const fetchImpl=async()=>{calls++;return response({message:{items:[acl]}});};
  const first=await lookupDOI(input(acl),{fetchImpl});first.candidate.doi='10.9999/edited';
  const second=await lookupDOI(input(acl),{fetchImpl});assert.equal(second.candidate.doi,acl.DOI);assert.equal(calls,1);
});
test('429 Retry-After is respected on the next lookup, with no immediate provider retry',async()=>{
  const calls=[];const fetchImpl=async url=>{calls.push(new URL(url).hostname);return new URL(url).hostname==='api.crossref.org'?new Response('',{status:429,headers:{'retry-after':'60'}}):response({data:[]});};
  assert.equal((await lookupDOI(input(acl),{fetchImpl})).status,'unavailable');
  assert.equal((await lookupDOI(input(ucl),{fetchImpl})).status,'unavailable');
  assert.equal(calls.filter(host=>host==='api.crossref.org').length,1);
});
test('network errors, oversized responses and malformed JSON stay unavailable',async()=>{
  for(const fetchImpl of [async()=>{throw new Error('offline');},async()=>new Response('x'.repeat(513000),{headers:{'content-length':'513000'}}),async()=>new Response('not json'),async()=>response({unexpected:true})]){
    assert.equal((await lookupDOI(input(acl),{fetchImpl})).status,'unavailable');
  }
});
test('caller abort returns promptly even if the network implementation never settles',async()=>{
  const controller=new AbortController(),start=Date.now();setTimeout(()=>controller.abort(),25);
  const result=await lookupDOI(input(acl),{fetchImpl:()=>new Promise(()=>{}),signal:controller.signal});
  assert.equal(result.status,'unavailable');assert.ok(Date.now()-start<500);
});
test('a nonresponsive request has an enforced timeout without depending on fetch abort support',async()=>{
  const start=Date.now();let calls=0;
  const result=await lookupDOI(input(acl),{fetchImpl:()=>++calls===1?new Promise(()=>{}):Promise.resolve(response({data:[]}))});
  assert.equal(result.status,'unavailable');assert.ok(Date.now()-start>=4500);assert.ok(Date.now()-start<9000);
});
test('concurrent distinct lookups are serialized and rate-spaced',async()=>{
  const times=[];const fetchImpl=async url=>{times.push(Date.now());const query=new URL(url).searchParams.get('query.bibliographic');return response({message:{items:[query.includes('Knowledge Navigator')?acl:ucl]}});};
  const results=await Promise.all([lookupDOI(input(acl),{fetchImpl}),lookupDOI(input(ucl),{fetchImpl})]);
  assert.ok(results.every(result=>result.status==='matched'));assert.ok(times[1]-times[0]>=300);
});
test('aborting a queued lookup cannot allow a later request to bypass an active fetch',async()=>{
  let active=0,maxActive=0,calls=0;const controller=new AbortController();
  const fetchImpl=async()=>{active++;maxActive=Math.max(maxActive,active);if(++calls===1)await new Promise(resolve=>setTimeout(resolve,600));active--;return response({message:{items:[acl]}});};
  const first=lookupDOI(input(acl),{fetchImpl});
  const canceled=lookupDOI(input(ucl),{fetchImpl,signal:controller.signal});
  const last=lookupDOI({...input(acl),authors:['U. Katz']},{fetchImpl});
  setTimeout(()=>controller.abort(),25);
  assert.equal((await canceled).status,'unavailable');
  await Promise.all([first,last]);assert.equal(maxActive,1);assert.equal(calls,2);
});
