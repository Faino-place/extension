import test from 'node:test';
import assert from 'node:assert/strict';
import {FEEDBACK_ENDPOINT,feedbackPayload,sendFeedback} from '../src/lib/feedback.js';

const input={message:'Hello',version:'0.9.1',language:'en'};
const ok=()=>new Response(null,{status:204});

test('feedback is posted to the write-only submit_feedback function of the Faino database',()=>{
  assert.match(FEEDBACK_ENDPOINT,/^https:\/\/[a-z0-9]+\.supabase\.co\/rest\/v1\/rpc\/submit_feedback$/);
});
test('anonymous feedback sends only the message, product, version and language',()=>{
  const payload=feedbackPayload({...input,message:'  The graph is hard to read.  '});
  assert.deepEqual(payload,{p_message:'The graph is hard to read.',p_product:'extension',p_email:null,p_version:'0.9.1',p_language:'en'});
  assert.equal(Object.hasOwn(feedbackPayload({...input,sourceURL:'https://example.org/article?id=1'}),'sourceURL'),false);
});
test('an optional valid email is kept and invalid input is not posted',async()=>{
  assert.equal(feedbackPayload({...input,email:' reader@example.org '}).p_email,'reader@example.org');
  for(const value of [{message:' '},{message:'x'.repeat(4001)},{message:'Hello',email:'not-an-address'}])assert.throws(()=>feedbackPayload({...input,...value}));
  let requests=0;await assert.rejects(sendFeedback({...input,message:''},{fetchImpl:async()=>{requests++;return ok();}}),/先写下/);
  assert.equal(requests,0);
});
test('the request is JSON with the publishable key, no cookies and no referrer',async()=>{
  const calls=[];
  assert.equal(await sendFeedback(input,{fetchImpl:async(url,options)=>{calls.push({url,options});return ok();}}),true);
  assert.equal(calls.length,1);assert.equal(calls[0].url,FEEDBACK_ENDPOINT);
  const {options}=calls[0];assert.equal(options.method,'POST');assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
  assert.equal(options.headers['Content-Type'],'application/json');assert.match(options.headers.apikey,/^sb_publishable_/);
  assert.equal(JSON.parse(options.body).p_message,'Hello');
});
test('rejections, rate limits and transport failures never claim success',async()=>{
  await assert.rejects(sendFeedback(input,{fetchImpl:async()=>new Response('{"code":"23514"}',{status:400})}),/没有接受/);
  await assert.rejects(sendFeedback(input,{fetchImpl:async()=>new Response('',{status:500})}),/没有接受/);
  await assert.rejects(sendFeedback(input,{fetchImpl:async()=>new Response('',{status:429})}),error=>error.code==='FEEDBACK_RATE_LIMITED');
  await assert.rejects(sendFeedback(input,{fetchImpl:async()=>{throw new Error('offline');}}),/网络/);
});
