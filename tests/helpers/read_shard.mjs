import {gunzipSync} from 'node:zlib';import assert from 'node:assert/strict';
export const readShard=bytes=>{const data=JSON.parse(gunzipSync(bytes));assert(data&&typeof data==='object'&&!Array.isArray(data));assert(Object.entries(data).every(([id,r])=>/^\d+$/.test(id)&&r&&typeof r==='object'&&!Array.isArray(r)));return data;};
