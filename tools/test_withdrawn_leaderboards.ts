import {officialTrackHashes} from '../lib/game/official-track-hashes.ts';
import {leaderboardSearch} from '../lib/server/leaderboard-search.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {GLOBAL_SCORE_RULES} from '../lib/game/global-score-format.ts';
import {publicLeaderboards} from '../lib/server/public-leaderboards.ts';
import {combinedCarScoresSQL} from '../lib/server/leaderboard-ranking.ts';
import {withdrawnCommunityTracks} from '../lib/server/withdrawn-community-tracks.ts';
import {engineScopedRanking,engineScorePredicate} from '../lib/server/engine-scoped-ranking.ts';
import {resolvePhysicsEngine} from '../lib/physics/engine-version.ts';
test('withdrawn track is absent from search, pages and totals without deleting any scores',async()=>{
 const db=new DatabaseSync(':memory:');for(const f of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
 const hidden=withdrawnCommunityTracks[0],other='f'.repeat(64),record=Array(52).fill(0);record[0]=65;record[50]=100;
 for(const hash of [hidden,other]){db.prepare('INSERT INTO score_tracks(hash,name) VALUES (?,?)').run(hash,hash===hidden?'TEST':'CHERRIS');db.prepare('INSERT INTO global_scores(id,rules,track_hash,car_code,ticks,record,created_at,driver_key,route_assessment) VALUES (?,?,?,?,?,?,?,?,?)').run(hash,GLOBAL_SCORE_RULES,hash,'PMIN',100,JSON.stringify(record),1,'name:a','full_route');}
 const binding={prepare(sql:string){let args:unknown[]=[];return {bind(...v:unknown[]){args=v;return this;},async first(){return db.prepare(sql).get(...args as never[]);},async all(){return {results:db.prepare(sql).all(...args as never[])};}};}};
 const source=readFileSync(new URL('../app/api/leaderboards/route.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export async function/g,'async function');
 const deps={officialTrackHashes,leaderboardSearch,resolvePhysicsEngine,engineScopedRanking,engineScorePredicate,env:{DB:binding,ASSETS:{}},GLOBAL_SCORE_RULES,createTrackLabelCatalog:()=>async()=>new Map(),ORIGINAL_STARTER_TRACKS:[],publicLeaderboards,combinedCarScoresSQL,withdrawnCommunityTracks};
 const GET=new Function(...Object.keys(deps),stripTypeScriptTypes(source)+';return GET;')(...Object.values(deps));
 const all=await(await GET(new Request('https://example.test/api/leaderboards'))).json();assert.deepEqual(all.boards.map((b:{hash:string})=>b.hash),[other]);assert.equal(all.totalTracks,1);assert.equal(all.summary.tracks,1);assert.equal(all.summary.scores,1);
 const search=await(await GET(new Request('https://example.test/api/leaderboards?q=TEST'))).json();assert.equal(search.totalTracks,0);assert.equal(search.boards.length,0);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM global_scores').get()!.n,2);
 const legacyBefore=db.prepare('SELECT * FROM global_scores ORDER BY id').all();
 const modernRecord=[...record];modernRecord[50]=90;
 const modernId='m'.repeat(64);
 db.prepare('INSERT INTO global_scores VALUES (?,?,?,?,?,?,?,?,?)').run(modernId,GLOBAL_SCORE_RULES,other,'PMIN',90,JSON.stringify(modernRecord),2,'name:a','full_route');
 db.prepare('INSERT INTO race_engines VALUES (?,?)').run(modernId,'ms-1991');
 const modern=await(await GET(new Request('https://example.test/api/leaderboards?engine=ms-1991'))).json();
 assert.equal(modern.totalTracks,1);assert.equal(modern.summary.scores,1);assert.equal(modern.boards[0].scores[0].id,modernId);
 const combined=await(await GET(new Request('https://example.test/api/leaderboards'))).json();
 assert.equal(combined.summary.scores,1);assert.equal(combined.boards[0].scores.length,1);assert.equal(combined.boards[0].scores[0].id,modernId);assert.equal(combined.boards[0].scores[0].physicsEngine,'ms-1991');
 assert.equal(combined.boards[0].categories.full_route.scores[0].id,modernId);assert.equal(combined.boards[0].cars[0].scores[0].id,modernId);
 const legacy=await(await GET(new Request('https://example.test/api/leaderboards?engine=ms-1990'))).json();
 assert.equal(legacy.summary.scores,1);assert.equal(legacy.boards[0].scores[0].id,other);
 assert.equal(legacy.boards[0].scores[0].physicsEngine,'ms-1990');
 const modernSearch=await(await GET(new Request('https://example.test/api/leaderboards?q=A'))).json();
 assert.equal(modernSearch.totalTracks,1);assert.equal(modernSearch.boards[0].scores[0].id,modernId);
 assert.equal((await GET(new Request('https://example.test/api/leaderboards?engine=latest'))).status,400);
 assert.deepEqual(db.prepare('SELECT * FROM global_scores WHERE id<>? ORDER BY id').all(modernId),legacyBefore);
 // The oldest seven tracks must all appear before newer community pages.
 assert.equal(new Set(officialTrackHashes).size,7);
 const community=Array.from({length:24},(_,i)=>i.toString(16).padStart(64,'0'));
 for(const [i,hash] of [...officialTrackHashes,...community].entries()){
  db.prepare('INSERT INTO score_tracks(hash,name) VALUES (?,?)').run(hash,i<7?'Official '+i:'Community '+i);
  db.prepare('INSERT INTO global_scores VALUES (?,?,?,?,?,?,?,?,?)').run(hash,GLOBAL_SCORE_RULES,hash,'PMIN',100,JSON.stringify(record),i+10,'name:a','full_route');
 }
 const read=async(params:string)=>(await GET(new Request('https://example.test/api/leaderboards?'+params))).json();
 const hashes=(data:{boards:{hash:string}[]})=>data.boards.map(b=>b.hash);
 for(const sort of ['recent','name']){
  const pages=await Promise.all([0,1,2].map(page=>read('sort='+sort+'&page='+page)));
  assert.deepEqual(pages.map(p=>[p.boards.length,p.hasMore,p.totalTracks]),[[19,true,32],[12,true,32],[1,false,32]]);
  assert.deepEqual(hashes(pages[0]).slice(0,7),sort==='recent'?[...officialTrackHashes].reverse():officialTrackHashes);
  assert.deepEqual(pages.flatMap(hashes).sort(),[...officialTrackHashes,...community,other].sort());
 }
 assert.deepEqual(hashes(await read('q=Official&sort=name')),officialTrackHashes);
 assert.equal((await read('q=Official&page=1')).boards.length,0);
 assert.equal((await read('q=Community&page=1')).hasMore,false);
 assert.deepEqual(hashes(await read('engine=ms-1991')),[other]);
 db.close();
});
