/**
 * Íconos refinados de las 6 prendas — estilo limpio con contornos y tonos suaves
 * (no saturados, claros y amigables en celular y PC).
 */
window.RoperiaIcons = (() => {
  const GARMENTS = [
    {
      key: 'remeras',
      label: 'Remeras',
      shortLabel: 'Remera',
      color: '#3B6FD8',
      softBg: '#F2F6FE',
      svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M22 12L10 18.5L15 30.5L21 27.5V52H43V27.5L49 30.5L54 18.5L42 12C40 16 36.5 18 32 18C27.5 18 24 16 22 12Z" fill="#EFF5FF" stroke="#273576" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M23.5 13C25.8 16.5 28.6 18 32 18C35.4 18 38.2 16.5 40.5 13" stroke="#3B6FD8" stroke-width="2.4" stroke-linecap="round"/>
        <line x1="21" y1="46" x2="43" y2="46" stroke="#3B6FD8" stroke-width="1.8" stroke-dasharray="3 3" opacity="0.65"/>
      </svg>`
    },
    {
      key: 'pantalones',
      label: 'Pantalones',
      shortLabel: 'Pantalón',
      color: '#5B63C6',
      softBg: '#F4F4FD',
      svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M18 11H46L49 54H36.8L32 30L27.2 54H15L18 11Z" fill="#F2F3FC" stroke="#273576" stroke-width="2.6" stroke-linejoin="round"/>
        <line x1="17.5" y1="17.5" x2="46.5" y2="17.5" stroke="#5B63C6" stroke-width="2.6"/>
        <line x1="32" y1="17.5" x2="32" y2="27" stroke="#273576" stroke-width="2" stroke-linecap="round"/>
        <path d="M18 22.5C21 22.5 23 24.5 23 27.5" stroke="#5B63C6" stroke-width="2" stroke-linecap="round"/>
        <path d="M46 22.5C43 22.5 41 24.5 41 27.5" stroke="#5B63C6" stroke-width="2" stroke-linecap="round"/>
      </svg>`
    },
    {
      key: 'abrigo',
      label: 'Abrigo',
      shortLabel: 'Abrigo',
      color: '#C94A43',
      softBg: '#FDF3F2',
      svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M22 11L11 19L8 40.5L16 42.5L19 28V54H45V28L48 42.5L56 40.5L53 19L42 11L37 16H27L22 11Z" fill="#FDF2F1" stroke="#273576" stroke-width="2.6" stroke-linejoin="round"/>
        <line x1="32" y1="16" x2="32" y2="54" stroke="#C94A43" stroke-width="2.5"/>
        <path d="M22 11L26 20.5L32 16.5L38 20.5L42 11" stroke="#C94A43" stroke-width="2.2" stroke-linejoin="round"/>
        <rect x="21" y="37.5" width="7" height="7" rx="1.5" stroke="#273576" stroke-width="1.9"/>
        <rect x="36" y="37.5" width="7" height="7" rx="1.5" stroke="#273576" stroke-width="1.9"/>
      </svg>`
    },
    {
      key: 'medias',
      label: 'Medias',
      shortLabel: 'Medias',
      color: '#2F9B75',
      softBg: '#F1FAF6',
      svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M35 12H49V31C49 34 48 36.5 46 38.5L38 45.5C35 48 30.5 47.5 28.5 44.5C26.5 41.5 27.5 37.5 30.5 35.5L35 32V12Z" fill="#F2FBF7" stroke="#273576" stroke-width="2.3" stroke-linejoin="round"/>
        <line x1="35" y1="17.5" x2="49" y2="17.5" stroke="#2F9B75" stroke-width="2.4"/>
        <path d="M18 16H32V35C32 38 31 40.5 29 42.5L21 49.5C18 52 13.5 51.5 11.5 48.5C9.5 45.5 10.5 41.5 13.5 39.5L18 36V16Z" fill="#EDF9F4" stroke="#273576" stroke-width="2.6" stroke-linejoin="round"/>
        <line x1="18" y1="22" x2="32" y2="22" stroke="#2F9B75" stroke-width="2.6"/>
        <path d="M13 42C15.5 42.5 17.5 44.5 18.5 47.5" stroke="#2F9B75" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`
    },
    {
      key: 'ropa_interior',
      label: 'Ropa Interior',
      shortLabel: 'R. Interior',
      color: '#7E64C4',
      softBg: '#F6F3FC',
      svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M12 19H52V28.5C45 30.5 40 37.5 38 47.5H26C24 37.5 19 30.5 12 28.5V19Z" fill="#F6F3FC" stroke="#273576" stroke-width="2.6" stroke-linejoin="round"/>
        <rect x="12" y="19" width="40" height="6" fill="#E8E1FA" stroke="#7E64C4" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M24 25C25.5 32 28 37 32 40C36 37 38.5 32 40 25" stroke="#7E64C4" stroke-width="1.9" stroke-linecap="round" opacity="0.8"/>
      </svg>`
    },
    {
      key: 'zapatillas',
      label: 'Zapatillas',
      shortLabel: 'Zapatillas',
      color: '#D97736',
      softBg: '#FDF6F0',
      svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M11 36L14 23C17 26 21 27 25 25L29 21L38 30C42 33 47 34 52 35C55 35.6 56 38 56 41V44.5H11V36Z" fill="#FEF6EE" stroke="#273576" stroke-width="2.6" stroke-linejoin="round"/>
        <rect x="10" y="44" width="47" height="6" rx="3" fill="#FDE8D5" stroke="#D97736" stroke-width="2.2"/>
        <line x1="30" y1="26" x2="34" y2="23" stroke="#D97736" stroke-width="2.3" stroke-linecap="round"/>
        <line x1="34" y1="30" x2="38" y2="27" stroke="#D97736" stroke-width="2.3" stroke-linecap="round"/>
        <path d="M16 39H29" stroke="#273576" stroke-width="1.9" stroke-linecap="round" opacity="0.55"/>
      </svg>`
    }
  ];

  const UI_ICONS = {
    calendar: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    tshirt: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3.5c1.1 1.6 2.5 2.4 4 2.4s2.9-.8 4-2.4L21.5 7l-2.2 4.3-2.5-1.1V20.5H7.2V10.2l-2.5 1.1L2.5 7 8 3.5z"/></svg>`,
    pantry: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="6.5" ry="2.5"/><path d="M5.5 5v14c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5V5"/><path d="M5.5 10.5c0 1.3 2.9 2.2 6.5 2.2s6.5-.9 6.5-2.2"/><path d="M5.5 15c0 1.3 2.9 2.2 6.5 2.2s6.5-.9 6.5-2.2"/></svg>`,
    users: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    box: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
    stats: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
    settings: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    logout: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
    pdf: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M12 18v-6"/><path d="M9 15l3 3 3-3"/></svg>`,
    print: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
    install: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="7" x2="12" y2="14"/><polyline points="9 11 12 14 15 11"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`,
    search: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
    plus: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    camera: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
    shield: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`
  };

  function getGarment(key) {
    return GARMENTS.find((g) => g.key === key) || GARMENTS[0];
  }

  return {
    GARMENTS,
    UI_ICONS,
    getGarment
  };
})();
