import test from 'node:test';
import assert from 'node:assert/strict';
import { createRemoveMemberHandler } from '../supabase/functions/remove-member/handler.ts';
const caller='00000000-0000-0000-0000-000000000001', target='00000000-0000-0000-0000-000000000002';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-only'};
const req=(id=target)=>new Request('https://example.test',{method:'POST',headers:{authorization:'Bearer user-token'},body:JSON.stringify({memberId:id})});
function mock({role='admin',archived=null,targetRole='client',valid=true,deleted=true}={}) {
 const calls=[];
 const fetcher=async(url,init)=>{
  calls.push({url,init});
  if(url.endsWith('/auth/v1/user'))return Response.json({id:caller},{status:valid?200:401});
  if(url.includes(`id=eq.${caller}`))return Response.json([{role,archived_at:archived}]);
  if(url.includes(`id=eq.${target}`))return Response.json([{role:targetRole,archived_at:null}]);
  if(init.method==='DELETE')return Response.json({}, {status:deleted?200:500});
  throw new Error('unexpected request');
 };
 return {calls,handler:createRemoveMemberHandler(env,fetcher)};
}
for(const [label,options] of [['member',{role:'client'}],['removed administrator',{archived:'2026-01-01'}],['invalid token',{valid:false}]])test(`${label} cannot remove anyone`,async()=>{
 const {calls,handler}=mock(options);assert.ok((await handler(req())).status>=400);assert.ok(!calls.some(x=>x.init.method==='DELETE'));
});
test('Self and administrator targets are protected',async()=>{
 const {calls,handler}=mock({targetRole:'admin'});assert.equal((await handler(req(caller))).status,400);assert.equal((await handler(req())).status,400);assert.ok(!calls.some(x=>x.init.method==='DELETE'));
});
test('Verified active administrator can remove a member through Auth API',async()=>{
 const {calls,handler}=mock();assert.equal((await handler(req())).status,200);assert.equal(calls.filter(x=>x.init.method==='DELETE').length,1);
});
test('Provider failure never reports a successful removal',async()=>{const {handler}=mock({deleted:false});assert.equal((await handler(req())).status,502);});
