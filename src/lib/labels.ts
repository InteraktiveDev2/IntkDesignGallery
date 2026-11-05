import type { ColorFamily } from './color';

/** Theme facet values are stored raw ("light"/"dark"/"both") and labeled here. */
export const THEME_LABELS: Record<string, string> = {
  light: 'Claro',
  dark: 'Oscuro',
  both: 'Ambos',
};

export const DENSITY_LABELS: Record<string, string> = {
  compact: 'Compacta',
  comfortable: 'Cómoda',
  spacious: 'Amplia',
};

/** Shared vocabulary for businessTypes and industries (kebab-case tokens). */
export const BIZ_LABELS: Record<string, string> = {
  ai: 'IA',
  agency: 'Agencia',
  architecture: 'Arquitectura',
  automotive: 'Automotriz',
  beauty: 'Belleza',
  crypto: 'Cripto',
  design: 'Diseño',
  devtools: 'DevTools',
  ecommerce: 'E-commerce',
  education: 'Educación',
  energy: 'Energía',
  entertainment: 'Entretenimiento',
  fashion: 'Moda',
  fintech: 'Fintech',
  fitness: 'Fitness',
  food: 'Gastronomía',
  gaming: 'Gaming',
  health: 'Salud',
  hospitality: 'Hotelería',
  legal: 'Legal',
  logistics: 'Logística',
  manufacturing: 'Manufactura',
  media: 'Media',
  nonprofit: 'Sin fines de lucro',
  other: 'Otro',
  productivity: 'Productividad',
  realestate: 'Inmobiliaria',
  retail: 'Retail',
  saas: 'SaaS',
  sports: 'Deportes',
  technology: 'Tecnología',
  travel: 'Viajes',
};

/** Human labels for the controlled design-style vocabulary. */
export const STYLE_LABELS: Record<string, string> = {
  'minimal-swiss': 'Minimal / Swiss',
  editorial: 'Editorial',
  'dark-cinematic': 'Dark cinematográfico',
  'gradient-mesh': 'Gradientes / Mesh',
  glassmorphism: 'Glassmorphism',
  brutalist: 'Brutalista',
  neubrutalism: 'Neobrutalista',
  'retro-vintage': 'Retro / Vintage',
  'playful-colorful': 'Colorido / Lúdico',
  'luxury-premium': 'Lujo / Premium',
  'technical-terminal': 'Técnico / Terminal',
  'organic-soft': 'Orgánico / Suave',
  typographic: 'Tipográfico',
  monochrome: 'Monocromo',
  '3d-immersive': '3D / Inmersivo',
  'motion-heavy': 'Motion / Animación',
  'illustration-led': 'Ilustración',
  'photo-led': 'Fotografía',
  collage: 'Collage',
  'bento-grid': 'Bento / Grilla',
  y2k: 'Y2K',
  'art-deco': 'Art Déco',
};

const SOURCE_LABELS: Record<string, string> = {
  'design.fish': 'Design.fish',
  'voltagent/awesome-design-md': 'awesome-design-md',
  'styles.refero.design': 'Refero',
  'designmd.app': 'designmd.app',
  webdesignhot: 'WebDesignHot',
  'shadcn.io': 'shadcn.io',
  'getmd.design': 'getmd.design',
  siteinspire: 'siteinspire',
  landbook: 'Land-book',
  lapa: 'Lapa Ninja',
  httpster: 'Httpster',
  minimalgallery: 'Minimal Gallery',
  saaslandingpage: 'SaaS Landing Page',
  'ecomm-design': 'Ecomm Design',
};

export const FAMILY_LABELS: Record<ColorFamily, string> = {
  neutral: 'Neutro',
  red: 'Rojo',
  orange: 'Naranja',
  yellow: 'Amarillo',
  green: 'Verde',
  teal: 'Cian',
  blue: 'Azul',
  purple: 'Violeta',
  pink: 'Rosa',
};

export const BUCKET_LABELS: Record<string, string> = {
  '1-3': '1–3 colores',
  '4-6': '4–6 colores',
  '7-9': '7–9 colores',
  '10+': '10+ colores',
};

export type FacetId =
  | 'types'
  | 'styles'
  | 'themes'
  | 'sources'
  | 'industries'
  | 'fonts'
  | 'families'
  | 'densities'
  | 'buckets';

/** Spanish titles for each facet group, shared by panel, chips and search. */
export const FACET_LABELS: Record<FacetId, string> = {
  industries: 'Rubros',
  styles: 'Estilos de diseño',
  types: 'Tipos de negocio',
  themes: 'Tema',
  sources: 'Origen del registro',
  fonts: 'Tipografías',
  families: 'Familia de color',
  densities: 'Densidad',
  buckets: 'Tamaño de paleta',
};

/** Human label for a facet value; unmapped identifiers (styles, fonts) stay as-is. */
export function facetLabel(facet: FacetId, value: string): string {
  switch (facet) {
    case 'themes':
      return THEME_LABELS[value] ?? value;
    case 'densities':
      return DENSITY_LABELS[value] ?? value;
    case 'types':
    case 'industries':
      return BIZ_LABELS[value] ?? value;
    case 'sources':
      return SOURCE_LABELS[value] ?? value;
    case 'families':
      return FAMILY_LABELS[value as ColorFamily] ?? value;
    case 'buckets':
      return BUCKET_LABELS[value] ?? value;
    case 'styles':
      return STYLE_LABELS[value] ?? value;
    case 'fonts':
      return value;
  }
}

/** Short badge label for the card overlay. */
export function sourceBadge(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}
