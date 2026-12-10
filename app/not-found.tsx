import Link from 'next/link';
const links:[string,string][]=[['/','Home'],['/services','Services'],['/about','About'],['/contact','Contact']];
export default function NotFound(){return <main style={{padding:'60px 24px',background:'white',minHeight:'100vh',fontFamily:'Arial, Helvetica, sans-serif',color:'#333645',textAlign:'center'}}>
{/* eslint-disable-next-line @next/next/no-img-element */}
 <Link href="/"><img src="/source-assets/29b571a440243d.png" width={300} height={59} alt="Venezia & Associates Logo" style={{maxWidth:'80%',height:'auto'}}/></Link>
 <h1 style={{fontSize:32,margin:'40px 0 12px'}}>Page not found</h1>
 <p>Sorry, this page could not be found. Try one of these pages, or call us at <a href="tel:+15853963267" style={{color:'#e10707',whiteSpace:'nowrap'}}>585-396-3267</a>.</p>
 <nav aria-label="Main pages" style={{display:'flex',gap:24,justifyContent:'center',flexWrap:'wrap',marginTop:24}}>{links.map(([href,label])=><Link key={href} href={href} style={{color:'#e10707',fontWeight:600}}>{label}</Link>)}</nav>
</main>}
