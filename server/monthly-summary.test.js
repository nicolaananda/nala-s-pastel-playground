import assert from 'node:assert/strict';
import {monthlySummary} from './monthly-summary.js';
const text=monthlySummary('November 2026',{checkout:{total:8},paid:{total:4,amount:'115000'}},{groups:[{name:'G60',checkout:4,paid:2,amount:10000},{name:'GRASP',checkout:1,paid:1,amount:5000},{name:'SKET',checkout:1,paid:1,amount:5000}],missing:1});
assert.match(text,/Rp 135.000/);assert.match(text,/8 transaksi lunas/);assert.match(text,/Grasp: 3 pembelian · Rp 15.000/);assert.doesNotMatch(text,/G60|GRASP|provider|Kelas terlaris/);assert.ok(text.length<800);console.log(text);
