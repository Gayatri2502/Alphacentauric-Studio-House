const DAY=86400000;
const RULES=Object.freeze({
 brief:{unit:'business',offsets:[3,7]},nda:{unit:'business',offsets:[3,7]},quote:{unit:'business',offsets:[3,6]},agreement:{unit:'business',offsets:[3,7]},feedback:{unit:'business',offsets:[3,7]},change:{unit:'business',offsets:[3,7]},acceptance:{unit:'business',offsets:[3,7]},payment:{unit:'calendar',offsets:[-2,0,7]},support:{unit:'calendar',offsets:[7]}
});
function shiftBusinessDays(date,days){const d=new Date(date);if(!Number.isFinite(d.getTime())||!Number.isInteger(days)||days<0)throw Error('Invalid reminder date');while(days>0){d.setUTCDate(d.getUTCDate()+1);if(d.getUTCDay()!==0&&d.getUTCDay()!==6)days--;}return d;}
function reminderDates(kind,base){const rule=RULES[kind];if(!rule)throw Error('Unknown reminder type');const date=new Date(base);if(!Number.isFinite(date.getTime()))throw Error('Invalid reminder date');return rule.offsets.map(n=>rule.unit==='business'?shiftBusinessDays(date,n):new Date(date.getTime()+n*DAY));}
function canSendReminder(item,now=new Date()){
 if(!item||item.status!=='pending'||item.paused||item.resolved||!item.dueAt||!Number.isFinite(new Date(item.dueAt).getTime())||new Date(item.dueAt)>now)return false;
 if(item.kind==='payment'&&(!Number.isFinite(Number(item.balance))||Number(item.balance)<=0))return false;
 if(item.kind==='quote'&&item.validUntil&&new Date(item.validUntil)<now)return false;
 return true;
}
module.exports={RULES,shiftBusinessDays,reminderDates,canSendReminder};
