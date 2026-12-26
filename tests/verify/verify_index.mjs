// Verify the packaged offline index, not the PDF extraction result.
import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import {readShard} from '../helpers/read_shard.mjs';import {caseRecord,shardName} from '../../extension/js/support/support.js';
const data=new URL('../../extension/data/',import.meta.url);const files=readdirSync(data).filter(x=>x.endsWith('.json.gz')).sort();
assert.equal(files.length,100);
// Verify generated data closure, including separate data attribution notices.
assert.deepEqual(readdirSync(data).sort(),[...files,'NOTICE.txt','commentaries','index-summary.json','names'].sort());
assert.deepEqual(readdirSync(new URL('names/',data)).sort(),['NOTICE.txt','cases.json','laws.json.gz'].sort());
assert.deepEqual(readdirSync(new URL('commentaries/',data)).sort(),['NOTICE.txt','cases.json.gz'].sort());
for(const file of ['NOTICE.txt','names/NOTICE.txt','commentaries/NOTICE.txt'])assert.deepEqual(readFileSync(new URL(file,data)),readFileSync(new URL('../../data/notices/'+file,import.meta.url)),file);
const viewer=readFileSync(new URL('../../extension/viewer.html',import.meta.url),'utf8');for(const file of ['notice.html','names/notice.html','commentaries/notice.html'])assert.ok(!viewer.includes('href="data/'+file+'"'),file);
const ids=new Set(),links=new Set();let entries=0;let example;const details={},knownDetails={'95223':2,'100':4,'9300':8,'94300':7,'94080':4};
for(const f of files){const shard=readShard(readFileSync(new URL(f,data)));for(const id of Object.keys(shard)){
 assert.equal(shardName(id),f);assert.ok(!ids.has(id));ids.add(id);const r=caseRecord(shard,id);assert.ok(r);
 assert.ok(Number.isInteger(r.detail)&&r.detail>=2&&r.detail<=8,`invalid detail on ${id}: ${r.detail}`);
 details[r.detail]=(details[r.detail]??0)+1;
 if(Object.hasOwn(knownDetails,id))assert.equal(r.detail,knownDetails[id],`detail mismatch for ${id}`);
 for(const group of r.groups)for(const entry of group.items){entries++;if(entry.url?.startsWith('https://www.courts.go.jp/'))links.add(entry.url.match(/hanrei-pdf-(\d+)\.pdf$/)[1]);if(group.title==='類似判例（機械推定）')assert.ok(!entry.note?.includes('算出方法:'),`unexpected 算出方法 on ${id}`);}
 if(id==='95223')example=r;
}}
assert.equal(ids.size,67825);assert.ok([...links].every(id=>ids.has(id)));assert.ok(example);
const group=title=>example.groups.find(g=>g.title===title).items;
// Values independently transcribed from the D/J/T095223 statements in the supplied Turtle (not from the generated shard).
assert.ok(group('事件情報').some(e=>e.label==='事件番号: 令和5(あ)237'));
assert.ok(group('事件情報').some(e=>e.label==='裁判年月日: 2025-12-10'));
assert.equal(group('判示事項')[0].label,'病院の診療録中、刑訴法３２３条２号により採用された出所不明確な記載を受傷直後の被害者による申告事実の認定に用いた第１審判決の認定判断が違法とされた事例');
assert.equal(group('参照法条（裁判所メタデータ）')[0].label,'刑訴法３１７条、刑訴法３２０条１項、刑訴法３２３条２号');
assert.deepEqual(group('参照法令').map(e=>e.label).sort(),['日本国憲法','刑事訴訟法','刑事訴訟法326条','刑事訴訟法326条第1項','刑事訴訟法405条','刑事訴訟法405条第1項','刑事訴訟法414条','刑事訴訟法414条第1項'].sort());
assert.deepEqual(group('類似判例（機械推定）').map(e=>e.url.match(/hanrei-pdf-(\d+)\.pdf$/)[1]).sort(),['93305','91114','94276','96801','91687','91519','94971','84046','91389','93008'].sort());
console.log(JSON.stringify({shards:files.length,cases:ids.size,entries,uniqueCourtLinkTargets:links.size,detailCounts:details,example95223:'PASS'},null,2));
