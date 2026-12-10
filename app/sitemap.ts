import type {MetadataRoute} from 'next';
import {pages} from '@/lib/source-pages';
const base='https://www.venezialandsurvey.com';
export default function sitemap():MetadataRoute.Sitemap{
 return Object.entries(pages).filter(([key])=>key!=='projects_dock-permitting').map(([,page])=>page).map(page=>{const path=page.route.replace(/\/$/,'');return {url:`${base}${path||'/'}`,changeFrequency:'monthly',priority:path?0.7:1}});
}
