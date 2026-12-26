export function monthlySummary(month,member,products){
  const money=n=>'Rp '+Number(n).toLocaleString('id-ID');
  const names={G60:'Grasp',GRASP:'Grasp',BOOK:'Buku',SKET:'Sketchbook',BELAJAR:'Kelas satuan'};
  const rows=new Map([['Langganan member',{paid:Number(member.paid.total),amount:Number(member.paid.amount)}]]);
  let checkout=Number(member.checkout.total);
  for(const p of products.groups){const name=names[p.name]||'Produk lainnya';const row=rows.get(name)||{paid:0,amount:0};row.paid+=p.paid;row.amount+=p.amount;rows.set(name,row);checkout+=p.checkout;}
  const total=[...rows.values()].reduce((s,r)=>({paid:s.paid+r.paid,amount:s.amount+r.amount}),{paid:0,amount:0});
  return ['📊 <b>LAPORAN PENJUALAN NALA</b>',month,'',`💰 <b>${money(total.amount)}</b>`,`✅ ${total.paid} transaksi lunas`,'','<b>Rincian penjualan</b>',...[...rows].filter(([,r])=>r.paid).map(([name,r])=>`• ${name}: ${r.paid} pembelian · ${money(r.amount)}`),'',`🛒 ${checkout} checkout dibuat bulan ini`,...(products.missing?[`⚠️ ${products.missing} order perlu dicek; belum masuk total penjualan.`]:[]),'','Total pembayaran lunas, sebelum biaya/refund.'].join('\n');
}
