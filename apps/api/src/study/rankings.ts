import { Store } from '../db.ts';
import { SearchConsoleCsvProvider } from '../providers/rankings.ts';
import { monthKey, monthStart, random } from './month.ts';

// Query, initial position, monthly change, daily impression baseline.
const queries = [
  ['attio crm',1.7,-0.3,850], ['attio pricing',3.2,-0.8,380],
  ['attio vs hubspot',9,-2.8,180], ['attio vs zoho crm',10.1,1.4,145],
  ['attio vs freshsales',12,-1.7,95], ['crm for startups',17,-4.2,650],
  ['best b2b crm',22,1.9,520], ['crm for small sales teams',14,-3,290],
  ['relationship management software',25,-2,335], ['crm with gmail integration',18,2.6,270],
  ['sales pipeline crm',31,-5.4,430], ['crm for long sales cycles',16,-0.9,140],
] as const;

export async function seedSearchRankings(store: Store) {
  const prefix = `${monthKey}:search`, parser = new SearchConsoleCsvProvider();
  let added=0;
  // Four exports fit the dashboard's four-snapshot and 100-row preview limits.
  for(let week=0;week<4;week++) {
    const key=`${prefix}:${week}`, csv=['Query,Date,Clicks,Impressions,Position'];
    let lastDate='';
    for(let day=Math.floor(week*30/4);day<Math.floor((week+1)*30/4);day++) {
      const date=new Date(monthStart+day*86400000);
      lastDate=date.toISOString().slice(0,10);
      for(const [index,[query,base,delta,volume]] of queries.entries()) {
        const rng=random(`${prefix}:${day}:${query}`);
        const pos=Math.max(1,base+delta*day/29+Math.min(1.1,base/7)*(Math.sin(day/3+index)+(rng()-0.5)*0.8));
        const impressions=Math.round(volume*([0,6].includes(date.getUTCDay())?0.68:1)*(0.84+0.32*rng()));
        const clicks=Math.round(impressions*(0.37/pos**0.95)*(0.8+0.4*rng()));
        csv.push(`${query},${lastDate},${clicks},${impressions},${pos.toFixed(1)}`);
      }
    }
    const body=parser.parse(csv.join('\n'));
    const existing=await store.db.query(`select count(*)::int n from marrai.search_rankings k join marrai.records r on r.project_id=k.project_id and r.id=k.import_id where r.project_id=$1 and r.kind='keywords' and r.origin='synthetic' and r.dedupe=$2`,[store.project.id,key]);
    if(existing.rows[0].n===body.rows.length) continue;
    body.summary=`Simulated keyword rankings, ${body.rows[0].date} to ${lastDate} · ${queries.length} CRM queries`;
    await store.add({kind:'keywords',key,title:`CRM keyword rankings · ${lastDate}`,at:`${lastDate}T00:00:00Z`,origin:'synthetic',provider:'Marrai simulation',body});
    added+=body.rows.length;
  }
  return {queries:queries.length,days:30,rows:queries.length*30,seededRows:added};
}
