import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLibrary} from '../src/lib/v2/contract.js';
import {createCommand,applyCommand} from '../src/lib/v2/commands.js';
import {createLibraryExport} from '../src/lib/exports.js';
import {createTrailDocument} from '../src/lib/trail-document.js';
async function fixture(){const lib=createLibrary();for(const [operation,input] of [['create-project',{name:'Reading'}],['defer-entry',{projectId:null,target:{title:'Printed book'},reason:'Later'}]]){if(operation==='defer-entry')input.projectId=lib.projects[0].id;applyCommand(lib,await createCommand(lib,operation,input));}for(const type of ['projects','resources','sources','entries','topics'])for(const r of lib[type])r.createdAt='2026-10-18T10:00:00.000Z';return lib;}
test('v2 RIS exports bibliographic-only resources without inventing URLs and retains deferred intent',async()=>{const lib=await fixture(),out=createLibraryExport(lib,{target:'endnote',projectId:lib.projects[0].id});assert.match(out.content,/TI  - Printed book/);assert.match(out.content,/later/);assert.doesNotMatch(out.content,/https:\/\/doi.org\/undefined|UR  -/);});
test('v2 Markdown keeps followup separate from question status',async()=>{const lib=await fixture(),out=createTrailDocument(lib,{format:'markdown',projectId:lib.projects[0].id});assert.match(out.content,/Printed book/);assert.match(out.content,/later/);assert.match(out.content,/Open/);});
