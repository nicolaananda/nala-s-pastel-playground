import pg from 'pg';
import midtransClient from 'midtrans-client';
import {productReport} from './product-monthly-report.js';
import {monthlySummary} from './monthly-summary.js';
import dotenv from 'dotenv';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export function monthRange(now=new Date()) {
  const [year,month]=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit'}).format(now).split('-').map(Number);
  const end=new Date(Date.UTC(year,month-1,1)-7*3600000);
  const start=new Date(Date.UTC(year,month-2,1)-7*3600000);
  return {start:start.toISOString(),end:end.toISOString(),month:new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',month:'long',year:'numeric'}).format(start)};
}
export async function report(client,range,summary=false) {
  const values=[range.start,range.end];
  const checkout=(await client.query(`SELECT count(*)::int total,count(DISTINCT member_id)::int members,count(*) FILTER(WHERE status='pending')::int pending,count(*) FILTER(WHERE status='expired')::int expired,count(*) FILTER(WHERE status IN ('cancelled','cancel'))::int cancelled,count(*) FILTER(WHERE status IN ('failed','deny','failure'))::int failed FROM member_orders WHERE created_at >= $1 AND created_at < $2`,values)).rows[0];
  const paid=(await client.query(`SELECT count(*)::int total,coalesce(sum(amount),0)::text amount,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM member_orders old WHERE old.member_id=o.member_id AND old.status='paid' AND old.paid_at < o.paid_at))::int renewal FROM member_orders o WHERE status='paid' AND paid_at >= $1 AND paid_at < $2`,values)).rows[0];
  if(summary)return {checkout,paid};
  const plans=(await client.query(`SELECT coalesce(plan_name,'Tanpa nama paket') name,count(*)::int total FROM member_orders WHERE status='paid' AND paid_at >= $1 AND paid_at < $2 GROUP BY 1 ORDER BY total DESC,1 LIMIT 5`,values)).rows;
  const courses=(await client.query(`SELECT c.title name,count(*)::int total FROM member_orders o JOIN member_order_courses oc ON oc.order_id=o.id JOIN member_courses c ON c.id=oc.course_id WHERE o.status='paid' AND o.paid_at >= $1 AND o.paid_at < $2 GROUP BY c.id,c.title ORDER BY total DESC,c.title LIMIT 5`,values)).rows;
  const esc=x=>String(x).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  return ['📊 <b>LAPORAN BULANAN NALA MEMBER</b>',esc(range.month)+' · WIB','','<b>Checkout dibuat</b>',`• Checkout: ${checkout.total}`,`• Member unik: ${checkout.members}`,`• Pending: ${checkout.pending}`,`• Kedaluwarsa: ${checkout.expired}`,`• Batal: ${checkout.cancelled}`,`• Gagal: ${checkout.failed}`,'','<b>Pembayaran lunas dalam bulan ini</b>',`• Transaksi: ${paid.total}`,`• Total: Rp ${Number(paid.amount).toLocaleString('id-ID')}`,`• Pembelian pertama: ${paid.total-paid.renewal}`,`• Pembelian berulang: ${paid.renewal}`,'','<b>Paket terlaris · transaksi lunas</b>',...plans.map(p=>`• ${esc(p.name.slice(0,150))}: ${p.total}`),'','<b>Kelas terlaris · akses terpilih</b>',...courses.map(p=>`• ${esc(p.name.slice(0,150))}: ${p.total}`),...(courses.length?[]:['• Tidak ada pembelian kelas terpilih']),'','Checkout dihitung dari waktu dibuat; pembayaran dari waktu lunas. Status checkout adalah status saat laporan dibuat. Pembelian berulang bukan bukti perpanjangan paket yang sama. Total bruto tercatat, belum dikurangi biaya/refund.'].join('\n');
}
async function main(){
  dotenv.config({quiet:true});
  const preview=process.argv.includes('--preview');
  const range=monthRange();
  const pool=new pg.Pool({host:process.env.DB_HOST,port:process.env.DB_PORT||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,ssl:process.env.DB_SSL==='true'?{rejectUnauthorized:false}:false,connectionTimeoutMillis:5000});
  const client=await pool.connect();
  try{
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout='15s'");
    const member=await report(client,range,true);
    const orders=(await client.query(`SELECT order_id,created_at AT TIME ZONE 'UTC' AS created_at FROM payment_order_details WHERE created_at < $1::timestamptz AT TIME ZONE 'UTC' AND order_id NOT LIKE 'MEMBER-%' ORDER BY created_at`,[range.end])).rows;
    await client.query('COMMIT');
    const provider=new midtransClient.Snap({isProduction:process.env.MIDTRANS_IS_PRODUCTION==='true',serverKey:process.env.MIDTRANS_SERVER_KEY});
    const products=await productReport(orders,id=>provider.transaction.status(id),range,true);
    const text=monthlySummary(range.month,member,products);
    if(preview){console.log(text);return;}
    const token=process.env.TELEGRAM_BOT_TOKEN;
    const ids=[...new Set(String(process.env.TELEGRAM_CHAT_ID||'').split(',').map(x=>x.trim()).filter(Boolean))];
    if(!token||!ids.length)throw Error('Telegram configuration missing');
    const dir=process.env.STATE_DIRECTORY||'/var/lib/nala-member-monthly';
    await fs.mkdir(dir,{recursive:true,mode:0o700});
    const file=dir+'/sent.json';
    let state;try{state=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;state={};}
    for(const id of ids){
      const key='products-v1:'+range.start+':'+id;if(state[key]&&!process.argv.includes('--refresh'))continue;
      const previous=state[key]?.message_id;
      const response=await fetch(`https://api.telegram.org/bot${token}/${previous?'editMessageText':'sendMessage'}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:id,...(previous?{message_id:previous}:{}),text,parse_mode:'HTML',disable_web_page_preview:true}),signal:AbortSignal.timeout(20000)});
      const body=await response.json();
      if(!response.ok||!body.ok)throw Error(`Telegram delivery failed HTTP ${response.status}`);
      state[key]={message_id:body.result.message_id,sent_at:new Date().toISOString()};
      await fs.writeFile(file+'.tmp',JSON.stringify(state),{mode:0o600});await fs.rename(file+'.tmp',file);
      console.log('Monthly report delivered');
    }
  }finally{client.release();await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Monthly report failed; inspect database/Telegram availability');process.exitCode=1;});
