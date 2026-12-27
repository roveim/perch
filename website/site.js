// Keep explicitly shared language pages stable; choose a language only on the neutral URL.
const languageKey='perch:site-language:v1';
function redirectPreferredLanguage(){
  if(location.pathname!=='/')return false;
  let saved;
  try{saved=localStorage.getItem(languageKey)}catch{}
  const preferred=navigator.languages?.[0]||navigator.language||'';
  if(saved!=='zh'&&(saved==='en'||!/^zh(?:-|$)/i.test(preferred)))return false;
  location.replace('/zh'+location.search+location.hash);
  return true;
}
const redirectingLanguage=redirectPreferredLanguage();

const buttons=[...document.querySelectorAll('button[data-id]')];
const stage=document.querySelector('.stage');
const language=document.querySelector('header a[lang]');
// The language switch is an explicit choice, including when storage is unavailable.
const chosenLanguage=language.getAttribute('lang').split('-')[0];
language.search=location.search;
language.addEventListener('click',()=>{
  try{localStorage.setItem(languageKey,chosenLanguage)}catch{}
});
const demo=document.getElementById('demo');
const demoPoster=demo?.querySelector('.demo-poster');
const demoFallback=demo?.querySelector('.demo-fallback');
let demoPlayer;
let holdDemo=false;
let timer;
let hovering=matchMedia('(hover:hover)').matches && stage.matches(':hover');
let current=Math.max(0,buttons.findIndex(b=>location.hash==='#preview-'+b.dataset.id));
function resetDemo(){
  if(!demoPlayer)return;
  demoPlayer.remove();
  demoPlayer=undefined;
  demoPoster.hidden=false;
  demoFallback.hidden=true;
}
function show(index){
  current=index;
  if(buttons[index]?.dataset.id!=='demo'){
    holdDemo=false;
    resetDemo();
  }
  buttons.forEach((button,i)=>{
    button.setAttribute('aria-pressed',String(i===index));
    document.getElementById(button.dataset.id).hidden=i!==index;
  });
  language.hash=location.hash&&!location.hash.startsWith('#preview-')
    ?location.hash:index?'preview-'+buttons[index].dataset.id:'';
}
function schedule(){
  clearTimeout(timer);
  if(hovering||document.hidden||holdDemo||demoPlayer)return;
  timer=setTimeout(()=>{show((current+1)%buttons.length);schedule()},buttons[current]?.dataset.id==='demo'?6500:3000);
}
buttons.forEach((button,i)=>button.addEventListener('click',()=>{
  holdDemo=button.dataset.id==='demo';
  show(i);
  schedule();
}));
demoPoster?.addEventListener('click',()=>{
  if(demo.hidden||demoPlayer)return;
  holdDemo=true;
  const player=document.createElement('iframe');
  player.className='demo-player';
  player.title='Perch YouTube demo';
  player.referrerPolicy='strict-origin-when-cross-origin';
  player.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
  player.allowFullscreen=true;
  player.src='https://www.youtube-nocookie.com/embed/mNp4WTY7ulw?autoplay=1&playsinline=1&rel=0';
  demoPlayer=player;
  demoPoster.hidden=true;
  demoFallback.hidden=false;
  demo.prepend(player);
  player.focus();
  schedule();
});
stage.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hovering=true;schedule()}});
stage.addEventListener('pointerleave',()=>{hovering=false;schedule()});
demo?.addEventListener('focusin',()=>{
  if(!demo.hidden){holdDemo=true;schedule();}
});
document.addEventListener('visibilitychange',schedule);
show(current);
schedule();

// Measure visits to the public Perch homepages after the main page has loaded.
(() => {
  const origin = 'https://perch.rove.im';
  if (redirectingLanguage || location.origin !== origin || !/^\/(?:en|zh)?$/.test(location.pathname)) return;

  // Keep honoring the choice of visitors who previously declined analytics.
  try {
    if (localStorage.getItem('perch:site-analytics:v1') === 'no') return;
  } catch {
    // Analytics does not depend on localStorage being available.
  }

  const measurementId = 'G-KHKN9LJ9YG';
  function loadAnalytics() {
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    gtag('consent', 'default', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    gtag('js', new Date());
    gtag('config', measurementId, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_domain: 'none',
      cookie_flags: 'SameSite=Lax;Secure',
      cookie_expires: 15552000,
      cookie_update: false,
      page_location: origin + location.pathname,
      page_referrer: '',
      send_page_view: true
    });

    const script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
    document.head.appendChild(script);
  }

  function scheduleAnalytics() {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(loadAnalytics, { timeout: 1500 });
    } else {
      window.setTimeout(loadAnalytics, 1000);
    }
  }

  if (document.readyState === 'complete') {
    scheduleAnalytics();
  } else {
    window.addEventListener('load', scheduleAnalytics, { once: true });
  }
})();
