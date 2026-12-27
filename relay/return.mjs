// The requester is fixed. No destination, arbitrary payload, key or model text
// can be supplied by the inbound link. The receiving tab checks its own request.
const launch=new URL(location.href);
const token=/^#second-look=([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.exec(launch.hash)?.[1];
const expected=Number(launch.searchParams.get('case'));
export function returnLink(report){
  if(!token||![1,10,20].includes(expected)||location.hash!==launch.hash||location.search!==launch.search||
    launch.searchParams.getAll('case').length!==1||report?.id!==expected||report.held!==false||
    report.production_action_authorized!==false||report.series!=='support-shift-8'||report.decision?.status!=='complete')return null;
  const {status,action,targets,delta,changes}=report.decision;
  const {late,counts,periods,policy}=report.checkedFacts;
  const data={request:token,id:expected,series:report.series,version:report.versions,
    facts:{late,counts,periods,policy},decision:{status,targets,delta,changes,action}};
  return 'https://riskrca-review.vercel.app/request/#shift-result='+encodeURIComponent(JSON.stringify(data));
}
