import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import worker from './relay/worker.mjs';
import review from './review.js';

const privateText = 'PRIVATE';
const sets = w => [{w:10,r:10,t:'w'},{w,r:5,t:'n',rir:2}];
const session = (date,w,extra={}) => ({ id:date, date, day:privateText, notes:privateText,
  ex:[{name:'Leg Press', target:'2x6-8 ' + privateText, sets:sets(w)}], ...extra });
const today = session('2026-03-03',110);
today.ex.push({name:privateText,sets:sets(20)});
const db = {settings:{token:privateText,apiKey:privateText,unit:'kg'},coachNotes:privateText,
  sessions:[session('2026-03-01',100), session('2026-03-02',20,{quick:true}),today,session('2026-03-04',170)]};
const original = JSON.stringify(db);
const {highlight,next,prompt} = review.recap(db,today);
assert.match(highlight,/Leg Press was up 9\.9%/);
assert.match(next,/below the planned/);
assert.match(prompt,/116.7 → 128.3/);
assert.match(prompt,/110×5 @2 RIR/);
assert.doesNotMatch(prompt,/PRIVATE|2026|10×10|170×5/);
assert.equal(original,JSON.stringify(db));
assert.equal(review.recap(db,{...today,ex:[{name:'Box Jump',sets:[{w:0,r:3}]}]}).highlight,'3 jumps recorded.');
assert.equal(review.recap(db,{...today,ex:[]}).available,false);
for(const url of ['http://example.org/review','https://key@example.org/review','https://api.openai.com/review',
  'https://example.org/review?token=test','https://example.org/review#secret','https://example.org/path']) {
  assert.throws(()=>review.validateEndpoint(url));
}
const endpoint=review.validateEndpoint('https://example.org/review');
assert.equal(endpoint,'https://example.org/review');

// Simulate the Worker runtime. No outbound network or real credentials.
crypto.subtle.timingSafeEqual=timingSafeEqual;
const env = { OPENAI_API_KEY:'mock-upstream', OPENAI_MODEL:'test-model', REVIEW_CODE:'x'.repeat(40),
  APP_ORIGIN:'https://example.net', REVIEWS:{limit:async()=>({success:true})} };
let calls=0;
globalThis.fetch=async (url,init) => {
  calls++;
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(init.headers.Authorization,'Bearer mock-upstream');
  const request=JSON.parse(init.body);
  assert.equal(request.input,prompt);
  assert.equal(request.store,false);
  assert.equal(request.model,'test-model');
  assert.ok(!init.body.includes(env.REVIEW_CODE));
  return Response.json({status:'completed',output:[{type:'reasoning'}, {type:'message',content:[{type:'output_text',text:'One win'}]}]});
};
function send(options={},config=env) {
  const {method='POST',origin=env.APP_ORIGIN,token=env.REVIEW_CODE,body={text:prompt}}=options;
  return worker.fetch(new Request(endpoint,{method,
    headers:{origin,authorization:'Bearer '+token,'content-type':'application/json'},
    body:method==='POST'?JSON.stringify(body):undefined}),config);
}
assert.equal((await send({method:'OPTIONS'})).status,204);
assert.equal((await send({origin:'https://example.net.evil.test'})).status,403);
assert.equal((await send({token:'y'.repeat(40)})).status,401);
assert.equal((await send({},{...env,OPENAI_API_KEY:undefined})).status,503);
assert.equal((await send({body:{text:'x'.repeat(5001)}})).status,400);
assert.equal((await send({body:{text:prompt,model:'override'}})).status,400);
assert.equal((await send({},{...env,REVIEWS:{limit:async()=>({success:false})}})).status,429);
assert.equal(calls,0);
const ok=await send();
assert.equal(ok.status,200);
assert.equal(ok.headers.get('cache-control'),'no-store');
assert.equal(ok.headers.get('access-control-allow-origin'),env.APP_ORIGIN);
assert.deepEqual(await ok.json(),{feedback:'One win'});
assert.equal(calls,1);
globalThis.fetch=async()=>Response.json({error:privateText},{status:400});
const failure=await send();
assert.equal(failure.status,502);
assert.equal(await failure.text(),'');
console.log('Private recap and simulated feedback server tests passed.');
