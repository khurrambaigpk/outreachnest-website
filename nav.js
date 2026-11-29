/* OutreachNest — Shared Navbar
   Edit ONLY this file to change nav on all pages.
   Auto-sets active class based on current URL path.
*/
(function(){
  var path = window.location.pathname.replace(/\/$/, '') || '/';

  var badgeLinks = [
    { href: '/marketplace', label: '🛒 Marketplace', style: 'background:#d1fae5;color:#065f46;border:1.5px solid #10b981;' },
    { href: '/market',      label: '📈 Market',      style: 'background:#1e3a5f;color:#60a5fa;border:1.5px solid #3b82f6;' },
    { href: '/solar-calculator', label: '☀️ Free Tools', style: 'background:#fef3c7;color:#92400e;border:1.5px solid #f59e0b;' },
  ];

  var badgeStyle = 'display:inline-flex;align-items:center;gap:4px;border-radius:20px;padding:3px 11px;font-weight:700;font-size:13px;text-decoration:none;white-space:nowrap;line-height:1.2;vertical-align:middle;';

  function isActive(href) {
    if (href === '/') return path === '/';
    return path === href || path.startsWith(href + '/');
  }

  var servicesActive = ['/services','/niches','/download'].some(function(h){ return isActive(h); });
  var companyActive  = ['/about','/blog'].some(function(h){ return isActive(h); });

  // Dropdown CSS (injected once)
  if (!document.getElementById('nav-dropdown-style')) {
    var st = document.createElement('style');
    st.id = 'nav-dropdown-style';
    st.textContent = [
      '.nav-drop{position:relative;display:inline-block}',
      '.nav-drop > .drop-toggle{cursor:pointer;display:inline-flex;align-items:center;gap:4px}',
      '.nav-drop > .drop-toggle::after{content:"▾";font-size:10px;opacity:.6}',
      '.drop-menu{display:none;position:absolute;top:calc(100% + 8px);left:0;background:var(--card,#fff);border:1px solid var(--line,#e5e7eb);border-radius:12px;min-width:160px;box-shadow:0 8px 24px rgba(0,0,0,.10);z-index:9999;padding:6px 0;white-space:nowrap}',
      '.nav-drop:hover .drop-menu,.nav-drop:focus-within .drop-menu{display:block}',
      '.drop-menu a{display:block;padding:9px 18px;font-size:14px;font-weight:500;color:var(--body,#374151);text-decoration:none}',
      '.drop-menu a:hover{background:var(--leaf-soft,#f0fdf4);color:var(--leaf-deep,#065f46)}',
      '.drop-menu a.active{color:var(--leaf-deep,#065f46);font-weight:700}',
    ].join('');
    document.head.appendChild(st);
  }

  function dropHtml(label, isAct, items) {
    var itemsHtml = items.map(function(it){
      return '<a href="' + it.href + '" class="' + (isActive(it.href) ? 'active' : '') + '">' + it.label + '</a>';
    }).join('');
    return '<div class="nav-drop">' +
      '<span class="drop-toggle ' + (isAct ? 'active' : '') + '">' + label + '</span>' +
      '<div class="drop-menu">' + itemsHtml + '</div>' +
    '</div>';
  }

  // Desktop badge links
  var desktopBadges = badgeLinks.map(function(l){
    var active = isActive(l.href) ? ' class="active"' : '';
    return '<a href="' + l.href + '" style="' + badgeStyle + l.style + '"' + active + '>' + l.label + '</a>';
  }).join('');

  // Mobile menu — flat list
  var mobileLinks = [
    { href: '/',         label: 'Home' },
    { href: '/services', label: 'Services' },
    { href: '/niches',   label: 'Niches' },
    { href: '/download', label: 'Download' },
    { href: '/blog',     label: 'Blog' },
    { href: '/about',    label: 'About' },
  ].map(function(l){
    return '<a href="' + l.href + '" class="' + (isActive(l.href) ? 'active' : '') + '">' + l.label + '</a>';
  }).join('');

  var mobileBadges = badgeLinks.map(function(l){
    return '<a href="' + l.href + '" class="' + (isActive(l.href) ? 'active' : '') + '">' + l.label + '</a>';
  }).join('');

  var desktopNav =
    '<a href="/" class="' + (isActive('/') ? 'active' : '') + '">Home</a>' +
    dropHtml('Services', servicesActive, [
      { href: '/services',  label: 'Guest Posts & Services' },
      { href: '/niches',    label: 'Our Niches' },
      { href: '/download',  label: 'Download Finder' },
    ]) +
    '<a href="/blog" class="' + (isActive('/blog') ? 'active' : '') + '">Blog</a>' +
    dropHtml('Company', companyActive, [
      { href: '/about',   label: 'About Us' },
      { href: '/contact', label: 'Contact' },
    ]) +
    desktopBadges;

  var html =
    '<nav>' +
      '<div class="wrap nav-inner">' +
        '<a href="/" class="logo"><span class="logo-mark"></span>OutreachNest</a>' +
        '<div class="nav-links">' + desktopNav + '</div>' +
        '<a href="/contact" class="nav-cta">Get in touch</a>' +
        '<button class="menu-btn" id="menu-btn" aria-label="Menu"><span></span><span></span><span></span></button>' +
      '</div>' +
      '<div class="mobile-menu" id="mobile-menu">' + mobileLinks + mobileBadges + '<a href="/contact" class="m-cta">Get in touch</a></div>' +
      '<div class="nav-badges-row">' + desktopBadges + '</div>' +
    '</nav>';

  var holder = document.getElementById('nav-holder');
  if (holder) holder.innerHTML = html;

  // Mobile menu toggle
  document.addEventListener('DOMContentLoaded', function(){
    var btn = document.getElementById('menu-btn');
    var menu = document.getElementById('mobile-menu');
    if (btn && menu) {
      btn.addEventListener('click', function(){
        menu.classList.toggle('open');
        btn.classList.toggle('open');
      });
    }
  });
})();
