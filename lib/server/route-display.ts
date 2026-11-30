import type {RouteAssessment} from './shortcut-assessment.ts';
export function routeDisplay(assessment?:RouteAssessment){
 if(assessment==='full_route')return {full:true,label:'Valid',detail:'The original game accepted this finish. No restricted section-skipping, branch-switching, infinite-speed or grass-speed exploit was detected.'};
 return {full:false,label:assessment==='shortcuts_detected'?'Exploit detected':'Unverified',detail:assessment==='shortcuts_detected'?'Replay evidence confirms a shortcut, infinite-speed exploit or sustained grass-speed exploit. Original rules still apply; this score remains eligible.':'A full route could not be confirmed. This label does not prove exploitation. A retained replay can be reviewed and the classification corrected.'};
}
