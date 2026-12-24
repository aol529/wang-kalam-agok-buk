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

  function render(){
    $('section-links').innerHTML = `
      <div class="section-head"><div><h1>Links</h1><p class="muted">All the apps and websites in one place.</p></div></div>
      <div class="links-grid">${LINKS.map(x => `
        <article class="panel">
          <h2>${WK.icon(x.icon)} ${esc(x.name)}</h2>
          <p class="muted">${esc(x.about)}</p>
          <div class="links-row">
            ${x.links.map(([label, url], i) => `<a class="btn${i ? '' : ' primary'}" href="${esc(url)}" target="_blank" rel="noopener" aria-label="${esc(x.name + ': ' + label)}">${esc(label)}</a>`).join('')}
            ${x.apk ? `<a class="btn" href="${esc(x.apk)}" aria-label="${esc(x.name)}: Android app">📱 Android app</a>` : ''}
          </div>
          ${x.apk || x.webOnly ? '' : '<p class="muted small">The Android app has no public download yet.</p>'}
        </article>`).join('')}
      </div>`;
  }

  WK.section({ name: 'links', label: 'Links', render });
})();
