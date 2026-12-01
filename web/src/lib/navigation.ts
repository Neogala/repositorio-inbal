export type NavLink = { href: string; label: string }
// href null = página aún sin contenido; se muestra sin enlace para no llevar a un 404.
export type FooterLink = { href: string | null; label: string }

// Menú principal, en el orden del prototipo. INBAL-333: Conexiones ocupa el lugar que tenía
// "Fondos" en el prototipo.
export const mainNav: NavLink[] = [
  { href: '/obras', label: 'Obras' },
  { href: '/acervos', label: 'Acervos' },
  { href: '/conexiones', label: 'Conexiones' },
  { href: '/curadurias', label: 'Curadurías' },
  { href: '/investigacion', label: 'Investigación' },
]

export const footerNav: { title: string; links: FooterLink[] }[] = [
  {
    title: 'Explorar',
    links: [
      { href: '/obras', label: 'Obras' },
      { href: '/acervos', label: 'Museos' },
      { href: '/curadurias', label: 'Curadurías' },
      // INBAL-331: Investigación pasa de Instituto a Explorar.
      { href: '/investigacion', label: 'Investigación' },
    ],
  },
  {
    title: 'Instituto',
    links: [
      // INBAL-37: páginas del panel (Contenido > Páginas); sin publicar dicen "Próximamente".
      // INBAL-331: Acerca del proyecto apunta a su página y Accesibilidad sale del pie.
      { href: '/acerca-del-proyecto', label: 'Acerca del proyecto' },
      { href: '/aviso-de-privacidad', label: 'Aviso de privacidad' },
      { href: '/aviso-legal', label: 'Aviso legal' },
    ],
  },
]
