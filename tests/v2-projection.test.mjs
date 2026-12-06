import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectLibrary} from '../src/lib/v2/projection.js';
test('projection preserves distinct return addresses, independent followup and source-less books',()=>{
 const lib={id:'l',generation:'g',revision:2,resources:[{id:'r',createdAt:null,metadata:{title:{selectedId:'t',values:[{id:'t',value:'Article'}]}}}],sources:[{id:'s',resourceId:'r',url:'https://a.test/a.pdf'}],projects:[{id:'p',name:null,context:{goal:'',question:'Why?'},createdAt:null}],entries:[{id:'e',projectId:'p',resourceId:'r',sourceId:'s',context:null,reason:'',questionState:'parked',followUpState:'later',topicIds:[],excerpts:[],captureIds:[],shortTitle:null,revision:2,createdAt:null}],relations:[],topics:[],anchors:[]};
 const view=projectLibrary(lib);assert.equal(view.entries[0].accessUrl,'https://a.test/a.pdf');assert.equal(view.entries[0].followUpState,'later');assert.equal(view.entries[0].status,'parked');assert.equal(view.projects[0].untitled,true);assert.equal(view.libraryId,'l');
});
