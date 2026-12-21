/* Pure calculations. Work in cents until the display boundary. */
(function(){
  const cents = n => Math.round((Number(n) || 0)*100);
  function pool(account, goals){
    const rows = goals.filter(g=>!g.done && g.target_amount>0 && g.saving_account_id===account.id);
    const balance = Math.max(0,cents(account.balance));
    const shares = rows.map(g=>{
      const auto = rows.length===1 && g.allocated_amount==null;
      const amount = auto ? Math.min(balance,cents(g.target_amount)) : cents(g.allocated_amount);
      return {goal:g,auto,amount:amount/100};
    });
    const reserved = shares.reduce((sum,x)=>sum+cents(x.amount),0);
    return {shares,reserved:reserved/100,free:Math.max(0,balance-reserved)/100,short:Math.max(0,reserved-balance)/100};
  }
  function cashflow(txs,bills,month){
    let incoming=0,outgoing=0,remaining=0,unknown=0;
    const linked = new Map();
    for(const t of txs){
      if(t.source==='adjust') continue;
      const amount=cents(t.amount);
      if(t.kind==='income') incoming+=amount;
      outgoing+=cents(t.fee);
      if(t.kind==='expense'){
        outgoing+=amount;
        if(t.budget_item_id) linked.set(t.budget_item_id,(linked.get(t.budget_item_id)||0)+amount);
      }
    }
    for(const b of bills){
      if(!b.monthly || (b.paid||[]).includes(month)) continue;
      if(b.amount==null){unknown++;continue;}
      remaining+=Math.max(0,cents(b.amount)-(linked.get(b.id)||0));
    }
    return {net:(incoming-outgoing)/100,remaining:remaining/100,after:(incoming-outgoing-remaining)/100,unknown};
  }
  WK.finance={pool,cashflow};
})();
