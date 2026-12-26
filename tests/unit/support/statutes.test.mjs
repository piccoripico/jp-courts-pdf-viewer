import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from 'node:fs';
import * as _m3 from '../../helpers/read_shard.mjs';
import * as _m4 from '../../../extension/js/support/support.js';
import * as _m5 from '../../../extension/js/support/statute.js';

describe('Kanji and branch statute reference matching', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { existsSync, readFileSync } = _m2;
  const { readShard } = _m3;
  const { candidatesFor,referenceMatcher } = _m4;
  const record=items=>({source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-63036.pdf',groups:[{title:'参照法令',items:items.map((match,i)=>({id:`L/test_${i}`,core:false,label:match,match}))}]});
  function assertSpan(text,candidates,expected,key){const matches=referenceMatcher(candidates)(text);assert.deepEqual(matches.map(m=>[text.slice(m.start,m.end),m.key,m.kind]),[[expected,key,'law']]);}
  test('63036 actual index: complete kanji reference maps to paragraph, not title',(t)=>{
   const shardUrl=new URL('../../../extension/data/36.json.gz',import.meta.url);
   if(!existsSync(shardUrl)){t.skip('requires built extension/data/');return;}
   const row=readShard(readFileSync(shardUrl))['63036'];
   const cs=candidatesFor(row);
   assertSpan('被上告人に対し、国家賠償法一条一項に基づき、損害賠償を求める。',cs,'国家賠償法一条一項','g4-2');
   for(const variant of ['国家賠償法１条１項','国家賠償法1条第1項','国家賠償法第一条第１項','国家賠償法第1条第1項'])assertSpan(variant,cs,variant,'g4-2');
  });
  test('kanji place-value and digit spellings, mixed scripts by component and aliases',()=>{
   const cs=candidatesFor(record(['刑事訴訟法405条','刑事訴訟法323条第2号','民事訴訟法103条第2項','刑事訴訟法1234条']));
   for(const x of ['刑訴法四〇五条','刑事訴訟法第四百五条','刑事訴訟法４０５条'])assertSpan(x,cs,x,'g0-0');
   for(const x of ['刑訴法三百二十三条第二号','刑訴法第３２３条二号'])assertSpan(x,cs,x,'g0-1');
   assertSpan('民訴法百三条２項',cs,'民訴法百三条２項','g0-2');
   assertSpan('刑訴法千二百三十四条',cs,'刑訴法千二百三十四条','g0-3');
  });
  test('branch numbers and all components match the complete identity',()=>{
   const cs=candidatesFor(record(['刑法','刑法1条','刑法1条の2','刑法1条の2第3項第4号','刑法1条の2第3項第4号の5']));
   for(const [x,key] of [['刑法第一条の二','g0-2'],['刑法一条の２第三項四号','g0-3'],['刑法一条の二三項四号の五','g0-4']])assertSpan(x,cs,x,key);
  });
  test('unregistered or malformed longer reference is never shortened',()=>{
   const cs=candidatesFor(record(['国家賠償法','国家賠償法1条','国家賠償法1条第1項','国家賠償法1条の1','民事訴訟法']));
   for(const x of ['国家賠償法一条二項','国家賠償法一条一項三号','国家賠償法一条の二','国家賠償法十十条','国家賠償法一条の一部','旧国家賠償法一条','旧民訴法百三条'])assert.deepEqual(referenceMatcher(cs)(x),[],x);
   assertSpan('国家賠償法の趣旨',cs,'国家賠償法','g0-0');
   assertSpan('国家賠償法一条の規定',cs,'国家賠償法一条','g0-1');
  });
  test('ambiguity and official priority are structural, not spelling-specific',()=>{
   const cs=candidatesFor(record(['国家賠償法1条第1項','国家賠償法第一条第一項']));
   assert.deepEqual(referenceMatcher(cs)('国家賠償法一条一項'),[]);
   const r=record(['国家賠償法1条第1項']);r.groups.unshift({title:'参照法条（裁判所メタデータ）',items:[{label:'国家賠償法第一条第一項'}]});
   assertSpan('国家賠償法一条一項',candidatesFor(r),'国家賠償法一条一項','g0-0');
  });
});

describe('Direct article lists and same-law continuations', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { referenceMatcher,candidatesFor } = _m4;
  const { existsSync, readFileSync } = _m2;
  const { readShard } = _m3;
  const candidates=(...terms)=>candidatesFor({source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-1.pdf',groups:[{title:'参照法令',items:terms.map((label,i)=>({id:`L/test_${i}`,core:false,label,match:label}))}]});
  const spans=(text,cs)=>referenceMatcher(cs)(text).map(m=>[text.slice(m.start,m.end),m.key]);
  test('direct article lists retain exact spans and map independently to full indexed provisions',()=>{
   const cs=candidates('刑事訴訟法414条','刑事訴訟法386条第1項第3号','刑事訴訟法323条第2号');
   assert.deepEqual(spans('刑訴法四一四条、三八六条一項三号及び第三百二十三条第二号',cs),[['刑訴法四一四条','g0-0'],['三八六条一項三号','g0-1'],['第三百二十三条第二号','g0-2']]);
  });
  test('adjacent same-law marker inherits only the directly preceding explicit reference',()=>{
   const cs=candidates('刑事訴訟法326条','刑事訴訟法323条第2号','刑事訴訟規則323条第2号');
   assert.deepEqual(spans('刑訴法３２６条、同法３２３条２号',cs),[['刑訴法３２６条','g0-0'],['同法３２３条２号','g0-1']]);
   assert.deepEqual(spans('刑訴法３２６条、同規則３２３条２号',cs),[['刑訴法３２６条','g0-0']]);
  });
  test('missing exact identity does not prevent subsequent clear list references or shorten unknown ones',()=>{
   const cs=candidates('刑事訴訟法414条','刑事訴訟法386条','刑事訴訟法323条第2号');
   assert.deepEqual(spans('刑訴法４１４条、３８６条１項３号、３２３条２号',cs),[['刑訴法４１４条','g0-0'],['３２３条２号','g0-2']]);
   assert.deepEqual(spans('刑訴法４１５条、３２３条２号',cs),[['３２３条２号','g0-2']]);
  });
  test('no antecedent across ordinary prose, unrelated statute or historical qualifier',()=>{
   const cs=candidates('刑事訴訟法414条','刑事訴訟法323条第2号','民事訴訟法103条第2項','民事訴訟法323条第2号');
   assert.deepEqual(spans('刑訴法４１４条の規定により、同法３２３条２号',cs),[['刑訴法４１４条','g0-0']]);
   assert.deepEqual(spans('旧刑訴法４１４条、３２３条２号',cs),[]);
   assert.deepEqual(spans('刑訴法４１４条、刑法１条、３２３条２号',cs),[['刑訴法４１４条','g0-0']]);
   assert.deepEqual(spans('刑訴法４１４条、民訴法１０３条２項、３２３条２号',cs),[['刑訴法４１４条','g0-0'],['民訴法１０３条２項','g0-2'],['３２３条２号','g0-3']]);
   assert.deepEqual(spans('３２３条２号',cs),[]);
  });
  test('actual 95223 index never invents unregistered article 386',(t)=>{
   if(!existsSync('extension/data/23.json.gz')){t.skip('requires built extension/data/');return;}
   const data=readShard(readFileSync('extension/data/23.json.gz')); const cs=candidatesFor(data['95223']);
   assert.deepEqual(spans('刑訴法４１４条、３８６条１項３号',cs).map(x=>x[0]),['刑訴法４１４条']);
  });
});

describe('Explicit genitive lower provision components', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { existsSync, readFileSync } = _m2;
  const { readShard } = _m3;
  const { statuteLabel,statuteSuffix } = _m5;
  const { candidatesFor,referenceMatcher } = _m4;
  const record=(labels,official=[])=>({source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-1.pdf',groups:[...(official.length?[{title:'参照法条（裁判所メタデータ）',items:official.map(label=>({label}))}]:[]),{title:'参照法令',items:labels.map((label,i)=>({id:`L/test_${i}`,core:false,label,match:label}))}]});
  const spans=(text,r)=>referenceMatcher(candidatesFor(r))(text).map(m=>[text.slice(m.start,m.end),m.key,m.kind]);
  const exact=(text,r,label,key)=>assert.deepEqual(spans(text,r),[[label,key,'law']],text);
  test('explicit genitive lower components require full span and target, never upper prefix',()=>{
   const r=record(['民法1条','民法1条第2項','民法1条第2項第3号','民法1条第4号','民法1条の2第3項','民法1条の2第3項第4号の5']);
   for(const [s,key] of [['民法第1条の第2項','g0-1'],['民法第一条の第二項の第三号','g0-2'],['民法１条第２項の第３号','g0-2'],['民法一条の第四号','g0-3'],['民法一条の二の第三項','g0-4'],['民法１条の２の第３項の第４号の５','g0-5']])exact('ここで'+s+'により',r,s,key);
   const lowerOnly=record(['民法1条第2項']);exact('民法1条の第2項',lowerOnly,'民法1条の第2項','g0-0');
  });
  test('missing, invalid, unsupported or unfinished explicit lower component does not shorten',()=>{
   const r=record(['民法1条','民法1条第2項','民法1条の2']);
   for(const s of ['民法1条の第3項','民法1条第2項の第3号','民法1条の第2条','民法1条第2項の第3項','民法1条の第2章','民法1条の第','民法1条の第2','民法1条の第0項','民法1条の第十十項','民法1条の2の第3項'])assert.deepEqual(spans(s,r),[],s);
  });
  test('ordinary genitive, branch syntax and ambiguous undelimited branch/number remain as before',()=>{
   const r=record(['民法1条','民法1条の2','民法1条第2項','民法1条の2第1項']);
   exact('民法1条の規定',r,'民法1条','g0-0');exact('民法1条の2の規定',r,'民法1条の2','g0-1');
   exact('民法1条の21項',r,'民法1条の21項','g0-3');
   assert.deepEqual(spans('民法1条の2項',r),[]);
   assert.deepEqual(spans('民法1条の123項',r),[]);
   assert.deepEqual(spans('同条の第2項',r),[]);
  });
  test('candidate labels use the same explicit syntax and preserve ambiguity and court priority',()=>{
   const r=record(['民法1条第2項','民法1条の第2項']);assert.deepEqual(spans('民法1条の第2項',r),[]);
   const official=record(['民法1条第2項'],['民法第一条の第二項']);exact('民法1条2項',official,'民法1条2項','g0-0');
   assert.deepEqual(statuteLabel('民法1条の第2項'),{name:'民法',suffix:'1条の第2項',identity:'第1条第2項'});
   assert.deepEqual(statuteSuffix('1条の第2項により'),{length:6,identity:'第1条第2項'});
  });
  test('actual court metadata 57913: explicitly numbered connector is syntactically retained',(t)=>{
   const shardUrl=new URL('../../../extension/data/13.json.gz',import.meta.url);
   if(!existsSync(shardUrl)){t.skip('requires built extension/data/');return;}
   const data=readShard(readFileSync(shardUrl));const r=data['57913'];
   assert.ok(r.groups.some(g=>g.title==='参照法条（裁判所メタデータ）'&&g.items[0].label.includes('道路運送法128条の第3項2号')));
   exact('道路運送法128条の第3項2号',r,'道路運送法128条の第3項2号','g2-0');
  });
});

describe('Historical version qualifier guards', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { existsSync, readFileSync } = _m2;
  const { readShard } = _m3;
  const { candidatesFor,referenceMatcher } = _m4;
  const record=(items,official=[])=>({source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-1.pdf',groups:[...(official.length?[{title:'参照法条（裁判所メタデータ）',items:official.map(label=>({label}))}]:[]),{title:'参照法令',items:items.map((label,i)=>({id:`L/test_${i}`,core:false,label,match:label}))}]});
  const matches=(t,r)=>referenceMatcher(candidatesFor(r))(t).filter(m=>m.kind==='law').map(m=>t.slice(m.start,m.end));
  const shardOf=id=>new URL(`../../../extension/data/${id.slice(-2)}.json.gz`,import.meta.url);
  const actual=id=>readShard(readFileSync(shardOf(id)))[id];
  test('bare title requires a standalone reference boundary, not another word',(t)=>{
   if(!existsSync(shardOf('53000'))||!existsSync(shardOf('95223'))){t.skip('requires built extension/data/');return;}
   const r=actual('53000');for(const t of ['衆議院法務委員会','第一九回国会衆議院法務委員会議録','利息制限法令'])assert.deepEqual(matches(t,r),[],t);
   for(const t of ['利息制限法','利息制限法の立法趣旨','利息制限法所定','利息制限法（以下本法と略称する）','利息制限法上','利息制限法違反','利息制限法等'])assert.deepEqual(matches(t,r),['利息制限法'],t);
   assert.deepEqual(matches('憲法違反',actual('95223')),['憲法']);
  });
  test('a directly adjacent express version qualifier is not a current-law reference',()=>{
   const r=record(['労働契約法','労働契約法20条','労働契約法21条','民法1条']);
   for(const t of ['労働契約法２０条（平成３０年法律第７１号による改正前のもの。以下同じ。）','労働契約法（平成３０年法律第７１号による改正前のもの）２０条','労働契約法２０条（改正後のもの）','労働契約法２０条（施行前の規定）'])assert.deepEqual(matches(t,r),[],t);
   assert.deepEqual(matches('労働契約法２０条（船員に関する特例）',r),['労働契約法２０条']);
   assert.deepEqual(matches('労働契約法２１条、民法１条',r),['労働契約法２１条','民法１条']);
  });
  test('court metadata explicitly identifies a version conflict: exact article and descendants, not sibling branches',()=>{
   const r=record(['労働契約法','労働契約法20条','労働契約法20条第1項','労働契約法20条の2','労働契約法21条','民法20条'],['労働契約法（平成３０年法律第７１号による改正前のもの）２０条']);
   for(const t of ['労働契約法２０条','労働契約法２０条１項'])assert.deepEqual(matches(t,r),[],t);
   for(const t of ['労働契約法２０条の２','労働契約法２１条','民法２０条','労働契約法の趣旨'])assert.deepEqual(matches(t,r),[t==='労働契約法の趣旨'?'労働契約法':t],t);
   if(existsSync(shardOf('89771')))assert.deepEqual(matches('労働契約法２０条にいう不合理',actual('89771')),[]);
   const alias=record(['刑事訴訟法326条','刑事訴訟法326条第1項','刑事訴訟法327条'],['刑訴法（改正前のもの）３２６条']);
   assert.deepEqual(matches('刑訴法３２６条、３２７条',alias),['３２７条']);
   assert.deepEqual(matches('刑訴法３２６条１項',alias),[]);
  });
  test('each directly enumerated provision obeys the version guard, without continuing past a qualified one',()=>{
   const r=record(['民法1条','民法2条','民法3条']);
   assert.deepEqual(matches('民法１条、２条（改正前のもの）、３条',r),['民法１条']);
   assert.deepEqual(matches('民法１条、同法２条（改正前のもの）、民法３条',r),['民法１条','民法３条']);
   assert.deepEqual(matches('民法１条、２条（趣旨）、３条',r),['民法１条','２条']);
  });
});

describe('Prepared reference matcher reuse', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const support = _m4;
  test('one prepared matcher serves multiple independent blocks without rebuilding candidate labels',()=>{
   let reads=0;
   const candidates=[{get label(){reads++;return '民法709条';},key:'law',kind:'law'},{get label(){reads++;return '民法710条';},key:'next',kind:'law'},{get label(){reads++;return '因果関係';},key:'term',kind:'term'}];
   const match=support.referenceMatcher(candidates);
   assert.equal(reads,3);
   assert.deepEqual(match('民法七〇九条及び同法710条'),[{start:0,end:6,key:'law',kind:'law'},{start:8,end:14,key:'next',kind:'law'}]);
   assert.deepEqual(match('同法710条'),[]);
   assert.deepEqual(match('旧民法709条と因果関係'),[{start:8,end:12,key:'term',kind:'term'}]);
   assert.deepEqual(match('民法709条の2'),[]);
   assert.equal(reads,3);
  });
});
