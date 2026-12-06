import test from 'node:test';
import assert from 'node:assert/strict';
import * as view from '../src/lib/trail-view.js';
import { buildLibrary } from './fixtures/library.mjs';
import { projectLibrary } from '../src/lib/v2/projection.js';

// Saved with real commands, in this order; the view is what the panel receives. Test IDs map to saved IDs.
async function fixture() {
  const { library, ids } = await buildLibrary({ projects: [{ id: 'p', name: 'P' }, { id: 'other', name: 'Other' }], concepts: [], documents: [
    { id: 'doi', title: 'One', url: 'https://publisher.test/a', doi: '10.1000/one' },
    { id: 'url', title: 'Two', url: 'https://mirror.test/b' },
    { id: 'conflict', title: 'Three', url: 'https://publisher.test/c', doi: '10.1000/three' },
  ], entries: [
    { id: 'old', projectId: 'p', documentId: 'doi' },
    { id: 'new', projectId: 'p', documentId: 'doi' },
    { id: 'url', projectId: 'p', documentId: 'url' },
    { id: 'elsewhere', projectId: 'other', documentId: 'doi' },
    { id: 'conflict', projectId: 'p', documentId: 'conflict' },
  ] });
  const name = new Map(Object.entries(ids).map(([key, value]) => [value, key]));
  const projected = projectLibrary(library);
  return { find: (projectId, target, preferred = '') => { const found = view.findSavedEntry(projected, ids[projectId] ?? projectId, target, ids[preferred] ?? preferred); return found ? name.get(found.id) : null; } };
}

test('saved recognition prefers DOI across URLs and returns the latest matching entry in the chosen project',async()=>{
  const { find } = await fixture();
  assert.equal(find('p',{doi:'doi: 10.1000/ONE',url:'https://mirror.test/b'}),'new');
  assert.equal(find('p',{url:'https://doi.org/10.1000/ONE'}),'new');
  assert.equal(find('other',{doi:'10.1000/one'}),'elsewhere');
  assert.equal(find('missing',{doi:'10.1000/one'}),null);
  assert.equal(find('p',{doi:'10.1000/one'},'old'),'old');
  assert.equal(find('p',{doi:'10.1000/one'},'url'),'new');
});

test('saved recognition rejects conflicting known DOIs and retains meaningful URL queries',async()=>{
  const { find } = await fixture();
  assert.equal(find('p',{doi:'10.1000/two',url:'https://publisher.test/c'}),null);
  assert.equal(find('p',{url:'https://MIRROR.test:443/b#section'}),'url');
  assert.equal(find('p',{url:'https://mirror.test/b?article=2'}),null);
  assert.equal(find('p',{doi:'10.1000/new',url:'https://mirror.test/b'}),'url');
  assert.equal(find('p',{url:'not a url'}),null);
});

test('trail rows keep every root, place children after their parent, and carry connector state without mutating entries',()=>{
  const entries=[{id:'child',parentId:'a'},{id:'b',parentId:null},{id:'a',parentId:null},{id:'grand',parentId:'child'},{id:'last',parentId:'a'},{id:'bc',parentId:'b'}];
  const before=structuredClone(entries),rows=view.flattenTrail(entries);
  assert.deepEqual(rows.map(row=>({id:row.entry.id,depth:row.depth,root:row.root,isLast:row.isLast,ancestorLast:row.ancestorLast})),[
    {id:'b',depth:0,root:true,isLast:false,ancestorLast:[]},
    {id:'bc',depth:1,root:false,isLast:true,ancestorLast:[false]},
    {id:'a',depth:0,root:true,isLast:true,ancestorLast:[]},
    {id:'child',depth:1,root:false,isLast:false,ancestorLast:[true]},
    {id:'grand',depth:2,root:false,isLast:true,ancestorLast:[true,false]},
    {id:'last',depth:1,root:false,isLast:true,ancestorLast:[true]},
  ]);
  assert.deepEqual(entries,before);assert.equal(rows[0].entry,entries[1]);
});

test('trail rows retain orphans and malformed cyclic components once and handle a deep forest without recursion',()=>{
  const odd=[{id:'orphan',parentId:'missing'},{id:'self',parentId:'self'},{id:'x',parentId:'y'},{id:'y',parentId:'x'}];
  const rows=view.flattenTrail(odd);
  assert.deepEqual(rows.map(row=>row.entry.id),['orphan','self','x','y']);
  assert.deepEqual(rows.filter(row=>row.root).map(row=>row.entry.id),['orphan','self','x']);
  const entries=Array.from({length:20000},(_,i)=>({id:String(i),parentId:i?String(i-1):null}));
  const deep=view.flattenTrail(entries);
  assert.equal(deep.length,20000);assert.equal(deep.at(-1).depth,19999);
  assert.equal(deep.at(-1).ancestorLast.length,19999);
});
