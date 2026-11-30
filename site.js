'use strict';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const menu=$('.menu-toggle'), nav=$('#main-nav');
menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));nav.classList.toggle('open',open);menu.textContent=open?'Cerrar':'Menú';});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){nav.classList.remove('open');menu.setAttribute('aria-expanded','false');menu.textContent='Menú';$$('details[open]').forEach(x=>x.open=false);}});
$$('nav details').forEach(el=>el.addEventListener('toggle',()=>{if(el.open)$$('nav details').filter(x=>x!==el).forEach(x=>x.open=false);}));
document.addEventListener('click',e=>{if(!e.target.closest('nav'))$$('details[open]').forEach(x=>x.open=false);});
$$('[data-contact]').forEach(b=>b.addEventListener('click',()=>$('#contact').showModal()));
$$('[data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
$$('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
$('#newsletter')?.addEventListener('submit',e=>{e.preventDefault();$('#newsletter-status').textContent='Vista previa: no se ha enviado ni guardado tu correo. La newsletter está pendiente de activar.';});
const photoButtons=$$('[data-photo]');let photoIndex=0;
function showPhoto(i){photoIndex=(i+photoButtons.length)%photoButtons.length;const b=photoButtons[photoIndex];$('#lightbox-image').src=b.dataset.photo;$('#lightbox-image').alt=b.dataset.caption;$('#lightbox-caption').textContent=b.dataset.caption;}
photoButtons.forEach((b,i)=>b.addEventListener('click',()=>{showPhoto(i);$('#lightbox').showModal();}));
$('[data-prev]').addEventListener('click',()=>showPhoto(photoIndex-1));$('[data-next]').addEventListener('click',()=>showPhoto(photoIndex+1));
$('#lightbox').addEventListener('keydown',e=>{if(e.key==='ArrowRight')showPhoto(photoIndex+1);if(e.key==='ArrowLeft')showPhoto(photoIndex-1);});
$$('[data-play]').forEach(b=>b.addEventListener('click',()=>{const url=new URL(b.dataset.play);const iframe=document.createElement('iframe');iframe.title='Reproductor de '+b.closest('article').querySelector('h2').textContent;iframe.allow='encrypted-media; fullscreen; picture-in-picture';iframe.referrerPolicy='strict-origin-when-cross-origin';if(url.hostname==='open.spotify.com'){iframe.src='https://open.spotify.com/embed'+url.pathname+'?theme=0';iframe.height='352';}else if(url.hostname==='www.youtube.com'){window.DGYouTubePreview.open({id:url.searchParams.get('v'),title:b.closest('article').querySelector('h2').textContent});return;}else return;$('#embed').replaceChildren(iframe);$('#player').showModal();}));
$('#player').addEventListener('close',()=>$('#embed').replaceChildren());
$$('[data-soundcloud]').forEach(button=>button.addEventListener('click',()=>{const iframe=document.createElement('iframe');iframe.title='Escuchar '+button.dataset.title;iframe.src='https://w.soundcloud.com/player/?url='+encodeURIComponent(button.dataset.soundcloud)+'&color=%23761616&auto_play=false&show_artwork=true&visual=false';iframe.height='300';iframe.allow='encrypted-media';$('#embed').replaceChildren(iframe);$('#player').showModal();}));
$$('[data-year]').forEach(b=>b.addEventListener('click',()=>{$$('[data-year]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));$$('.launch-card').forEach(el=>el.hidden=b.dataset.year!=='all'&&el.dataset.releaseYear!==b.dataset.year);}));
const releaseContent=$('[data-release]')?fetch('content.json?v='+($('meta[name=content-version]')?.content||'1')).then(r=>{if(!r.ok)throw Error('content');return r.json();}):null;
$$('[data-release]').forEach(b=>b.addEventListener('click',async()=>{try{const data=await releaseContent,t=data.tracks[Number(b.dataset.release)];$('#release-cover').src=t.image;$('#release-cover').alt=t.title;$('#release-name').textContent=t.title;const links=[['Spotify',t.url],...(t.apple?[['Apple Music',t.apple]]:[])].map(([label,url])=>{const a=document.createElement('a');a.textContent='Escuchar en '+label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;});$('#release-platforms').replaceChildren(...links);$('#release-detail').showModal();}catch{window.location.href='https://open.spotify.com/artist/6kuKoUwoqmzqP0vXmkgOH1';}}));
if($('.hero')){
 const observer=new IntersectionObserver(entries=>{entries.forEach(e=>{if(e.isIntersecting)$$('.side-nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+e.target.id));});},{rootMargin:'-20% 0px -50% 0px'});$$('main>section[id]').forEach(x=>observer.observe(x));
 const hero=$('.hero');
 let scrollFrame=0;
 const updateIntro=()=>{scrollFrame=0;hero.classList.add('intro-motion');const rect=hero.getBoundingClientRect();const progress=Math.max(0,Math.min(1,-rect.top/(rect.height*.9)));hero.style.setProperty('--intro-progress',progress.toFixed(4));};
 const scheduleIntro=()=>{if(!scrollFrame)scrollFrame=requestAnimationFrame(updateIntro);};
 window.addEventListener('scroll',scheduleIntro,{passive:true});window.addEventListener('resize',scheduleIntro,{passive:true});updateIntro();
}
// Los bloques entran al llegar a la pantalla; la observación no bloquea el scroll.
const revealElements=$$('.latest-header,.launch-card,.events>h2,.show-row,.photo-section>h2,.photo-card,.north-feature>div,.north-feature>img,.listing>h1,.release,.session-card,.sessions-heading,.tour-page>h1');
const revealObserver=new IntersectionObserver(entries=>entries.forEach(entry=>{entry.target.classList.toggle('is-visible',entry.isIntersecting||entry.boundingClientRect.top<0);}),{threshold:0,rootMargin:'0px 0px -35px 0px'});
revealElements.forEach(el=>{el.classList.add('scroll-reveal');if(el.getBoundingClientRect().top<innerHeight-35)el.classList.add('is-visible');revealObserver.observe(el);});

$$('[data-thumbnail-id]').forEach(image=>{const fallback=()=>{if(image.dataset.fallback)return;image.dataset.fallback='true';image.src='https://i.ytimg.com/vi/'+image.dataset.thumbnailId+'/hqdefault.jpg';};image.addEventListener('error',fallback);image.addEventListener('load',()=>{if(image.naturalWidth<320)fallback();});if(image.complete&&image.naturalWidth<320)fallback();});
