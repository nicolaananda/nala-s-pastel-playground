export async function productReport(orders,status,range,summary=false){
  const groups=new Map();let pending=0,expired=0,failed=0,missing=0;
  for(const order of orders){
    let payment;try{payment=await status(order.order_id);}catch(e){if(String(e.httpStatusCode)==='404'){missing++;payment={};}else throw Error('Product payment verification unavailable');}
    const category=order.order_id.split('-')[0].replace(/[^A-Z0-9]/g,'');
    if(!groups.has(category))groups.set(category,{checkout:0,paid:0,amount:0});
    const g=groups.get(category);
    const created=new Date(order.created_at).toISOString();const inMonth=created>=range.start&&created<range.end;if(inMonth)g.checkout++;
    if(inMonth&&payment.transaction_status==='pending')pending++;
    if(inMonth&&payment.transaction_status==='expire')expired++;
    if(inMonth&&['cancel','deny','failure'].includes(payment.transaction_status))failed++;
    const paid=payment.transaction_status==='settlement'||(payment.transaction_status==='capture'&&payment.fraud_status==='accept');
    if(paid){
      const raw=payment.settlement_time||payment.transaction_time;
      if(!raw)throw Error('Missing product payment time');
      const date=new Date(raw.replace(' ','T')+(/[Zz]|[+-]\d\d:\d\d$/.test(raw)?'':'+07:00')).toISOString();
      if(date>=range.start&&date<range.end){const amount=Number(payment.gross_amount);if(!Number.isFinite(amount)||amount<0)throw Error('Invalid product payment amount');g.paid++;g.amount+=amount;}
    }
  }
  if(summary)return {groups:[...groups].map(([name,g])=>({name,...g})),missing};
  return ['','<b>🛍 Produk non-member · verifikasi Midtrans</b>',...Array.from(groups,([name,g])=>`• ${name}: checkout ${g.checkout}, lunas ${g.paid}, Rp ${g.amount.toLocaleString('id-ID')}`),`• Pending: ${pending} · Expired: ${expired} · Batal/gagal: ${failed}`,`• Order tidak ditemukan provider: ${missing}`,'Kategori: GRASP/G60 = Grasp, BOOK = buku, SKET = sketchbook, BELAJAR = kelas satuan.','Cakupan: order tersimpan di Nala. Status non-lunas saat laporan dibuat; order 404 tidak dianggap gagal/lunas.'].join('\n');
}
