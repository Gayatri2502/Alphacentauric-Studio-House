// Demo records are deliberately marked and use their own IDs and invoice numbers.
const demoId = (kind, n) => `demo-${kind}-${String(n).padStart(2, '0')}`;
const date = (offset) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
export function addDemoData(data) {
  if (data.clients.some(c => c.id === demoId('client', 1))) return data;
  const clients=[], projects=[], invoices=[], expenses=[], payments=[], timeEntries=[];
  const work = ['Website design','Brand identity','Dashboard build','Content strategy','Mobile design','E-commerce setup','Research','SEO audit','Data analysis','Maintenance'];
  for (let i=1;i<=10;i++) {
    const clientId=demoId('client',i), projectId=demoId('project',i), invoiceId=demoId('invoice',i);
    const label = `DEMO ${String(i).padStart(2,'0')}`;
    clients.push({id:clientId,name:`${label} Client`,email:'',phone:'',company:'Sample client',address:'',currency:'INR',rate:1500,notes:'Demo data — not a real client.'});
    projects.push({id:projectId,name:`${label} ${work[i-1]}`,clientId,status:i%4===0?'Completed':i%5===0?'On hold':'Active',budget:15000+i*2500,notes:'Demo project.'});
    invoices.push({id:invoiceId,number:`DEMO-${String(i).padStart(3,'0')}`,clientId,projectId,issueDate:date(-i*5),dueDate:date(35-i*5),status:'sent',taxRate:0,discountPct:0,currency:'INR',paymentTerms:'Net 30',paymentMethod:'Bank transfer',recurring:'none',reference:'DEMO',notes:'Demo invoice — not a real transaction.',items:[{id:demoId('item',i),desc:`${label} ${work[i-1]}`,qty:1,rate:10000+i*1000}]});
    payments.push({id:demoId('payment',i),invoiceId,date:date(-i*3),amount:2000+i*300,method:'Bank transfer',notes:'DEMO payment — not a real transaction.'});
    expenses.push({id:demoId('expense',i),date:date(-i*4),vendor:`${label} Sample expense`,category:['Software','Office','Travel','Marketing','Equipment'][i%5],amount:300+i*180,currency:'INR',paymentMethod:'Card',billable:false,clientId:'',projectId,taxDeductible:false,receiptName:'',receiptData:'',notes:'Demo expense — not a real transaction.'});
    timeEntries.push({id:demoId('time',i),date:date(-i),projectId,description:`${label} ${work[i-1]}`,hours:1+(i%4),rate:1500,invoiced:false});
  }
  return {...data, clients:[...data.clients,...clients],projects:[...data.projects,...projects],invoices:[...data.invoices,...invoices],expenses:[...data.expenses,...expenses],payments:[...data.payments,...payments],timeEntries:[...data.timeEntries,...timeEntries]};
}
export function removeDemoData(data) {
  const groups = ['clients','projects','invoices','expenses','payments','timeEntries'];
  return {...data,...Object.fromEntries(groups.map(key => [key,(data[key] || []).filter(record => !/^demo-(client|project|invoice|expense|payment|time)-\d{2}$/.test(record.id || ''))]))};
}
