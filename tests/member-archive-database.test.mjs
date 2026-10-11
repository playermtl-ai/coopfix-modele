import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '../.verification/node_modules/@electric-sql/pglite/dist/index.js';
test('Removal preserves history, rejects old JWTs, and restores only a verified identical email', async () => {
 const db=new PGlite();
 const admin='00000000-0000-0000-0000-000000000001', old='00000000-0000-0000-0000-000000000002', returning='00000000-0000-0000-0000-000000000003', stranger='00000000-0000-0000-0000-000000000004';
 try {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema public,auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;`);
  for(const f of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort()) await db.exec(await readFile(`supabase/migrations/${f}`,'utf8'));
  await db.exec(`insert into auth.users values('${admin}','admin@example.test','{}'),('${old}','member@example.test','{}'); insert into tickets(created_by,title,description,category) values('${old}','Fuite','Cuisine','plomberie'); insert into ticket_comments(ticket_id,author_id,body) select id,'${old}','Message' from tickets;`);
  await assert.rejects(db.exec(`delete from auth.users where id='${admin}'`),/administrateur/);
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${old}',false);`);
  await assert.rejects(db.exec(`update profiles set archived_at=now() where id='${old}'`),/réservé/);
  await db.exec(`reset role; delete from auth.users where id='${old}'; set role authenticated;`);
  assert.equal((await db.query('select * from tickets')).rows.length,0,'Old access token must lose access immediately');
  await assert.rejects(db.exec(`insert into tickets(created_by,title,description,category) values('${old}','New','Forbidden','autre')`));
  await db.exec(`select set_config('request.jwt.claim.sub','${admin}',false);`);
  assert.equal((await db.query('select * from tickets')).rows.length,1,'Admin keeps history');
  await db.exec(`reset role; insert into auth.users values('${stranger}','different@example.test','{}'),('${returning}','member@example.test','{}'); alter table auth.users add column email_confirmed_at timestamptz; update auth.users set email_confirmed_at=now() where id='${stranger}'; set role authenticated; select set_config('request.jwt.claim.sub','${stranger}',false);`);
  assert.equal((await db.query('select coopfix_recover_history() n')).rows[0].n,0);
  await db.exec(`select set_config('request.jwt.claim.sub','${returning}',false);`);
  assert.equal((await db.query('select coopfix_recover_history() n')).rows[0].n,0,'Unverified email cannot claim history');
  await db.exec(`reset role; update auth.users set email_confirmed_at=now() where id='${returning}'; set role authenticated;`);
  assert.equal((await db.query('select coopfix_recover_history() n')).rows[0].n,1);
  assert.equal((await db.query('select created_by from tickets')).rows[0].created_by,returning);
  assert.equal((await db.query('select author_id from ticket_comments')).rows[0].author_id,returning);
  assert.equal((await db.query('select coopfix_recover_history() n')).rows[0].n,0,'Recovery is idempotent');
 } finally {await db.close();}
});
