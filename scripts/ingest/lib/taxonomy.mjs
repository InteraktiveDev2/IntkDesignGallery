/**
 * Canonical vocabularies + mapping tables for classification.
 *
 * Everything here is DATA, so extending the taxonomy means adding entries,
 * never touching classifier logic. Synonyms cover English and Spanish
 * (the library serves a Spanish-speaking team). Multi-word synonyms are
 * matched as substrings; single words use boundary matching so, e.g., "ai"
 * matches "AI-powered" but not "said".
 */
import { normalizeText } from './text.mjs';

/** Canonical industry tokens (single `industry`, 1-3 `business_type`). */
export const INDUSTRIES = [
  'ai', 'agency', 'architecture', 'automotive', 'beauty', 'crypto', 'design',
  'devtools', 'ecommerce', 'education', 'energy', 'entertainment', 'fashion',
  'fintech', 'fitness', 'food', 'gaming', 'health', 'hospitality', 'legal',
  'logistics', 'manufacturing', 'media', 'nonprofit', 'productivity',
  'realestate', 'retail', 'saas', 'sports', 'technology', 'travel', 'other',
];

/** Canonical style tokens (1-4 `design_styles`). */
export const STYLES = [
  'minimal-swiss', 'editorial', 'dark-cinematic', 'gradient-mesh',
  'glassmorphism', 'brutalist', 'neubrutalism', 'retro-vintage',
  'playful-colorful', 'luxury-premium', 'technical-terminal', 'organic-soft',
  'typographic', 'monochrome', '3d-immersive', 'motion-heavy',
  'illustration-led', 'photo-led', 'collage', 'bento-grid', 'y2k', 'art-deco',
];

/** industry token -> keyword synonyms (en + es). */
export const INDUSTRY_SYNONYMS = {
  ai: ['ai', 'artificial intelligence', 'machine learning', 'llm', 'llms', 'chatbot', 'chatgpt', 'gpt', 'copilot', 'neural', 'deep learning', 'inteligencia artificial', 'ia', 'aprendizaje automatico'],
  agency: ['agency', 'agencies', 'agencia', 'agencias', 'consultancy', 'consulting', 'consultora', 'consultoria', 'creative studio', 'branding agency'],
  architecture: ['architecture', 'architect', 'architectural', 'architects', 'arquitectura', 'arquitecto', 'construction', 'construccion', 'building', 'interior design', 'interiorismo', 'landscape design', 'paisajismo'],
  automotive: ['automotive', 'automovil', 'car', 'cars', 'vehicle', 'vehicles', 'vehiculo', 'hypercar', 'automovilismo', 'dealership', 'motors', 'automotriz'],
  beauty: ['beauty', 'skincare', 'cosmetics', 'makeup', 'perfume', 'fragrance', 'belleza', 'cosmetica', 'maquillaje', 'barber', 'salon', 'spa', 'skin care'],
  crypto: ['crypto', 'cryptocurrency', 'blockchain', 'web3', 'nft', 'nfts', 'defi', 'bitcoin', 'ethereum', 'token', 'tokens', 'wallet', 'cripto', 'criptomoneda', 'cadena de bloques'],
  design: ['design', 'designer', 'designers', 'graphic design', 'ux design', 'ui design', 'diseno', 'disenador', 'grafico', 'typography', 'art direction'],
  devtools: ['developer', 'developers', 'development tools', 'devtools', 'code', 'coding', 'api', 'apis', 'sdk', 'cli', 'open source', 'devops', 'programming', 'programacion', 'framework', 'repository', 'git', 'terminal app'],
  ecommerce: ['ecommerce', 'e-commerce', 'ecommerce store', 'shop', 'shopping', 'store', 'stores', 'tienda', 'marketplace', 'dropshipping', 'online store', 'checkout', 'product catalog', 'catalogue'],
  education: ['education', 'educational', 'school', 'schools', 'university', 'universities', 'college', 'academy', 'course', 'courses', 'training', 'learn', 'educacion', 'escuela', 'universidad', 'colegio', 'academia', 'curso', 'cursos', 'capacitacion', 'aprendizaje'],
  energy: ['energy', 'solar', 'wind', 'renewable', 'renewables', 'sustainability', 'climate', 'petroleum', 'utilities', 'energia', 'solar', 'renovable', 'sostenibilidad', 'clima', 'petroleo', 'electricity'],
  entertainment: ['entertainment', 'movie', 'movies', 'film', 'films', 'music', 'musician', 'band', 'television', 'tv show', 'cinema', 'streaming', 'show', 'pelicula', 'musica', 'cine', 'espectaculo', 'festival'],
  fashion: ['fashion', 'clothing', 'apparel', 'streetwear', 'moda', 'ropa', 'vestimenta', 'sneaker', 'sneakers', 'shoe', 'shoes', 'denim', 'couture', 'wardrobe'],
  fintech: ['fintech', 'finance', 'financial', 'banking', 'bank', 'insurance', 'payments', 'payment', 'investing', 'investment', 'investments', 'trading', 'stock', 'stocks', 'wealth', 'loan', 'loans', 'credit', 'mortgage', 'accounting', 'invoice', 'billing', 'payroll', 'finanzas', 'banco', 'bancario', 'seguros', 'pagos', 'inversion', 'credito', 'prestamo', 'bolsa', 'nomina', 'facturacion', 'contabilidad'],
  fitness: ['fitness', 'gym', 'gyms', 'workout', 'yoga', 'pilates', 'crossfit', 'running', 'training plan', 'gimnasio', 'entrenamiento', 'ejercicio', 'bienestar fisico'],
  food: ['food', 'drink', 'drinks', 'restaurant', 'restaurants', 'cafe', 'coffee', 'bakery', 'cooking', 'recipe', 'recipes', 'catering', 'wine', 'winery', 'vineyard', 'beer', 'gastronomy', 'cocina', 'gastronomia', 'comida', 'bebida', 'restaurante', 'barra', 'panaderia', 'receta', 'vinedo', 'cafe'],
  gaming: ['gaming', 'game', 'games', 'videogame', 'video game', 'esports', 'gamer', 'jugador', 'juegos', 'videojuego', 'videojuegos', 'game studio'],
  health: ['health', 'healthy', 'wellness', 'wellbeing', 'healthcare', 'medical', 'medicine', 'clinic', 'clinics', 'pharma', 'pharmaceutical', 'dental', 'dentist', 'therapy', 'mental health', 'hospital', 'doctor', 'salud', 'saludable', 'bienestar', 'medico', 'medica', 'clinica', 'farmacia', 'terapia', 'dental', 'hospital'],
  hospitality: ['hospitality', 'hotel', 'hotels', 'resort', 'hostel', 'bed and breakfast', 'hosteleria', 'hospedaje', 'concierge', 'banquet'],
  legal: ['legal', 'law', 'lawyer', 'lawyers', 'attorney', 'attorneys', 'law firm', 'juridico', 'abogado', 'abogada', 'abogados', 'leyes', 'notario', 'litigation', 'compliance legal'],
  logistics: ['logistics', 'shipping', 'freight', 'delivery', 'courier', 'warehouse', 'supply chain', 'transport', 'transporte', 'envios', 'logistica', 'carga', 'distribucion', 'last mile', 'fleet'],
  manufacturing: ['manufacturing', 'manufacturer', 'factory', 'factories', 'industrial', 'machinery', 'industria', 'manufactura', 'fabricacion', 'planta industrial', 'production line'],
  media: ['media', 'news', 'journalism', 'journalist', 'publisher', 'publishing', 'magazine', 'newspaper', 'podcast', 'podcasts', 'radio', 'documentary', 'noticias', 'periodismo', 'revista', 'documental'],
  nonprofit: ['nonprofit', 'non profit', 'charity', 'ngo', 'foundation', 'donation', 'donations', 'volunteer', 'fundraising', 'third sector', 'sin fines de lucro', 'ong', 'donacion', 'fundacion', 'voluntariado', 'solidaridad'],
  productivity: ['productivity', 'task management', 'tasks', 'workflow', 'workflows', 'note taking', 'notes app', 'calendar', 'scheduling', 'planner', 'collaboration', 'workspace', 'team management', 'productividad', 'tareas', 'agenda', 'calendario', 'flujos de trabajo'],
  realestate: ['realestate', 'real estate', 'property', 'properties', 'apartments', 'housing', 'realtor', 'brokerage', 'inmobiliaria', 'inmobiliario', 'vivienda', 'alquiler', 'propiedades', 'real estate agency'],
  retail: ['retail', 'supermarket', 'grocery', 'boutique', 'concept store', 'chain store', 'minorista', 'supermercado', 'tienda minorista', 'retail store'],
  saas: ['saas', 'software', 'app', 'apps', 'web app', 'subscription', 'dashboard', 'b2b', 'enterprise software', 'startups', 'startup', 'platform for teams', 'software platform'],
  sports: ['sports', 'sport', 'football', 'soccer', 'basketball', 'tennis', 'golf', 'rugby', 'hockey', 'baseball', 'cycling', 'bicycle', 'bike racing', 'deportes', 'futbol', 'baloncesto', 'tenis', 'ciclismo', 'atletismo'],
  technology: ['technology', 'tech', 'digital', 'innovation', 'cloud', 'data', 'analytics', 'big data', 'iot', 'consulting tech', 'tecnologia', 'digital', 'innovacion', 'datos', 'software company', 'tech company'],
  travel: ['travel', 'traveling', 'travelling', 'tourism', 'tour', 'tours', 'trip', 'trips', 'airline', 'flight', 'flights', 'viaje', 'viajes', 'turismo', 'vuelo', 'vuelos', 'destino', 'excursion', 'travel agency'],
};

/** style token -> keyword synonyms (en + es). */
export const STYLE_SYNONYMS = {
  'minimal-swiss': ['minimal', 'minimalist', 'minimalism', 'minimalisimo', 'simple', 'clean', 'swiss', 'whitespace', 'less is more', 'plain', 'limpio', 'sencillo', 'minimalismo'],
  'editorial': ['editorial', 'magazine style', 'longform', 'article driven', 'revista', 'editorial design'],
  'dark-cinematic': ['dark', 'cinematic', 'moody', 'noir', 'night mode', 'dark mode', 'oscuro', 'nocturno'],
  'gradient-mesh': ['gradient', 'gradients', 'mesh', 'aurora', 'holographic', 'degradado'],
  'glassmorphism': ['glass', 'glassmorphism', 'frosted', 'translucent', 'vidrio', 'translucido'],
  'brutalist': ['brutalist', 'brutalism', 'raw design', 'antidesign', 'brutalismo'],
  'neubrutalism': ['neubrutalism', 'neo brutalism', 'neo brutalismo', 'soft brutalism'],
  'retro-vintage': ['retro', 'vintage', 'nostalgia', 'nostalgic', '70s', '80s', '90s', 'old school', 'retro vintage', 'vintage style'],
  'playful-colorful': ['playful', 'colorful', 'colourful', 'fun', 'vibrant', 'cheerful', 'bright', 'bold colors', 'colorido', 'divertido', 'alegre'],
  'luxury-premium': ['luxury', 'premium', 'elegant', 'exclusive', 'high end', 'luxuoso', 'elegante', 'exclusivo', 'deluxe'],
  'technical-terminal': ['terminal', 'monospace', 'technical', 'blueprint', 'hacker', 'command line', 'console style', 'schematic', 'engineering drawing'],
  'organic-soft': ['organic', 'soft', 'rounded', 'natural', 'fluid', 'curved', 'earthy', 'curvy', 'organico', 'suave', 'redondeado'],
  'typographic': ['typography', 'typographic', 'big type', 'typeface', 'type driven', 'lettering', 'font driven', 'tipografia', 'tipografico'],
  'monochrome': ['monochrome', 'black and white', 'grayscale', 'greyscale', 'monotone', 'monocromo', 'blanco y negro'],
  '3d-immersive': ['3d', 'three dimensional', 'three-dimensional', 'webgl', 'three js', 'immersive', 'spatial', 'xr'],
  'motion-heavy': ['motion', 'animation', 'animations', 'animated', 'parallax', 'scroll animation', 'movimiento', 'animacion', 'animado'],
  'illustration-led': ['illustration', 'illustrations', 'illustrative', 'illustrated', 'illustrator', 'drawing', 'cartoon', 'ilustracion', 'ilustrativo', 'dibujo'],
  'photo-led': ['photo', 'photos', 'photography', 'photographic', 'imagery', 'foto', 'fotos', 'fotografia'],
  'collage': ['collage', 'mixed media', 'scrapbook', 'collages'],
  'bento-grid': ['bento', 'bento grid', 'card grid', 'grid layout', 'modular grid', 'rejilla'],
  'y2k': ['y2k', '2000s', 'frutiger', 'chrome aesthetic'],
  'art-deco': ['art deco', 'deco', 'gatsby', 'ornamental'],
};

/** Theme detection words. */
export const THEME_WORDS = {
  dark: ['dark', 'black', 'night', 'cinematic', 'noir', 'oscuro', 'negro'],
  light: ['light', 'white', 'minimal', 'clean', 'blanco', 'claro'],
};

/**
 * Exact source-label -> canonical industry. Keys are matched after
 * normalizeText(), so "Cosmetics & Skincare" and "cosmetics skincare" hit.
 * Covers siteinspire subjects/types, lapa genres, WP terms and common labels.
 */
export const LABEL_TO_INDUSTRY = {
  // siteinspire subjects
  'architecture': 'architecture',
  'architectural building products': 'architecture',
  'automotive': 'automotive',
  'business finance': 'fintech',
  'consumer': 'retail',
  'cosmetics skincare': 'beauty',
  'crypto web3': 'crypto',
  'design art direction': 'design',
  'education': 'education',
  'entertainment': 'entertainment',
  'environment sustainability': 'energy',
  'farming agriculture': 'food',
  'fashion': 'fashion',
  'food drink': 'food',
  'furniture': 'retail',
  'games gaming': 'gaming',
  'health fitness': 'fitness',
  'home garden': 'retail',
  'industry energy': 'energy',
  'interior design': 'architecture',
  'landscape design': 'architecture',
  'legal': 'legal',
  'property real estate': 'realestate',
  'science': 'education',
  'sports': 'sports',
  'technology': 'technology',
  'transport shipping': 'logistics',
  'travel': 'travel',
  'typography': 'design',
  'web app development': 'devtools',
  'web interactive design': 'design',
  'advertising': 'agency',
  'marketing branding': 'agency',
  'pr': 'agency',
  'copywriting': 'agency',
  'photography': 'media',
  'journalism': 'media',
  'news current affairs': 'media',
  'writing': 'media',
  'publishing': 'media',
  'movies': 'entertainment',
  'music': 'entertainment',
  'television': 'entertainment',
  'art': 'media',
  'animation moving image': 'media',
  'illustration': 'design',
  'product design': 'design',
  'co working': 'realestate',
  'children': 'education',
  // siteinspire types (weaker industry signals, still explicit)
  'ecommerce': 'ecommerce',
  'e commerce': 'ecommerce',
  'tech start ups': 'technology',
  'non profit charity': 'nonprofit',
  'travel agencies': 'travel',
  'cafes bars restaurants': 'food',
  'hotels venues': 'hospitality',
  'medicine pharmaceutical': 'health',
  'schools colleges universities': 'education',
  'mobile web applications': 'technology',
  'agencies consultancies': 'agency',
  'portfolio': 'design',
  'winery vineyard': 'food',
  'florists': 'retail',
  'property': 'realestate',
  // lapa genres / wp terms observed
  'artificial intelligence': 'ai',
  'software': 'technology',
  'development tools': 'devtools',
  'saas': 'saas',
  'cryptocurrency web3': 'crypto',
  'health wellness': 'health',
  'finance': 'fintech',
  'fintech': 'fintech',
  'crypto': 'crypto',
  'fitness super app': 'fitness',
  'travel': 'travel',
  'food beverage': 'food',
  'music streaming': 'entertainment',
  'games': 'gaming',
  'government': 'other',
  'politics government': 'other',
  'non profit': 'nonprofit',
  'education learning': 'education',
  'productivity': 'productivity',
  'personal': 'design',
  'beauty fashion': 'beauty',
  'real estate': 'realestate',
  'inmobiliaria': 'realestate',
};

/** Exact source-label -> canonical style (siteinspire style categories etc). */
export const LABEL_TO_STYLE = {
  'big type': 'typographic',
  'black white': 'monochrome',
  'black and white': 'monochrome',
  'colourful': 'playful-colorful',
  'colorful': 'playful-colorful',
  'editorial': 'editorial',
  'greyscale': 'monochrome',
  'grayscale': 'monochrome',
  'grid layout': 'bento-grid',
  'illustrative': 'illustration-led',
  'luxury': 'luxury-premium',
  'minimal': 'minimal-swiss',
  'minimalism': 'minimal-swiss',
  'monochrome': 'monochrome',
  'retro vintage': 'retro-vintage',
  'retro and vintage': 'retro-vintage',
  'typographic': 'typographic',
  'typography': 'typographic',
  'use of animation': 'motion-heavy',
  'animation': 'motion-heavy',
  '3d': '3d-immersive',
  'dark': 'dark-cinematic',
  'brutalist': 'brutalist',
  'glassmorphism': 'glassmorphism',
  'gradient': 'gradient-mesh',
};

/**
 * Broad default industry per source, used only when nothing else matched.
 * Design galleries default to "design"; vertical galleries to their niche.
 */
export const SOURCE_DEFAULT_INDUSTRY = {
  siteinspire: 'design',
  landbook: 'design',
  lapa: 'design',
  httpster: 'design',
  minimalgallery: 'design',
  saaslandingpage: 'saas',
  'ecomm-design': 'ecommerce',
};

/**
 * Vertical galleries: the business model is a property of the source, not of
 * the individual site, so it is always added to business_type even when the
 * keyword classifier finds a more specific industry (fintech, fashion...).
 */
export const SOURCE_BUSINESS_TYPE = {
  saaslandingpage: 'saas',
  'ecomm-design': 'ecommerce',
};

/** Domains of the galleries themselves — never used as dedupe keys. */
export const GALLERY_DOMAINS = new Set([
  'land-book.com', 'lapa.ninja', 'siteinspire.com', 'httpster.net',
  'minimal.gallery', 'saaslandingpage.com', 'design.fish', 'designmd.app',
  'shadcn.io', 'webdesignhot.com', 'getmd.design', 'github.com',
  'styles.refero.design', 'ecomm.design',
]);

/** Build LABEL maps with normalized keys once (called by classify.mjs). */
export function normalizedLabelMap(table) {
  const out = new Map();
  for (const [label, token] of Object.entries(table)) {
    const key = normalizeText(label);
    if (key) out.set(key, token);
  }
  return out;
}
