import type {MetadataRoute} from 'next';
import {pages} from '@/lib/source-pages';
const base='https://www.venezialandsurvey.com';
export default function sitemap():MetadataRoute.Sitemap{
 return Object.values(pages).map(page=>{const path=page.route.replace(/\/$/,'');return {url:`${base}${path||'/'}`,changeFrequency:'monthly',priority:path?0.7:1}});
}
