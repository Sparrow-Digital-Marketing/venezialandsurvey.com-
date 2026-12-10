import type {NextConfig} from 'next';
// Old WordPress example/attachment pages (indexed before launch) -> the matching service page.
// Map from SEO's launch scan (PROPOSED-REDIRECT-MAP.md, 2026-12-10). 301 per request; both slash variants.
const legacy:Record<string,string>={
 'boundary-example-1':'/projects/boundary','boundary-survey-2':'/projects/boundary','boundary-survey-3':'/projects/boundary',
 'dock-survey-example-1':'/projects/facility-lines','dock-survey-example-2':'/projects/facility-lines','dock-survey-example-3':'/projects/facility-lines',
 'topographic-survey-example-1':'/projects/topographic','topographic-survey-example-2':'/projects/topographic','topographic-survey-example-3':'/projects/topographic',
 '2379-2':'/projects/site-survey','site-plan-example-2':'/projects/site-survey','site-plan-example-3':'/projects/site-survey',
 'lot-survey-example-1':'/projects/lot-survey','lot-survey-example-2':'/projects/lot-survey',
 'subdivision-example-1':'/projects/subdivision','subdivision-example-2':'/projects/subdivision',
 // Duplicate service page: every link already points to facility-lines.
 'projects/dock-permitting':'/projects/facility-lines',
};
const config:NextConfig={
 // We normalize trailing slashes ourselves (last rule) so legacy URLs reach their target in one hop.
 skipTrailingSlashRedirect:true,
 async redirects(){
  return [
   ...Object.entries(legacy).flatMap(([from,destination])=>[
    {source:`/${from}`,destination,statusCode:301 as const},
    {source:`/${from}/`,destination,statusCode:301 as const},
   ]),
   {source:'/:path+/',destination:'/:path+',permanent:true},
  ];
 },
};
export default config;
