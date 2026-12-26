import assert from 'node:assert/strict';
import {productReport} from './product-monthly-report.js';
const range={start:'2026-10-31T17:00:00.000Z',end:'2026-11-30T17:00:00.000Z'};
const orders=[{order_id:'G60-1',created_at:'2026-11-01T00:00:00Z'},{order_id:'BOOK-2',created_at:'2026-11-02T00:00:00Z'}];
const text=await productReport(orders,async id=>id==='G60-1'?{transaction_status:'settlement',settlement_time:'2026-11-01 08:00:00',gross_amount:'15000'}:{transaction_status:'pending'},range);
assert.match(text,/G60: checkout 1, lunas 1, Rp 15.000/);assert.match(text,/BOOK: checkout 1, lunas 0/);assert.match(text,/Pending: 1/);
await assert.rejects(productReport(orders,async()=>{throw Error('offline')},range));
console.log('Product monthly checks passed');
