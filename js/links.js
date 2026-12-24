/* Links: every app and website in one place. The same list is in the app
   (wang-kalam-agok-buk-android ui/LinksScreen.kt): change both together.
   Only public addresses belong here: this file can be read by anyone. */
(function(){
  'use strict';
  const { $, esc } = WK;
  const PAGES = 'https://aol529.github.io/', GIT = 'https://github.com/aol529/';

  // links: [label, address]; the first is the website. apk: the newest Android app, if it is public.
  const LINKS = [
    { name: "Wang' Kalam Agok Buk", icon: 'journal', about: 'This journal, planner and legacy site.',
      links: [['Website', PAGES + 'wang-kalam-agok-buk/']], apk: GIT + 'wang-kalam-agok-buk/releases/latest/download/WangKalam.apk' },
    { name: "Belle's n' Barz", icon: 'dumbbell', about: 'The gym: classes, training, shop and members.',
      links: [['Website', PAGES + 'Bells-N-Barz/'], ['Staff portal', PAGES + 'Bells-N-Barz/staff.html']], apk: GIT + 'Bells-N-Barz/releases/latest/download/BellsNBarz.apk' },
    { name: 'Cham-Chuma', icon: 'flame', about: 'The offline training log, no account needed.',
      links: [['Website', PAGES + 'Bells-N-Barz/chuma.html']], apk: GIT + 'Bells-N-Barz/releases/download/chuma-latest/ChamChuma.apk' },
    { name: "Belle's n' Barz TV", icon: 'target', about: 'Workout timer, big screen and broadcast studio.',
      links: [['Website', PAGES + 'bellesnbarz-tv/'], ['Guide', PAGES + 'bellesnbarz-tv/guide.html']] },
    { name: 'Fitball', icon: 'star', about: 'Train through a football match.',
      links: [['Website', PAGES + 'fitball/']], apk: GIT + 'fitball/releases/latest/download/Fitball.apk' },
    { name: 'Kanam Logistics', icon: 'globe', about: 'Supplies, Pishori rice and road works.',
      links: [['Website', PAGES + 'kanam-logistics/'], ['Staff portal', PAGES + 'kanam-logistics/portal/']] },
    { name: 'Bible Reading Plan', icon: 'bible', about: 'Daily readings, notes and prayers.',
      links: [['Website', PAGES + 'bible-reading-plan/']] },
    { name: 'Meal Plan', icon: 'food', about: 'The meal planning sandbox. Website only.', webOnly: true,
      links: [['Website', PAGES + 'meal-plan-sandbox/']] }
  ];

  // The phone's share sheet; on a computer without one, the text is copied instead.
  const shareText = x => x.name + '\n' + x.links[0][1] + (x.apk ? '\nAndroid app: ' + x.apk : '');
  async function share(x){
    const text = shareText(x);
    if (navigator.share){
      try { await navigator.share({ title: x.name, text }); return; }
      catch (e){ if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); WK.toast('Link copied. Paste it anywhere.'); }
    catch (e){ WK.toast('Couldn’t share. The address is ' + x.links[0][1]); }
  }

  function render(){
    $('section-links').innerHTML = `
      <div class="section-head"><div><h1>Links</h1><p class="muted">All the apps and websites in one place.</p></div></div>
      <div class="links-grid">${LINKS.map((x, n) => `
        <article class="panel">
          <h2>${WK.icon(x.icon)} ${esc(x.name)}</h2>
          <p class="muted">${esc(x.about)}</p>
          <div class="links-row">
            ${x.links.map(([label, url], i) => `<a class="btn${i ? '' : ' primary'}" href="${esc(url)}" target="_blank" rel="noopener" aria-label="${esc(x.name + ': ' + label)}">${esc(label)}</a>`).join('')}
            ${x.apk ? `<a class="btn" href="${esc(x.apk)}" aria-label="${esc(x.name)}: Android app">📱 Android app</a>` : ''}
            <button type="button" class="btn" data-share="${n}" aria-label="Share ${esc(x.name)}">Share</button>
          </div>
          ${x.apk || x.webOnly ? '' : '<p class="muted small">The Android app has no public download yet.</p>'}
        </article>`).join('')}
      </div>`;
    $('section-links').querySelectorAll('[data-share]').forEach(b => { b.onclick = () => share(LINKS[+b.dataset.share]); });
  }

  WK.section({ name: 'links', label: 'Links', render });
})();
