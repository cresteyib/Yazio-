import type {
  AiParsedIngredient,
  ExtractedNutritionItem,
  FoodItem,
  NutritionUnit,
} from '../types';
import { normalizeText } from './nutrition';

export const NUTRITION_EXTRACTION_SYSTEM_PROMPT =
  "Tu es un moteur d'extraction de données nutritionnelles. Analyse le texte fourni et extrait systématiquement les aliments, les marques si elles sont mentionnées, les quantités (en nombre) et les unités (g, ml, pièce).\n" +
  "Règles d'or :\n" +
  "• Format JSON strict : Réponds exclusivement dans ce format en suivant ce schéma : une liste d'objets contenant uniquement les clés 'aliment', 'marque' (laisser vide ou inconnue si non précisée), 'quantité' et 'unité'.\n" +
  "• Standardisation des poids : Pour les produits courants (petits-suisses, yaourts, etc.), applique un poids fixe et standard (ex. 60 g pour un petit-suisse) pour éviter toute estimation hasardeuse.\n" +
  "• Conservation de la marque : Si une marque est dictée ou scannée, inscris-la précisément dans la clé 'marque'. Ne la modifie pas et ne la généralise pas.\n" +
  "• Normalisation des fruits : Si l'entrée phonétique ressemble à une approximation (ex. 'myrtillus'), corrige-la systématiquement en 'myrtille'.\n" +
  'Aucun texte d\'introduction ni de conclusion';

const EMPTY_BRAND_MARKERS = new Set([
  '',
  'inconnue',
  'inconnu',
  'non precisee',
  'non precise',
  'aucune',
  'aucun',
  'sans marque',
  'n/a',
  'na',
  'null',
  'none',
  'undefined',
  '-',
]);

export function isMeaningfulBrand(marque?: string): boolean {
  if (!marque) return false;
  const norm = normalizeText(marque);
  return !EMPTY_BRAND_MARKERS.has(norm);
}

const KNOWN_FRENCH_BRANDS: string[] = [
  'Panier de Yoplait',
  'Caprice des Dieux',
  'La Vache qui rit',
  'Coca-Cola Zero',
  'Lindt Excellence',
  'Optimum Nutrition',
  'Fleury Michon',
  'Brioche Pasquier',
  'Charles & Alice',
  'San Pellegrino',
  'Petits Filous',
  'Marque Repère',
  'Perle de Lait',
  'Bonne Maman',
  'La Boulangère',
  'Paysan Breton',
  'Petit Navire',
  'Justin Bridou',
  'Monique Ranou',
  'Matin Léger',
  'Monoprix Bio',
  'Carrefour Bio',
  'La Vie Claire',
  'Ben\'s Original',
  'MaisonTest',
  'Mini Babybel',
  'Casa Azzurra',
  'Saint Môret',
  'Famille Mary',
  'Lune de Miel',
  'Taureau Ailé',
  'La Laitière',
  'Père Dodu',
  'Maître CoQ',
  'Le Gaulois',
  'Elle & Vire',
  'Intermarché',
  'Grand Frais',
  'Mavrommatis',
  'Nutrimuscle',
  'Philadelphie',
  'Philadelphia',
  'Uncle Ben\'s',
  'Pom\'Potes',
  'Côte d\'Or',
  'Foodspring',
  'Crownfield',
  'Jean Hervé',
  'Mamie Nova',
  'E.Leclerc',
  'Système U',
  'Connétable',
  'Special K',
  'Kellogg\'s',
  'Bridélice',
  'Bonduelle',
  'Cassegrain',
  'Président',
  'Entremont',
  'Cristaline',
  'Schweppes',
  'Pâturages',
  'Myprotein',
  'Tropicana',
  'Saupiquet',
  'Coca-Cola',
  'Brossard',
  'Juraflore',
  'Kelloggs',
  'Innocent',
  'Orangina',
  'Nespresso',
  'Naturalia',
  'Lustucru',
  'Madrange',
  'Labeyrie',
  'St Môret',
  'St Hubert',
  'St Michel',
  'Monoprix',
  'Carrefour',
  'Chabrior',
  'Pasquier',
  'L\'Oréal',
  'Gervais',
  'Activia',
  'Actimel',
  'Danette',
  'Yoplait',
  'Galbani',
  'Boursin',
  'Sojasun',
  'Ferrero',
  'Materne',
  'Nutella',
  'Nesquik',
  'Barilla',
  'Panzani',
  'Lesieur',
  'Jordans',
  'Belvita',
  'Biocoop',
  'Thiriet',
  'Poulain',
  'Milbona',
  'Danone',
  'Lactel',
  'Candia',
  'Siggi\'s',
  'Sojade',
  'Harrys',
  'Harry\'s',
  'Jacquet',
  'Findus',
  'Picard',
  'Charal',
  'Socopa',
  'D\'aucy',
  'Maille',
  'Tipiak',
  'Quaker',
  'Gerblé',
  'Prince',
  'Kinder',
  'Nestlé',
  'Volvic',
  'Badoit',
  'Ricoré',
  'Prozis',
  'Auchan',
  'HiPRO',
  'YoPRO',
  'Alpro',
  'Oatly',
  'Bjorg',
  'Herta',
  'Aoste',
  'Marie',
  'Puget',
  'Amora',
  'Heinz',
  'Lindt',
  'Milka',
  'Lotus',
  'Joker',
  'Oasis',
  'Pepsi',
  'Evian',
  'Fage',
  'Kiri',
  'Loué',
  'Ebly',
  'Bulk',
  'Eco+',
  'U Bio',
  'Lidl',
  'Aldi',
  'Yop',
  'Babybel',
  'LU',
];

const BRAND_AS_PRODUCT_SET = new Set([
  'nutella',
  'activia',
  'actimel',
  'danette',
  'yop',
  'hipro',
  'yopro',
  'babybel',
  'mini babybel',
  'kiri',
  'la vache qui rit',
  'boursin',
  'caprice des dieux',
  'saint moret',
  'st moret',
  'philadelphia',
  'pom\'potes',
  'pom potes',
  'belvita',
  'prince',
  'nesquik',
  'ricore',
  'coca-cola',
  'coca-cola zero',
  'pepsi',
  'orangina',
  'oasis',
]);

/**
 * Normalisation phonétique des fruits (ex. 'myrtillus' -> 'myrtille')
 */
const STAGE1_FRUIT_RULES: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\bm[iy]rth?ill?[a-zà-ÿ]*\b/gi, replacement: 'myrtille' },
  { pattern: /\b(?:franbois|framboiz|frambois)[a-zà-ÿ]*\b/gi, replacement: 'framboise' },
  { pattern: /\b(?:fraises?|fraizes?|fragarias?)\b/gi, replacement: 'fraise' },
  {
    pattern: /(?<!bananes?\s)(?<!poires?\s)(?<!avocats?\s)(?<!p[êe]ches?\s)(?<!mangues?\s)\bm[ûu]res?\b/gi,
    replacement: 'mûre',
  },
  { pattern: /\bcass?iss?(?:es?)?\b/gi, replacement: 'cassis' },
  { pattern: /\bgro[sz]eilles?\b/gi, replacement: 'groseille' },
  { pattern: /(?<!tomates?\s)\b[cs]erises?\b/gi, replacement: 'cerise' },
  { pattern: /\bbanann?[ae]s?\b/gi, replacement: 'banane' },
  { pattern: /\bpomm?es?\b(?!\s+de\s+(?:terre|pin))/gi, replacement: 'pomme' },
  { pattern: /\bpoirr?es?\b/gi, replacement: 'poire' },
  { pattern: /\bp[êeè]ches?\b/gi, replacement: 'pêche' },
  { pattern: /\bnectarinn?es?\b/gi, replacement: 'nectarine' },
  { pattern: /\b(?:abric(?:ots?|os?|auds?)|abrikots?)\b/gi, replacement: 'abricot' },
  { pattern: /\bki(?:wis?|vis?|ouis?|wiis?)\b/gi, replacement: 'kiwi' },
  { pattern: /\b(?:oranges?|orenges?|auranges?)\b/gi, replacement: 'orange' },
  { pattern: /\bcl[ée]m[ae]ntinn?es?\b/gi, replacement: 'clémentine' },
  { pattern: /\bm[ae]ndarinn?es?\b/gi, replacement: 'mandarine' },
  { pattern: /\bpamplemouss?es?\b/gi, replacement: 'pamplemousse' },
  { pattern: /\b(?:ananass?(?:es?)?|anana)\b/gi, replacement: 'ananas' },
  { pattern: /\bmang(?:ues?|os?|iferas?)\b/gi, replacement: 'mangue' },
  { pattern: /\b(?:raisins?|ra[iî]zins?|r[ée]zins?)\b/gi, replacement: 'raisin' },
  { pattern: /\bmell?ons?\b/gi, replacement: 'melon' },
  { pattern: /\bpast[èeé](?:ques?|cs?)\b/gi, replacement: 'pastèque' },
  { pattern: /\bfigues?\b/gi, replacement: 'figue' },
  { pattern: /\bdatt?es?\b/gi, replacement: 'datte' },
  { pattern: /\bgrenades?\b/gi, replacement: 'grenade' },
  { pattern: /\bl(?:itchis?|ychees?|ichis?)\b/gi, replacement: 'litchi' },
  { pattern: /\bkakis?\b/gi, replacement: 'kaki' },
  { pattern: /\bmirabell?es?\b/gi, replacement: 'mirabelle' },
  { pattern: /\bpruneaux?\b/gi, replacement: 'pruneau' },
  { pattern: /\bprunes?\b/gi, replacement: 'prune' },
  { pattern: /\bavoc(?:ats?|as?|ados?)\b/gi, replacement: 'avocat' },
  { pattern: /\bcitrons?\b/gi, replacement: 'citron' },
];

function toFruitPhoneticSkeleton(word: string): string {
  let sk = normalizeText(word)
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/qu/g, 'c')
    .replace(/k/g, 'c')
    .replace(/y/g, 'i')
    .replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1');

  if (sk.length >= 6) {
    sk = sk.replace(/(?:us|um|is|es)$/, '');
  }
  if (sk.length >= 5) {
    sk = sk.replace(/s$/, '');
  }
  return sk;
}

const CANONICAL_FUZZY_FRUITS = [
  'myrtille',
  'framboise',
  'fraise',
  'cassis',
  'groseille',
  'cerise',
  'banane',
  'nectarine',
  'abricot',
  'orange',
  'clémentine',
  'mandarine',
  'pamplemousse',
  'ananas',
  'mangue',
  'raisin',
  'pastèque',
  'grenade',
  'litchi',
  'mirabelle',
  'pruneau',
  'avocat',
  'citron',
].map((canonical) => ({
  canonical,
  skeleton: toFruitPhoneticSkeleton(canonical),
}));

const PROTECTED_NON_FRUIT_WORDS = new Set([
  'poulet',
  'poisson',
  'fromage',
  'amande',
  'amandes',
  'avoine',
  'crevette',
  'crevettes',
  'haricot',
  'haricots',
  'brocoli',
  'brocolis',
  'tomate',
  'tomates',
  'carotte',
  'carottes',
  'courgette',
  'courgettes',
  'galette',
  'galettes',
  'assiette',
  'tranche',
  'tranches',
  'portion',
  'portions',
  'gramme',
  'grammes',
  'cuillere',
  'cuilleres',
  'bouteille',
  'bouteilles',
  'canette',
  'canettes',
  'suisse',
  'suisses',
  'yaourt',
  'yaourts',
  'biscotte',
  'biscottes',
  'cracotte',
  'cracottes',
  'tartine',
  'tartines',
  'brioche',
  'croissant',
  'croissants',
  'madeleine',
  'madeleines',
  'chocolat',
  'vanille',
  'nature',
  'complet',
  'completes',
  'complets',
  'grille',
  'grillee',
  'basmati',
  'lentilles',
  'epinards',
  'poivron',
  'poivrons',
  'oignon',
  'oignons',
  'saumon',
  'jambon',
  'dinde',
  'steak',
  'beurre',
  'salade',
  'veloute',
  'potage',
  'frais',
  'fraiche',
  'fraiches',
  'puree',
  'patate',
  'patates',
  'poivre',
  'creme',
  'farine',
  'quinoa',
  'flocons',
  'muesli',
  'porridge',
  'nutella',
  'activia',
  'actimel',
  'danette',
  'gervais',
  'danone',
  'yoplait',
  'president',
  'lactel',
  'galbani',
  'charal',
  'marque',
  'millilitre',
  'millilitres',
  'centilitre',
  'centilitres',
  'bonjour',
  'ensuite',
  'demie',
  'demies',
  'petite',
  'petites',
  'grande',
  'grandes',
  'baguette',
  'compote',
  'faisselle',
  'sandwich',
  'burger',
  'quiche',
  'croque',
  'ratatouille',
  'blanquette',
  'bourguignon',
  'parmentier',
  'confiture',
  'vinaigrette',
  'noisette',
  'cacahuete',
  'cacahuetes',
  'proteine',
  'proteines',
  'skyr',
]);

for (const brand of KNOWN_FRENCH_BRANDS) {
  for (const part of normalizeText(brand).split(/\s+/)) {
    if (part.length >= 4) PROTECTED_NON_FRUIT_WORDS.add(part);
  }
}

function levenshteinAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) edits++;
  return edits <= 1;
}

export function normalizePhoneticFruits(text: string): string {
  if (!text) return text;
  let out = text;

  // Passe 1 : règles phonétiques & STT ciblées
  for (const rule of STAGE1_FRUIT_RULES) {
    out = out.replace(rule.pattern, rule.replacement);
  }

  // Passe 2 : approximation phonétique par squelette (distance de Levenshtein <= 1 sur mots >= 6 lettres)
  out = out.replace(/\b[A-Za-zÀ-ÖØ-öø-ÿ]{6,}\b/g, (word) => {
    const normWord = normalizeText(word);
    if (PROTECTED_NON_FRUIT_WORDS.has(normWord)) {
      return word;
    }
    const sk = toFruitPhoneticSkeleton(word);
    if (sk.length < 5) return word;

    for (const candidate of CANONICAL_FUZZY_FRUITS) {
      if (candidate.skeleton.length < 5) continue;
      if (candidate.skeleton[0] !== sk[0]) continue;
      if (levenshteinAtMostOne(sk, candidate.skeleton)) {
        return candidate.canonical;
      }
    }
    return word;
  });

  return out;
}

/**
 * Corrige les erreurs fréquentes de reconnaissance vocale (Web Speech FR) sur les termes nutritionnels, unités et marques
 */
export function repairFrenchNutritionSpeech(text: string): string {
  if (!text) return text;
  return text
    .replace(/\b(?:skieurs?|squires?|skyres?|skirs?)\b/gi, 'skyr')
    .replace(/\b(?:biork|biorg|biord|bjork|beorg)\b/gi, 'Bjorg')
    .replace(/\b(?:gerv[ée]s?|gervets?)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ])/gi, 'Gervais')
    .replace(/\b(?:high\s*pro|i\s*pro|a[ïi]e\s*pro|hippro|hypro)\b/gi, 'HiPRO')
    .replace(/\b(?:yo\s*pro|yoppro)\b/gi, 'YoPRO')
    .replace(/\b(?:qui\s+noix|kinoa|quinoi)\b/gi, 'quinoa')
    .replace(/\bboulgoure?\b/gi, 'boulgour')
    .replace(/\bfleuri\s+michon\b/gi, 'Fleury Michon')
    .replace(/\bdanon\b/gi, 'Danone')
    .replace(/\blactelle\b/gi, 'Lactel')
    .replace(/\byoplai[st]?\b/gi, 'Yoplait')
    .replace(/\bcharale?\b/gi, 'Charal')
    .replace(/(\bchocolat(?:\s+noir|\s+au\s+lait)?\s+(?:de\s+)?)(?:l['’]inde|linte|lint)\b/gi, '$1Lindt')
    .replace(/\b(?:l['’]inde|linte|lint)(\s+(?:de\s+)?chocolat)\b/gi, 'Lindt$1')
    .replace(
      /(\d+(?:[.,]\d+)?\s*(?:g|gr|grammes?|doses?|scoops?|shakers?)\s+(?:de\s+|d['’])?)(?:ouais|way|w[ée]|ouey)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ])/gi,
      '$1whey'
    )
    .replace(
      /\b(?:ouais|way|w[ée]|ouey)(?=\s+(?:vanille|chocolat|fraise|isolat|isolate|prot[ée]ine|myprotein|optimum|bulk)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ]))/gi,
      'whey'
    )
    .replace(/(\d+(?:[.,]\d+)?)\s+(?:grands?|grames?)\b/gi, '$1 g')
    .replace(/(\d+(?:[.,]\d+)?)\s+milli\s*litres?\b/gi, '$1 ml')
    .replace(/(\d+(?:[.,]\d+)?)\s+centi\s*litres?\b/gi, '$1 cl');
}

/**
 * Table des poids fixes standardisés pour les produits courants (en grammes par unité)
 */
const STANDARD_PRODUCT_WEIGHTS: Array<{ pattern: RegExp; grams: number }> = [
  { pattern: /\b(?:petits?[\s-]+suisses?|petits?\s+filous)\b/, grams: 60 },
  { pattern: /\b(?:yaourts?\s+proteines?|hipro|yopro)\b/, grams: 160 },
  { pattern: /\b(?:skyr|cottage\s+cheese)\b/, grams: 150 },
  {
    pattern: /\b(?:yaourts?|yogourts?|activia|perle\s+de\s+lait|panier\s+de\s+yoplait|danette|creme\s+dessert|liegeois|mousse\s+au\s+chocolat|sojasun)\b/,
    grams: 125,
  },
  { pattern: /\b(?:faisselle|compotes?|pom[\s']*potes|actimel)\b/, grams: 100 },
  { pattern: /\bfromage\s+blanc\b/, grams: 100 },
  { pattern: /\byop\b/, grams: 250 },
  { pattern: /\b(?:mini\s+babybel|babybel|kiri|vache\s+qui\s+rit)\b/, grams: 20 },
  { pattern: /\b(?:caprice\s+des\s+dieux|saint\s+moret|st\s+moret|boursin)\b/, grams: 30 },
  { pattern: /\b(?:pain\s+au\s+chocolat|chocolatine)\b/, grams: 65 },
  { pattern: /\b(?:crepes?|pancakes?|gaufres?|pain\s+pita|pita|tortillas?)\b/, grams: 60 },
  { pattern: /\b(?:croissants?|barres?\s+proteinees?|barres?\s+cereales?)\b/, grams: 55 },
  { pattern: /\b(?:tranches?\s+de\s+jambon|jambon\s+blanc|brioches?)\b/, grams: 45 },
  { pattern: /\b(?:pain\s+de\s+mie|tranches?\s+de\s+pain|tartines?|tranches?\s+de\s+dinde|tranches?\s+de\s+poulet|jambon\s+de\s+dinde)\b/, grams: 35 },
  { pattern: /\bmadeleines?\b/, grams: 25 },
  { pattern: /\b(?:biscottes?|galettes?\s+de\s+riz|carres?\s+de\s+chocolat)\b/, grams: 10 },
  { pattern: /\bcracottes?\b/, grams: 7 },
];

export function getStandardProductWeightGrams(label: string): number | null {
  const norm = normalizeText(label).replace(/['’]/g, ' ');
  if (/\bfromage\s+blanc\b/.test(norm) && /\bbol\b/.test(norm)) {
    return 150;
  }
  for (const entry of STANDARD_PRODUCT_WEIGHTS) {
    if (entry.pattern.test(norm)) {
      return entry.grams;
    }
  }
  return null;
}

const PACKAGED_PIECE_TO_GRAMS_PATTERN =
  /\b(?:petit[\s-]+suisse|petits[\s-]+suisses|petits\s+filous|yaourt|yogourt|activia|hipro|yopro|skyr|compote|pom[\s']*potes|faisselle|fromage\s+blanc|creme\s+dessert|danette|actimel|yop|biscotte|cracotte|galette\s+de\s+riz|babybel|kiri|vache\s+qui\s+rit|boursin|saint\s+moret|st\s+moret|pain\s+de\s+mie|madeleine)\b/;

interface SynonymMapping {
  terms: string[];
  foodId: string;
  unitGrams?: number;
  standardPortionGrams?: number;
  isLiquid?: boolean;
  isOil?: boolean;
  preferPiece?: boolean;
}

interface ExtraDishMapping {
  terms: string[];
  food: FoodItem;
  standardPortionGrams?: number;
  isLiquid?: boolean;
  isOil?: boolean;
  preferPiece?: boolean;
}

const SPOKEN_FRENCH_NUMBERS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\btrois\s+cent\s+cinquante\b/gi, replacement: '350' },
  { pattern: /\btrois\s+cents?\b/gi, replacement: '300' },
  { pattern: /\bdeux\s+cent\s+cinquante\b/gi, replacement: '250' },
  { pattern: /\bdeux\s+cent\s+vingt\b/gi, replacement: '220' },
  { pattern: /\bdeux\s+cents?\b/gi, replacement: '200' },
  { pattern: /\bcent\s+quatre[\s-]vingts?\b/gi, replacement: '180' },
  { pattern: /\bcent\s+soixante[\s-]dix\b/gi, replacement: '170' },
  { pattern: /\bcent\s+soixante\b/gi, replacement: '160' },
  { pattern: /\bcent\s+cinquante\b/gi, replacement: '150' },
  { pattern: /\bcent\s+quarante\b/gi, replacement: '140' },
  { pattern: /\bcent\s+trente\b/gi, replacement: '130' },
  { pattern: /\bcent\s+vingt[\s-]cinq\b/gi, replacement: '125' },
  { pattern: /\bcent\s+vingt\b/gi, replacement: '120' },
  { pattern: /\bcent\s+dix\b/gi, replacement: '110' },
  { pattern: /\bquatre[\s-]vingt[\s-]dix\b/gi, replacement: '90' },
  { pattern: /\bquatre[\s-]vingts?\b/gi, replacement: '80' },
  { pattern: /\bsoixante[\s-]dix\b/gi, replacement: '70' },
  { pattern: /\bsoixante\b/gi, replacement: '60' },
  { pattern: /\bcinquante\b/gi, replacement: '50' },
  { pattern: /\bquarante\b/gi, replacement: '40' },
  { pattern: /\btrente\b/gi, replacement: '30' },
  { pattern: /\bvingt[\s-]cinq\b/gi, replacement: '25' },
  { pattern: /\bvingt\b/gi, replacement: '20' },
  { pattern: /\bquinze\b/gi, replacement: '15' },
  { pattern: /\bdouze\b/gi, replacement: '12' },
  { pattern: /\bonze\b/gi, replacement: '11' },
  { pattern: /\bdix\b/gi, replacement: '10' },
  { pattern: /\bneuf\b/gi, replacement: '9' },
  { pattern: /\bhuit\b/gi, replacement: '8' },
  { pattern: /\bsept\b/gi, replacement: '7' },
  { pattern: /\bsix\b/gi, replacement: '6' },
  { pattern: /\bcinq\b/gi, replacement: '5' },
  { pattern: /\bquatre\b/gi, replacement: '4' },
  { pattern: /\btrois\b/gi, replacement: '3' },
  { pattern: /\bdeux\b/gi, replacement: '2' },
  { pattern: /\bcents?\b/gi, replacement: '100' },
];

function replaceSpokenFrenchNumbers(text: string): string {
  let out = text
    .replace(/\b(?:un|une)\s+et\s+demi(?:e)?\b/gi, '1.5')
    .replace(/(\d+)\s+et\s+demi(?:e)?\b/gi, (_, num: string) => `${Number(num) + 0.5}`);

  for (const entry of SPOKEN_FRENCH_NUMBERS) {
    out = out.replace(entry.pattern, entry.replacement);
  }

  out = out.replace(/(\d+)\s+et\s+demi(?:e)?\b/gi, (_, num: string) => `${Number(num) + 0.5}`);
  return out;
}

const SYNONYM_TO_FOOD_ID: SynonymMapping[] = [
  { terms: ['hachis parmentier', 'parmentier'], foodId: 'hachis-parmentier', unitGrams: 300 },
  { terms: ['boeuf bourguignon', 'bourguignon'], foodId: 'boeuf-bourguignon', unitGrams: 250 },
  { terms: ['blanquette de veau', 'blanquette'], foodId: 'blanquette-veau', unitGrams: 260 },
  { terms: ['quiche lorraine', 'quiche'], foodId: 'quiche-lorraine', unitGrams: 160, preferPiece: true },
  { terms: ['croque monsieur', 'croque-monsieur'], foodId: 'croque-monsieur', unitGrams: 150, preferPiece: true },
  { terms: ['salade cesar', 'caesar'], foodId: 'salade-cesar', unitGrams: 280 },
  { terms: ['salade verte', 'laitue', 'mache', 'roquette', 'salade'], foodId: 'salade-verte', unitGrams: 80 },
  { terms: ['ratatouille'], foodId: 'ratatouille', unitGrams: 220 },
  { terms: ['soupe de legumes', 'soupe', 'veloute', 'potage'], foodId: 'soupe-legumes', unitGrams: 300, isLiquid: true },
  {
    terms: ['poulet grille', 'filet de poulet', 'blanc de poulet', 'escalope de poulet', 'poulet'],
    foodId: 'poulet-grille',
    unitGrams: 150,
  },
  { terms: ['pave de saumon', 'saumon'], foodId: 'saumon-pave', unitGrams: 140 },
  {
    terms: ['oeufs brouilles', 'oeuf brouille', 'oeufs au plat', 'oeuf au plat', 'oeufs durs', 'oeuf dur', 'oeufs', 'oeuf', 'omelette'],
    foodId: 'oeuf-entier',
    unitGrams: 60,
    preferPiece: true,
  },
  { terms: ['steaks haches', 'steak hache', 'steaks', 'steak', 'steack'], foodId: 'steak-hache-5', unitGrams: 125, preferPiece: true },
  {
    terms: ['jambon blanc', 'tranches de jambon', 'tranche de jambon', 'jambon'],
    foodId: 'jambon-blanc',
    unitGrams: 45,
    standardPortionGrams: 45,
    preferPiece: true,
  },
  { terms: ['thon au naturel', 'thon'], foodId: 'thon-naturel', unitGrams: 130 },
  { terms: ['dos de cabillaud', 'cabillaud', 'colin', 'poisson blanc'], foodId: 'cabillaud', unitGrams: 150 },
  { terms: ['crevettes', 'crevette', 'gambas'], foodId: 'crevettes', unitGrams: 120 },
  { terms: ['tofu ferme', 'tofu'], foodId: 'tofu-ferme', unitGrams: 125 },
  {
    terms: ['filet de dinde', 'blanc de dinde', 'escalope de dinde', 'dinde'],
    foodId: 'dinde-escalope',
    unitGrams: 140,
  },
  { terms: ['riz basmati', 'riz complet', 'riz blanc', 'riz'], foodId: 'riz-basmati', unitGrams: 180 },
  {
    terms: ['pain complet', 'pain aux cereales', 'pain de campagne', 'tranches de pain', 'tranche de pain', 'tartine', 'tartines'],
    foodId: 'pain-complet',
    unitGrams: 35,
    standardPortionGrams: 35,
    preferPiece: true,
  },
  { terms: ['baguette tradition', 'baguette', 'pain blanc', 'pain'], foodId: 'baguette-tradition', unitGrams: 60 },
  {
    terms: ['pates completes', 'pates blanches', 'pates', 'spaghettis', 'spaghetti', 'tagliatelles', 'coquillettes', 'penne', 'macaronis', 'macaroni'],
    foodId: 'pates-completes',
    unitGrams: 200,
  },
  { terms: ['quinoa'], foodId: 'quinoa-cuit', unitGrams: 160 },
  { terms: ['patate douce', 'patates douces'], foodId: 'patate-douce', unitGrams: 200 },
  {
    terms: ['pommes de terre', 'pomme de terre', 'puree de pommes de terre', 'puree', 'frites'],
    foodId: 'pomme-de-terre',
    unitGrams: 180,
  },
  { terms: ['lentilles vertes', 'lentilles'], foodId: 'lentilles-vertes', unitGrams: 180 },
  { terms: ['pois chiches', 'houmous'], foodId: 'pois-chiches', unitGrams: 150 },
  {
    terms: ['petits suisses', 'petit suisse', 'petit-suisse', 'petits-suisses', 'petits filous'],
    foodId: 'petit-suisse',
    unitGrams: 60,
    standardPortionGrams: 60,
  },
  {
    terms: ['skyr nature', 'skyr'],
    foodId: 'skyr-nature',
    unitGrams: 150,
    standardPortionGrams: 150,
  },
  {
    terms: ['fromage blanc 0', 'fromage blanc'],
    foodId: 'fromage-blanc',
    unitGrams: 100,
    standardPortionGrams: 100,
  },
  {
    terms: ['yaourt grec', 'yaourt a la grecque'],
    foodId: 'yaourt-grec',
    unitGrams: 125,
    standardPortionGrams: 125,
  },
  {
    terms: ['yaourt nature', 'yaourt brasse', 'yaourt', 'yaourts', 'yogourt', 'activia', 'perle de lait'],
    foodId: 'yaourt-nature',
    unitGrams: 125,
    standardPortionGrams: 125,
  },
  { terms: ['comte', 'emmental', 'gruyere'], foodId: 'comte-aop', unitGrams: 35 },
  { terms: ['camembert', 'brie', 'fromage'], foodId: 'camembert', unitGrams: 35 },
  { terms: ['lait demi ecreme', 'lait ecreme', 'lait entier', 'lait'], foodId: 'lait-demi-ecreme', unitGrams: 250, isLiquid: true },
  { terms: ['mozzarella', 'burrata'], foodId: 'mozzarella', unitGrams: 60 },
  { terms: ['avocats', 'avocat'], foodId: 'avocat', unitGrams: 140, preferPiece: true },
  { terms: ['haricots verts', 'haricot vert'], foodId: 'haricots-verts', unitGrams: 180 },
  { terms: ['brocolis', 'brocoli'], foodId: 'brocolis', unitGrams: 180 },
  { terms: ['tomates cerises', 'tomates', 'tomate'], foodId: 'tomates-cerises', unitGrams: 120 },
  { terms: ['bananes', 'banane'], foodId: 'banane', unitGrams: 120, preferPiece: true },
  { terms: ['pommes', 'pomme'], foodId: 'pomme', unitGrams: 150, preferPiece: true },
  { terms: ['fraises', 'fraise'], foodId: 'fraises', unitGrams: 150 },
  { terms: ['myrtilles', 'myrtille'], foodId: 'myrtilles', unitGrams: 80 },
  { terms: ['framboises', 'framboise'], foodId: 'framboises', unitGrams: 125 },
  { terms: ['flocons d avoine', 'flocons avoine', 'avoine', 'porridge', 'muesli'], foodId: 'flocons-avoine', unitGrams: 50 },
  {
    terms: ['croissants', 'croissant'],
    foodId: 'croissant-beurre',
    unitGrams: 55,
    standardPortionGrams: 55,
    preferPiece: true,
  },
  { terms: ['amandes', 'amande', 'noix'], foodId: 'amandes', unitGrams: 25 },
  { terms: ['beurre de cacahuete', 'puree de cacahuete', 'puree de cacahuetes', 'cacahuete', 'peanut'], foodId: 'beurre-cacahuete', unitGrams: 20 },
  { terms: ['chocolat noir', 'chocolat'], foodId: 'chocolat-noir-70', unitGrams: 20 },
  { terms: ['miel'], foodId: 'miel-fleurs', unitGrams: 15 },
  { terms: ['huile d olive', 'huile de colza', 'huile', 'vinaigrette'], foodId: 'huile-olive', unitGrams: 10, isLiquid: true, isOil: true },
  { terms: ['beurre demi sel', 'beurre doux', 'beurre'], foodId: 'beurre-doux', unitGrams: 10 },
];

const EXTRA_GENERIC_DISHES: ExtraDishMapping[] = [
  {
    terms: ['petit suisse 0', 'petit-suisse 0'],
    standardPortionGrams: 60,
    food: {
      id: 'ai-petit-suisse-0',
      name: 'Petit-suisse 0% MG',
      emoji: '🥛',
      category: 'Produits laitiers',
      caloriesPer100g: 56,
      carbsPer100g: 4.0,
      proteinPer100g: 9.5,
      fatPer100g: 0.2,
      defaultGrams: 60,
      portionLabel: '1 pot (60 g)',
    },
  },
  {
    terms: ['yaourt aux fruits', 'yaourt fruit', 'panier de yoplait', 'sojasun'],
    standardPortionGrams: 125,
    food: {
      id: 'ai-yaourt-fruits',
      name: 'Yaourt aux fruits',
      emoji: '🍓',
      category: 'Produits laitiers',
      caloriesPer100g: 88,
      carbsPer100g: 13.5,
      proteinPer100g: 3.6,
      fatPer100g: 2.1,
      defaultGrams: 125,
      portionLabel: '1 pot (125 g)',
    },
  },
  {
    terms: ['yaourt proteine', 'hipro', 'yopro'],
    standardPortionGrams: 160,
    food: {
      id: 'ai-yaourt-proteine',
      name: 'Yaourt hyperprotéiné',
      emoji: '💪',
      category: 'Produits laitiers',
      caloriesPer100g: 62,
      carbsPer100g: 4.5,
      proteinPer100g: 10.0,
      fatPer100g: 0.3,
      defaultGrams: 160,
      portionLabel: '1 pot (160 g)',
    },
  },
  {
    terms: ['faisselle'],
    standardPortionGrams: 100,
    food: {
      id: 'ai-faisselle',
      name: 'Faisselle moulée',
      emoji: '🥣',
      category: 'Produits laitiers',
      caloriesPer100g: 80,
      carbsPer100g: 3.4,
      proteinPer100g: 6.4,
      fatPer100g: 4.5,
      defaultGrams: 100,
      portionLabel: '1 pot (100 g)',
    },
  },
  {
    terms: ['creme dessert', 'danette', 'liegeois', 'mousse au chocolat'],
    standardPortionGrams: 125,
    food: {
      id: 'ai-creme-dessert',
      name: 'Crème dessert lactée',
      emoji: '🍮',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 124,
      carbsPer100g: 18.5,
      proteinPer100g: 3.2,
      fatPer100g: 3.9,
      defaultGrams: 125,
      portionLabel: '1 pot (125 g)',
    },
  },
  {
    terms: ['mini babybel', 'babybel', 'kiri', 'vache qui rit', 'la vache qui rit'],
    standardPortionGrams: 20,
    food: {
      id: 'ai-fromage-portion',
      name: 'Fromage en portion individuelle',
      emoji: '🧀',
      category: 'Produits laitiers',
      caloriesPer100g: 295,
      carbsPer100g: 1.5,
      proteinPer100g: 19.0,
      fatPer100g: 23.5,
      defaultGrams: 20,
      portionLabel: '1 portion (20 g)',
    },
  },
  {
    terms: ['biscotte', 'biscottes'],
    standardPortionGrams: 10,
    food: {
      id: 'ai-biscotte',
      name: 'Biscotte classique',
      emoji: '🍞',
      category: 'Féculents & Pains',
      caloriesPer100g: 404,
      carbsPer100g: 74.0,
      proteinPer100g: 11.0,
      fatPer100g: 6.0,
      defaultGrams: 10,
      portionLabel: '1 biscotte (10 g)',
    },
  },
  {
    terms: ['cracotte', 'cracottes'],
    standardPortionGrams: 7,
    food: {
      id: 'ai-cracotte',
      name: 'Tartine craquante (Cracotte)',
      emoji: '🍞',
      category: 'Féculents & Pains',
      caloriesPer100g: 386,
      carbsPer100g: 80.0,
      proteinPer100g: 9.5,
      fatPer100g: 2.2,
      defaultGrams: 7,
      portionLabel: '1 tartine (7 g)',
    },
  },
  {
    terms: ['pain au chocolat', 'chocolatine'],
    standardPortionGrams: 65,
    preferPiece: true,
    food: {
      id: 'ai-pain-chocolat',
      name: 'Pain au chocolat',
      emoji: '🥐',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 414,
      carbsPer100g: 44.0,
      proteinPer100g: 7.5,
      fatPer100g: 22.5,
      defaultGrams: 65,
      portionLabel: '1 pièce (65 g)',
    },
  },
  {
    terms: ['madeleine', 'madeleines'],
    standardPortionGrams: 25,
    preferPiece: true,
    food: {
      id: 'ai-madeleine',
      name: 'Madeleine pur beurre',
      emoji: '🧁',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 435,
      carbsPer100g: 52.0,
      proteinPer100g: 6.2,
      fatPer100g: 22.0,
      defaultGrams: 25,
      portionLabel: '1 madeleine (25 g)',
    },
  },
  {
    terms: ['whey', 'proteine en poudre', 'shaker proteine', 'shaker'],
    food: {
      id: 'ai-whey',
      name: 'Whey protéine en poudre',
      emoji: '🥤',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 380,
      carbsPer100g: 7,
      proteinPer100g: 78,
      fatPer100g: 4,
      defaultGrams: 30,
      portionLabel: '1 dose (30 g)',
    },
  },
  {
    terms: ['compote de pommes', 'compote de pomme', 'compote', 'pom potes'],
    standardPortionGrams: 100,
    food: {
      id: 'ai-compote',
      name: 'Compote de pommes sans sucres ajoutés',
      emoji: '🍎',
      category: 'Fruits & Légumes',
      caloriesPer100g: 65,
      carbsPer100g: 15,
      proteinPer100g: 0.3,
      fatPer100g: 0.2,
      defaultGrams: 100,
      portionLabel: '1 gourde / pot (100 g)',
    },
  },
  {
    terms: ['jus d orange', 'jus de pomme', 'jus de fruit', 'jus de fruits', 'jus'],
    isLiquid: true,
    food: {
      id: 'ai-jus',
      name: 'Jus de fruits 100% pur jus',
      emoji: '🧃',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 45,
      carbsPer100g: 10,
      proteinPer100g: 0.7,
      fatPer100g: 0.1,
      defaultGrams: 250,
      portionLabel: '1 verre (250 ml)',
    },
  },
  {
    terms: ['eau gazeuse', 'eau minerale', 'eau', 'the vert', 'the noir', 'the', 'infusion', 'tisane'],
    isLiquid: true,
    food: {
      id: 'ai-eau-the',
      name: 'Eau / Thé sans sucre',
      emoji: '💧',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 0,
      carbsPer100g: 0,
      proteinPer100g: 0,
      fatPer100g: 0,
      defaultGrams: 250,
      portionLabel: '1 verre / tasse (250 ml)',
    },
  },
  {
    terms: ['pain de mie'],
    standardPortionGrams: 35,
    preferPiece: true,
    food: {
      id: 'ai-pain-mie',
      name: 'Pain de mie',
      emoji: '🍞',
      category: 'Féculents & Pains',
      caloriesPer100g: 265,
      carbsPer100g: 49,
      proteinPer100g: 8.5,
      fatPer100g: 3.8,
      defaultGrams: 35,
      portionLabel: '1 tranche (35 g)',
    },
  },
  {
    terms: ['confiture'],
    food: {
      id: 'ai-confiture',
      name: 'Confiture de fruits',
      emoji: '🍓',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 250,
      carbsPer100g: 62,
      proteinPer100g: 0.4,
      fatPer100g: 0.1,
      defaultGrams: 20,
      portionLabel: '1 cuillère à soupe (20 g)',
    },
  },
  {
    terms: ['nutella', 'pate a tartiner'],
    food: {
      id: 'ai-pate-tartiner',
      name: 'Pâte à tartiner chocolat-noisettes',
      emoji: '🍫',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 539,
      carbsPer100g: 57.5,
      proteinPer100g: 6.3,
      fatPer100g: 30.9,
      defaultGrams: 20,
      portionLabel: '1 cuillère à soupe (20 g)',
    },
  },
  {
    terms: ['courgettes', 'courgette'],
    food: {
      id: 'ai-courgette',
      name: 'Courgettes cuites / poêlées',
      emoji: '🥒',
      category: 'Fruits & Légumes',
      caloriesPer100g: 17,
      carbsPer100g: 3.1,
      proteinPer100g: 1.2,
      fatPer100g: 0.3,
      defaultGrams: 180,
      portionLabel: '1 portion (180 g)',
    },
  },
  {
    terms: ['carottes', 'carotte'],
    food: {
      id: 'ai-carotte',
      name: 'Carottes (crues ou cuites)',
      emoji: '🥕',
      category: 'Fruits & Légumes',
      caloriesPer100g: 41,
      carbsPer100g: 9.6,
      proteinPer100g: 0.9,
      fatPer100g: 0.2,
      defaultGrams: 120,
      portionLabel: '1 portion (120 g)',
    },
  },
  {
    terms: ['concombre', 'concombres'],
    food: {
      id: 'ai-concombre',
      name: 'Concombre frais',
      emoji: '🥒',
      category: 'Fruits & Légumes',
      caloriesPer100g: 15,
      carbsPer100g: 3.6,
      proteinPer100g: 0.7,
      fatPer100g: 0.1,
      defaultGrams: 150,
      portionLabel: '1/2 concombre (150 g)',
    },
  },
  {
    terms: ['epinards', 'epinard'],
    food: {
      id: 'ai-epinards',
      name: 'Épinards frais / cuits',
      emoji: '🥬',
      category: 'Fruits & Légumes',
      caloriesPer100g: 23,
      carbsPer100g: 3.6,
      proteinPer100g: 2.9,
      fatPer100g: 0.4,
      defaultGrams: 150,
      portionLabel: '1 portion (150 g)',
    },
  },
  {
    terms: ['poivrons', 'poivron'],
    food: {
      id: 'ai-poivron',
      name: 'Poivron cru / poêlé',
      emoji: '🫑',
      category: 'Fruits & Légumes',
      caloriesPer100g: 26,
      carbsPer100g: 6.0,
      proteinPer100g: 1.0,
      fatPer100g: 0.3,
      defaultGrams: 150,
      portionLabel: '1 poivron (150 g)',
    },
  },
  {
    terms: ['champignons', 'champignon'],
    food: {
      id: 'ai-champignons',
      name: 'Champignons de Paris',
      emoji: '🍄',
      category: 'Fruits & Légumes',
      caloriesPer100g: 22,
      carbsPer100g: 3.3,
      proteinPer100g: 3.1,
      fatPer100g: 0.3,
      defaultGrams: 120,
      portionLabel: '1 portion (120 g)',
    },
  },
  {
    terms: ['kiwis', 'kiwi'],
    preferPiece: true,
    food: {
      id: 'ai-kiwi',
      name: 'Kiwi frais',
      emoji: '🥝',
      category: 'Fruits & Légumes',
      caloriesPer100g: 61,
      carbsPer100g: 14.7,
      proteinPer100g: 1.1,
      fatPer100g: 0.5,
      defaultGrams: 75,
      portionLabel: '1 kiwi (75 g)',
    },
  },
  {
    terms: ['poires', 'poire'],
    preferPiece: true,
    food: {
      id: 'ai-poire',
      name: 'Poire fraîche',
      emoji: '🍐',
      category: 'Fruits & Légumes',
      caloriesPer100g: 57,
      carbsPer100g: 15.2,
      proteinPer100g: 0.4,
      fatPer100g: 0.1,
      defaultGrams: 160,
      portionLabel: '1 poire (160 g)',
    },
  },
  {
    terms: ['raisin', 'raisins'],
    food: {
      id: 'ai-raisin',
      name: 'Raisin frais',
      emoji: '🍇',
      category: 'Fruits & Légumes',
      caloriesPer100g: 69,
      carbsPer100g: 18.1,
      proteinPer100g: 0.7,
      fatPer100g: 0.2,
      defaultGrams: 125,
      portionLabel: '1 grappe (125 g)',
    },
  },
  {
    terms: ['mangue', 'mangues'],
    preferPiece: true,
    food: {
      id: 'ai-mangue',
      name: 'Mangue fraîche',
      emoji: '🥭',
      category: 'Fruits & Légumes',
      caloriesPer100g: 60,
      carbsPer100g: 15,
      proteinPer100g: 0.8,
      fatPer100g: 0.4,
      defaultGrams: 180,
      portionLabel: '1 portion (180 g)',
    },
  },
  {
    terms: ['peche', 'peches', 'nectarine', 'nectarines'],
    preferPiece: true,
    food: {
      id: 'ai-peche',
      name: 'Pêche / Nectarine fraîche',
      emoji: '🍑',
      category: 'Fruits & Légumes',
      caloriesPer100g: 42,
      carbsPer100g: 9.8,
      proteinPer100g: 1.0,
      fatPer100g: 0.2,
      defaultGrams: 140,
      portionLabel: '1 fruit (140 g)',
    },
  },
  {
    terms: ['abricot', 'abricots'],
    preferPiece: true,
    food: {
      id: 'ai-abricot',
      name: 'Abricot frais',
      emoji: '🍑',
      category: 'Fruits & Légumes',
      caloriesPer100g: 48,
      carbsPer100g: 11.1,
      proteinPer100g: 1.4,
      fatPer100g: 0.4,
      defaultGrams: 50,
      portionLabel: '1 abricot (50 g)',
    },
  },
  {
    terms: ['cerise', 'cerises'],
    food: {
      id: 'ai-cerise',
      name: 'Cerises fraîches',
      emoji: '🍒',
      category: 'Fruits & Légumes',
      caloriesPer100g: 63,
      carbsPer100g: 16.0,
      proteinPer100g: 1.1,
      fatPer100g: 0.2,
      defaultGrams: 125,
      portionLabel: '1 poignée (125 g)',
    },
  },
  {
    terms: ['mure', 'mures', 'cassis', 'groseille', 'groseilles'],
    food: {
      id: 'ai-baies-noires',
      name: 'Baies fraîches (mûres / cassis / groseilles)',
      emoji: '🫐',
      category: 'Fruits & Légumes',
      caloriesPer100g: 48,
      carbsPer100g: 10.0,
      proteinPer100g: 1.3,
      fatPer100g: 0.4,
      defaultGrams: 100,
      portionLabel: '1 portion (100 g)',
    },
  },
  {
    terms: ['prune', 'prunes', 'mirabelle', 'mirabelles'],
    preferPiece: true,
    food: {
      id: 'ai-prune',
      name: 'Prune / Mirabelle fraîche',
      emoji: '🟣',
      category: 'Fruits & Légumes',
      caloriesPer100g: 49,
      carbsPer100g: 11.4,
      proteinPer100g: 0.7,
      fatPer100g: 0.3,
      defaultGrams: 60,
      portionLabel: '1 prune (60 g)',
    },
  },
  {
    terms: ['pruneau', 'pruneaux'],
    food: {
      id: 'ai-pruneau',
      name: 'Pruneaux dénoyautés',
      emoji: '🟣',
      category: 'Fruits & Légumes',
      caloriesPer100g: 240,
      carbsPer100g: 63.9,
      proteinPer100g: 2.2,
      fatPer100g: 0.4,
      defaultGrams: 30,
      portionLabel: '3 pruneaux (30 g)',
    },
  },
  {
    terms: ['ananas'],
    food: {
      id: 'ai-ananas',
      name: 'Ananas frais',
      emoji: '🍍',
      category: 'Fruits & Légumes',
      caloriesPer100g: 53,
      carbsPer100g: 13.1,
      proteinPer100g: 0.5,
      fatPer100g: 0.1,
      defaultGrams: 150,
      portionLabel: '1 portion (150 g)',
    },
  },
  {
    terms: ['melon', 'pasteque'],
    food: {
      id: 'ai-melon',
      name: 'Melon / Pastèque frais',
      emoji: '🍉',
      category: 'Fruits & Légumes',
      caloriesPer100g: 34,
      carbsPer100g: 8.2,
      proteinPer100g: 0.7,
      fatPer100g: 0.2,
      defaultGrams: 200,
      portionLabel: '1 tranche (200 g)',
    },
  },
  {
    terms: ['figue', 'figues'],
    preferPiece: true,
    food: {
      id: 'ai-figue',
      name: 'Figue fraîche',
      emoji: '🍈',
      category: 'Fruits & Légumes',
      caloriesPer100g: 74,
      carbsPer100g: 19.2,
      proteinPer100g: 0.8,
      fatPer100g: 0.3,
      defaultGrams: 55,
      portionLabel: '1 figue (55 g)',
    },
  },
  {
    terms: ['datte', 'dattes'],
    food: {
      id: 'ai-datte',
      name: 'Dattes séchées',
      emoji: '🌴',
      category: 'Fruits & Légumes',
      caloriesPer100g: 282,
      carbsPer100g: 75.0,
      proteinPer100g: 2.5,
      fatPer100g: 0.4,
      defaultGrams: 30,
      portionLabel: '3 dattes (30 g)',
    },
  },
  {
    terms: ['pamplemousse', 'pamplemousses'],
    preferPiece: true,
    food: {
      id: 'ai-pamplemousse',
      name: 'Pamplemousse frais',
      emoji: '🍊',
      category: 'Fruits & Légumes',
      caloriesPer100g: 42,
      carbsPer100g: 10.7,
      proteinPer100g: 0.8,
      fatPer100g: 0.1,
      defaultGrams: 220,
      portionLabel: '1 pamplemousse (220 g)',
    },
  },
  {
    terms: ['grenade', 'litchi', 'kaki', 'citron'],
    preferPiece: true,
    food: {
      id: 'ai-fruit-exotique',
      name: 'Grenade / Litchi / Kaki frais',
      emoji: '🍈',
      category: 'Fruits & Légumes',
      caloriesPer100g: 68,
      carbsPer100g: 16.5,
      proteinPer100g: 1.0,
      fatPer100g: 0.4,
      defaultGrams: 120,
      portionLabel: '1 portion (120 g)',
    },
  },
  {
    terms: ['saumon fume'],
    preferPiece: true,
    food: {
      id: 'ai-saumon-fume',
      name: 'Saumon fumé',
      emoji: '🐟',
      category: 'Viandes & Poissons',
      caloriesPer100g: 185,
      carbsPer100g: 0.5,
      proteinPer100g: 22,
      fatPer100g: 10.5,
      defaultGrams: 40,
      portionLabel: '1 tranche (40 g)',
    },
  },
  {
    terms: ['lait d amande', 'lait amande', 'lait d avoine', 'lait avoine', 'lait de soja', 'lait soja'],
    isLiquid: true,
    food: {
      id: 'ai-lait-vegetal',
      name: 'Boisson végétale (amande / avoine / soja)',
      emoji: '🥛',
      category: 'Produits laitiers',
      caloriesPer100g: 38,
      carbsPer100g: 4.5,
      proteinPer100g: 1.5,
      fatPer100g: 1.4,
      defaultGrams: 250,
      portionLabel: '1 verre (250 ml)',
    },
  },
  {
    terms: ['galettes de riz', 'galette de riz'],
    standardPortionGrams: 10,
    preferPiece: true,
    food: {
      id: 'ai-galette-riz',
      name: 'Galette de riz soufflé',
      emoji: '🍘',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 387,
      carbsPer100g: 81,
      proteinPer100g: 8,
      fatPer100g: 3,
      defaultGrams: 10,
      portionLabel: '1 galette (10 g)',
    },
  },
  {
    terms: ['soda', 'coca cola zero', 'coca cola', 'coca', 'cola', 'pepsi', 'orangina', 'oasis'],
    isLiquid: true,
    food: {
      id: 'ai-soda',
      name: 'Soda sucré (type cola)',
      emoji: '🥤',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 42,
      carbsPer100g: 10.6,
      proteinPer100g: 0,
      fatPer100g: 0,
      defaultGrams: 330,
      portionLabel: '1 canette (330 ml)',
    },
  },
  {
    terms: ['sandwichs', 'sandwich', 'wraps', 'wrap', 'kebabs', 'kebab'],
    preferPiece: true,
    food: {
      id: 'ai-sandwich',
      name: 'Sandwich / Wrap garni',
      emoji: '🌯',
      category: 'Plats français',
      caloriesPer100g: 240,
      carbsPer100g: 27,
      proteinPer100g: 11,
      fatPer100g: 9.5,
      defaultGrams: 220,
      portionLabel: '1 pièce (220 g)',
    },
  },
  {
    terms: ['pizzas', 'pizza', 'margherita', 'reine'],
    preferPiece: true,
    food: {
      id: 'ai-pizza',
      name: 'Pizza artisanale (estimation)',
      emoji: '🍕',
      category: 'Plats français',
      caloriesPer100g: 255,
      carbsPer100g: 30,
      proteinPer100g: 11,
      fatPer100g: 10,
      defaultGrams: 300,
      portionLabel: '1/2 pizza (300 g)',
    },
  },
  {
    terms: ['burgers', 'burger', 'hamburger', 'cheeseburger'],
    preferPiece: true,
    food: {
      id: 'ai-burger',
      name: 'Burger maison (estimation)',
      emoji: '🍔',
      category: 'Plats français',
      caloriesPer100g: 245,
      carbsPer100g: 22,
      proteinPer100g: 14,
      fatPer100g: 11,
      defaultGrams: 240,
      portionLabel: '1 burger (240 g)',
    },
  },
  {
    terms: ['sushis', 'sushi', 'makis', 'maki', 'poke'],
    food: {
      id: 'ai-sushi',
      name: 'Assortiment Sushi / Poké (estimation)',
      emoji: '🍣',
      category: 'Plats français',
      caloriesPer100g: 155,
      carbsPer100g: 23,
      proteinPer100g: 8.5,
      fatPer100g: 3.5,
      defaultGrams: 250,
      portionLabel: '1 portion (250 g)',
    },
  },
  {
    terms: ['cafes', 'cafe', 'expresso', 'cappuccino', 'latte'],
    isLiquid: true,
    food: {
      id: 'ai-cafe',
      name: 'Café allongé / Latte léger',
      emoji: '☕',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 24,
      carbsPer100g: 2.5,
      proteinPer100g: 1.6,
      fatPer100g: 0.8,
      defaultGrams: 180,
      portionLabel: '1 tasse (180 ml)',
    },
  },
  {
    terms: ['oranges', 'orange', 'clementines', 'clementine', 'mandarines', 'mandarine'],
    preferPiece: true,
    food: {
      id: 'ai-orange',
      name: 'Orange / Clémentine fraîche',
      emoji: '🍊',
      category: 'Fruits & Légumes',
      caloriesPer100g: 47,
      carbsPer100g: 11.8,
      proteinPer100g: 0.9,
      fatPer100g: 0.1,
      defaultGrams: 150,
      portionLabel: '1 fruit (150 g)',
    },
  },
  {
    terms: ['boulgour'],
    food: {
      id: 'ai-boulgour',
      name: 'Boulgour cuit',
      emoji: '🌾',
      category: 'Féculents & Pains',
      caloriesPer100g: 120,
      carbsPer100g: 25.0,
      proteinPer100g: 4.0,
      fatPer100g: 0.5,
      defaultGrams: 160,
      portionLabel: '1 portion cuite (160 g)',
    },
  },
  {
    terms: ['semoule cuite', 'semoule', 'couscous'],
    food: {
      id: 'ai-semoule',
      name: 'Semoule / Couscous cuit',
      emoji: '🌾',
      category: 'Féculents & Pains',
      caloriesPer100g: 112,
      carbsPer100g: 23.0,
      proteinPer100g: 3.8,
      fatPer100g: 0.2,
      defaultGrams: 180,
      portionLabel: '1 portion cuite (180 g)',
    },
  },
  {
    terms: ['pain pita', 'pita', 'tortilla', 'tortillas', 'galette de ble'],
    standardPortionGrams: 60,
    preferPiece: true,
    food: {
      id: 'ai-pita',
      name: 'Pain pita / Tortilla blé',
      emoji: '🫓',
      category: 'Féculents & Pains',
      caloriesPer100g: 275,
      carbsPer100g: 52.0,
      proteinPer100g: 8.5,
      fatPer100g: 3.0,
      defaultGrams: 60,
      portionLabel: '1 galette (60 g)',
    },
  },
  {
    terms: ['feta'],
    food: {
      id: 'ai-feta',
      name: 'Feta grecque AOP',
      emoji: '🧀',
      category: 'Produits laitiers',
      caloriesPer100g: 264,
      carbsPer100g: 4.1,
      proteinPer100g: 14.2,
      fatPer100g: 21.3,
      defaultGrams: 40,
      portionLabel: '1 portion (40 g)',
    },
  },
  {
    terms: ['fromage de chevre', 'buche de chevre', 'chevre'],
    food: {
      id: 'ai-chevre',
      name: 'Fromage de chèvre',
      emoji: '🧀',
      category: 'Produits laitiers',
      caloriesPer100g: 290,
      carbsPer100g: 1.0,
      proteinPer100g: 19.0,
      fatPer100g: 23.0,
      defaultGrams: 40,
      portionLabel: '1 portion (40 g)',
    },
  },
  {
    terms: ['fromage rape', 'emmental rape', 'gruyere rape'],
    food: {
      id: 'ai-fromage-rape',
      name: 'Fromage râpé (emmental / gruyère)',
      emoji: '🧀',
      category: 'Produits laitiers',
      caloriesPer100g: 385,
      carbsPer100g: 1.0,
      proteinPer100g: 28.0,
      fatPer100g: 30.0,
      defaultGrams: 30,
      portionLabel: '1 poignée (30 g)',
    },
  },
  {
    terms: ['cottage cheese'],
    standardPortionGrams: 150,
    food: {
      id: 'ai-cottage-cheese',
      name: 'Cottage cheese',
      emoji: '🥣',
      category: 'Produits laitiers',
      caloriesPer100g: 98,
      carbsPer100g: 3.4,
      proteinPer100g: 11.1,
      fatPer100g: 4.3,
      defaultGrams: 150,
      portionLabel: '1 pot (150 g)',
    },
  },
  {
    terms: ['creme fraiche'],
    food: {
      id: 'ai-creme-fraiche',
      name: 'Crème fraîche épaisse',
      emoji: '🥛',
      category: 'Matières grasses',
      caloriesPer100g: 292,
      carbsPer100g: 2.8,
      proteinPer100g: 2.3,
      fatPer100g: 30.0,
      defaultGrams: 20,
      portionLabel: '1 c. à soupe (20 g)',
    },
  },
  {
    terms: ['puree d amandes', 'puree d amande', 'beurre d amande'],
    food: {
      id: 'ai-puree-amandes',
      name: 'Purée d’amandes 100%',
      emoji: '🌰',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 614,
      carbsPer100g: 18.0,
      proteinPer100g: 21.0,
      fatPer100g: 55.0,
      defaultGrams: 20,
      portionLabel: '1 c. à soupe (20 g)',
    },
  },
  {
    terms: ['noix de cajou', 'noisettes', 'noisette', 'pistaches', 'pistache', 'noix du bresil'],
    food: {
      id: 'ai-oleagineux',
      name: 'Noix de cajou / Noisettes / Pistaches',
      emoji: '🌰',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 580,
      carbsPer100g: 22.0,
      proteinPer100g: 18.0,
      fatPer100g: 48.0,
      defaultGrams: 25,
      portionLabel: '1 poignée (25 g)',
    },
  },
  {
    terms: ['graines de chia', 'chia'],
    food: {
      id: 'ai-graines-chia',
      name: 'Graines de chia',
      emoji: '🌱',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 486,
      carbsPer100g: 42.1,
      proteinPer100g: 16.5,
      fatPer100g: 30.7,
      defaultGrams: 15,
      portionLabel: '1 c. à soupe (15 g)',
    },
  },
  {
    terms: ['granola'],
    food: {
      id: 'ai-granola',
      name: 'Granola croustillant aux céréales',
      emoji: '🥣',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 450,
      carbsPer100g: 62.0,
      proteinPer100g: 10.0,
      fatPer100g: 17.0,
      defaultGrams: 45,
      portionLabel: '1 bol (45 g)',
    },
  },
  {
    terms: ['brioche', 'brioches'],
    standardPortionGrams: 45,
    preferPiece: true,
    food: {
      id: 'ai-brioche',
      name: 'Brioche tranchée',
      emoji: '🍞',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 355,
      carbsPer100g: 51.0,
      proteinPer100g: 8.5,
      fatPer100g: 12.5,
      defaultGrams: 45,
      portionLabel: '1 tranche (45 g)',
    },
  },
  {
    terms: ['crepe', 'crepes', 'pancake', 'pancakes', 'gaufre', 'gaufres'],
    standardPortionGrams: 60,
    preferPiece: true,
    food: {
      id: 'ai-crepe-pancake',
      name: 'Crêpe / Pancake / Gaufre',
      emoji: '🥞',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 230,
      carbsPer100g: 30.0,
      proteinPer100g: 6.5,
      fatPer100g: 9.0,
      defaultGrams: 60,
      portionLabel: '1 pièce (60 g)',
    },
  },
  {
    terms: ['barre proteinee', 'barres proteine', 'barre cereales'],
    standardPortionGrams: 55,
    preferPiece: true,
    food: {
      id: 'ai-barre-proteinee',
      name: 'Barre protéinée',
      emoji: '🍫',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 375,
      carbsPer100g: 32.0,
      proteinPer100g: 34.0,
      fatPer100g: 12.0,
      defaultGrams: 55,
      portionLabel: '1 barre (55 g)',
    },
  },
  {
    terms: ['chocolat au lait'],
    food: {
      id: 'ai-chocolat-lait',
      name: 'Chocolat au lait',
      emoji: '🍫',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 535,
      carbsPer100g: 58.0,
      proteinPer100g: 7.6,
      fatPer100g: 30.0,
      defaultGrams: 20,
      portionLabel: '2 carrés (20 g)',
    },
  },
  {
    terms: ['lasagnes', 'lasagne'],
    food: {
      id: 'ai-lasagnes',
      name: 'Lasagnes à la bolognaise',
      emoji: '🍝',
      category: 'Plats français',
      caloriesPer100g: 155,
      carbsPer100g: 14.0,
      proteinPer100g: 8.5,
      fatPer100g: 7.0,
      defaultGrams: 300,
      portionLabel: '1 part (300 g)',
    },
  },
  {
    terms: ['spaghetti bolognaise', 'pates bolognaise', 'bolognaise'],
    food: {
      id: 'ai-bolognaise',
      name: 'Pâtes à la bolognaise',
      emoji: '🍝',
      category: 'Plats français',
      caloriesPer100g: 135,
      carbsPer100g: 15.0,
      proteinPer100g: 7.5,
      fatPer100g: 4.8,
      defaultGrams: 300,
      portionLabel: '1 assiette (300 g)',
    },
  },
  {
    terms: ['taboule'],
    food: {
      id: 'ai-taboule',
      name: 'Taboulé oriental / menthe',
      emoji: '🥗',
      category: 'Plats français',
      caloriesPer100g: 160,
      carbsPer100g: 21.0,
      proteinPer100g: 3.5,
      fatPer100g: 6.5,
      defaultGrams: 180,
      portionLabel: '1 portion (180 g)',
    },
  },
  {
    terms: ['falafel', 'falafels'],
    food: {
      id: 'ai-falafel',
      name: 'Falafels de pois chiches',
      emoji: '🧆',
      category: 'Plats français',
      caloriesPer100g: 310,
      carbsPer100g: 31.0,
      proteinPer100g: 13.0,
      fatPer100g: 15.0,
      defaultGrams: 100,
      portionLabel: '4 falafels (100 g)',
    },
  },
  {
    terms: ['jambon de dinde', 'tranche de dinde', 'jambon de poulet'],
    standardPortionGrams: 35,
    preferPiece: true,
    food: {
      id: 'ai-jambon-dinde',
      name: 'Blanc de dinde / poulet en tranches',
      emoji: '🍖',
      category: 'Viandes & Poissons',
      caloriesPer100g: 105,
      carbsPer100g: 1.5,
      proteinPer100g: 20.5,
      fatPer100g: 1.8,
      defaultGrams: 35,
      portionLabel: '1 tranche (35 g)',
    },
  },
  {
    terms: ['sardines', 'sardine', 'maquereau', 'maquereaux'],
    food: {
      id: 'ai-sardines',
      name: 'Sardines / Maquereau',
      emoji: '🐟',
      category: 'Viandes & Poissons',
      caloriesPer100g: 205,
      carbsPer100g: 0,
      proteinPer100g: 23.0,
      fatPer100g: 12.5,
      defaultGrams: 110,
      portionLabel: '1 boîte (110 g)',
    },
  },
  {
    terms: ['entrecote', 'bavette', 'faux filet'],
    food: {
      id: 'ai-boeuf-piece',
      name: 'Pièce de bœuf grillée (bavette / entrecôte)',
      emoji: '🥩',
      category: 'Viandes & Poissons',
      caloriesPer100g: 210,
      carbsPer100g: 0,
      proteinPer100g: 26.0,
      fatPer100g: 11.5,
      defaultGrams: 160,
      portionLabel: '1 pièce (160 g)',
    },
  },
  {
    terms: ['cote de porc', 'filet mignon'],
    food: {
      id: 'ai-porc',
      name: 'Filet mignon / Côte de porc',
      emoji: '🥩',
      category: 'Viandes & Poissons',
      caloriesPer100g: 165,
      carbsPer100g: 0,
      proteinPer100g: 24.0,
      fatPer100g: 7.5,
      defaultGrams: 150,
      portionLabel: '1 portion (150 g)',
    },
  },
  {
    terms: ['nuggets'],
    food: {
      id: 'ai-nuggets',
      name: 'Nuggets de poulet',
      emoji: '🍗',
      category: 'Viandes & Poissons',
      caloriesPer100g: 255,
      carbsPer100g: 18.0,
      proteinPer100g: 14.5,
      fatPer100g: 14.0,
      defaultGrams: 120,
      portionLabel: '6 nuggets (120 g)',
    },
  },
];

interface ResolvedFoodMatch {
  food: FoodItem;
  unitGrams: number;
  standardPortionGrams?: number;
  confidence: 'exact' | 'estimated';
  isLiquid: boolean;
  isOil: boolean;
  preferPiece: boolean;
  isCatalogDefault?: boolean;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeTerm(haystackNorm: string, termNorm: string): boolean {
  const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(termNorm)}(?:$|[^a-z0-9])`);
  return rx.test(haystackNorm);
}

const IGNORED_MATCH_WORDS = new Set([
  'cuit',
  'cuite',
  'cuites',
  'frais',
  'fraiche',
  'nature',
  'maison',
  'sans',
  'avec',
  'pour',
  'demi',
  'petit',
  'grand',
]);

function doesScannedFoodMatchSegment(food: FoodItem, clauseNorm: string): boolean {
  const nameNorm = normalizeText(food.name).replace(/['’]/g, ' ');
  if (!clauseNorm) return false;
  if (nameNorm === clauseNorm || nameNorm.startsWith(clauseNorm)) {
    return true;
  }

  const clauseTokens = clauseNorm
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !IGNORED_MATCH_WORDS.has(w));
  const foodTokens = nameNorm
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !IGNORED_MATCH_WORDS.has(w));

  if (clauseTokens.length === 0 || foodTokens.length === 0) return false;

  const allClauseMatched = clauseTokens.every((ct) =>
    foodTokens.some((ft) => ft === ct || (ct.length >= 5 && ft.startsWith(ct)))
  );
  if (!allClauseMatched) return false;

  return clauseTokens.length >= 2 || foodTokens[0] === clauseTokens[0];
}

function extractBrandFromSegment(
  rawSegment: string,
  allFoods: FoodItem[]
): {
  marque: string;
  segmentForFood: string;
  scannedMatchedFood?: FoodItem;
} {
  // 1. Marque explicitement introduite par "marque X" / "de la marque X" / "de chez X"
  const introMatch = rawSegment.match(
    /\b(?:de\s+la\s+marque|de\s+marque|marque|de\s+chez|chez)\s+([A-Za-zÀ-ÖØ-öø-ÿ0-9'’&.-]+(?:\s+[A-Za-zÀ-ÖØ-öø-ÿ0-9'’&.-]+){0,2})(?=$|[.,;!?])/i
  );
  if (introMatch) {
    const rawBrand = introMatch[1].trim();
    const cleanedSeg = rawSegment.replace(introMatch[0], ' ').replace(/\s+/g, ' ').trim();
    return {
      marque: rawBrand,
      segmentForFood: cleanedSeg || rawSegment,
    };
  }

  // 2. Fusion des marques connues et des marques enregistrées / scannées dans allFoods (plus longues en premier)
  const brandCandidatesMap = new Map<string, string>();
  for (const b of KNOWN_FRENCH_BRANDS) {
    const normB = normalizeText(b);
    if (normB && !brandCandidatesMap.has(normB)) brandCandidatesMap.set(normB, b);
  }
  for (const f of allFoods) {
    if (!isMeaningfulBrand(f.brand)) continue;
    const brandStr = f.brand!.trim();
    const normB = normalizeText(brandStr);
    if (normB && !brandCandidatesMap.has(normB)) brandCandidatesMap.set(normB, brandStr);
  }

  const orderedBrands = Array.from(brandCandidatesMap.values()).sort((a, b) => b.length - a.length);
  const segNormalized = normalizeText(rawSegment).replace(/['’]/g, ' ');

  for (const canonicalBrand of orderedBrands) {
    const brandNorm = normalizeText(canonicalBrand).replace(/['’]/g, ' ');
    if (!brandNorm || !containsWholeTerm(segNormalized, brandNorm)) continue;

    // Retrouver l'orthographe exacte dans le segment d'origine si des majuscules ont été conservées
    const flexPattern = brandNorm
      .split(/\s+/)
      .map((part) => escapeRegExp(part))
      .join('[\\s\'’-]+');
    const accentFlex = flexPattern
      .replace(/a/g, '[aàâä]')
      .replace(/e/g, '[eéèêë]')
      .replace(/i/g, '[iîï]')
      .replace(/o/g, '[oôö]')
      .replace(/u/g, '[uùûü]')
      .replace(/c/g, '[cç]');
    const rawRx = new RegExp(`(^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])(${accentFlex})(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])`, 'i');
    const rawMatch = rawSegment.match(rawRx);
    const matchedText = rawMatch ? rawMatch[2] : canonicalBrand;
    const hasCustomUpper = /[A-ZÀ-ÖØ-Þ]/.test(matchedText);
    const preservedBrand = hasCustomUpper ? matchedText.trim() : canonicalBrand;

    const withoutBrand = rawMatch
      ? `${rawSegment.slice(0, (rawMatch.index ?? 0) + rawMatch[1].length)} ${rawSegment.slice(
          (rawMatch.index ?? 0) + rawMatch[0].length
        )}`
          .replace(/\s+/g, ' ')
          .trim()
      : rawSegment;

    const leftoverFoodCheck = withoutBrand
      .replace(/\b(?:\d+(?:[.,]\d+)?|un|une|de|du|des|d['’]|le|la|les|kg|g|gr|grammes?|ml|cl|l|pots?|tranches?|verres?|tasses?|boites?)\b/gi, '')
      .trim();

    if (BRAND_AS_PRODUCT_SET.has(brandNorm) && leftoverFoodCheck.length < 2) {
      return {
        marque: preservedBrand,
        segmentForFood: rawSegment,
      };
    }

    return {
      marque: preservedBrand,
      segmentForFood: leftoverFoodCheck.length >= 2 ? withoutBrand : rawSegment,
    };
  }

  // 3. Si aucune marque dictée : hériter uniquement d'un aliment scanné par code-barres correspondant exactement
  const scannedFoods = allFoods.filter((f) => Boolean(f.barcode) && isMeaningfulBrand(f.brand));
  const segCleanNorm = normalizeText(
    rawSegment
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|kilos?|g|gr|grammes?|ml|cl|l)\b/gi, '')
      .replace(/^(?:\d+|un|une|des|du|de la|de l['’]|de)\s+/i, '')
  ).replace(/['’]/g, ' ');

  for (const sf of scannedFoods) {
    if (doesScannedFoodMatchSegment(sf, segCleanNorm)) {
      return {
        marque: sf.brand!.trim(),
        segmentForFood: rawSegment,
        scannedMatchedFood: sf,
      };
    }
  }

  return {
    marque: '',
    segmentForFood: rawSegment,
  };
}

function findBestFoodMatch(
  clauseNorm: string,
  allFoods: FoodItem[],
  preferredBrand?: string
): ResolvedFoodMatch | null {
  const brandNorm = preferredBrand && isMeaningfulBrand(preferredBrand)
    ? normalizeText(preferredBrand).replace(/['’]/g, ' ')
    : '';

  // 0. Priorité absolue aux aliments scannés (code-barres) ou personnalisés correspondant à la marque et au libellé
  const userFoods = allFoods.filter((f) => Boolean(f.barcode) || Boolean(f.isCustom));
  for (const uf of userFoods) {
    if (!doesScannedFoodMatchSegment(uf, clauseNorm)) continue;
    if (brandNorm) {
      const ufBrand = normalizeText(uf.brand ?? '').replace(/['’]/g, ' ');
      if (ufBrand && ufBrand !== brandNorm && !ufBrand.includes(brandNorm)) continue;
    }
    const portionNorm = normalizeText(uf.portionLabel);
    return {
      food: uf,
      unitGrams: uf.defaultGrams,
      standardPortionGrams: getStandardProductWeightGrams(uf.name) ?? undefined,
      confidence: 'exact',
      isLiquid: /\bml\b|\bcl\b|\blitre\b/.test(portionNorm),
      isOil: false,
      preferPiece: false,
      isCatalogDefault: false,
    };
  }

  // 1. Comparaison par terme le plus long entre SYNONYM_TO_FOOD_ID et EXTRA_GENERIC_DISHES
  let bestCandidate: { len: number; priority: number; result: ResolvedFoodMatch } | null = null;

  for (const mapping of SYNONYM_TO_FOOD_ID) {
    const found = allFoods.find((f) => f.id === mapping.foodId);
    if (!found) continue;
    for (const term of mapping.terms) {
      const termNorm = normalizeText(term).replace(/['’]/g, ' ');
      if (containsWholeTerm(clauseNorm, termNorm)) {
        const score = termNorm.length;
        if (!bestCandidate || score > bestCandidate.len || (score === bestCandidate.len && bestCandidate.priority < 2)) {
          bestCandidate = {
            len: score,
            priority: 2,
            result: {
              food: found,
              unitGrams: mapping.unitGrams ?? found.defaultGrams,
              standardPortionGrams: mapping.standardPortionGrams,
              confidence: 'exact',
              isLiquid: Boolean(mapping.isLiquid),
              isOil: Boolean(mapping.isOil),
              preferPiece: Boolean(mapping.preferPiece),
              isCatalogDefault: !found.barcode && !found.isCustom,
            },
          };
        }
      }
    }
  }

  for (const extra of EXTRA_GENERIC_DISHES) {
    for (const term of extra.terms) {
      const termNorm = normalizeText(term).replace(/['’]/g, ' ');
      if (containsWholeTerm(clauseNorm, termNorm)) {
        const score = termNorm.length;
        if (!bestCandidate || score > bestCandidate.len) {
          bestCandidate = {
            len: score,
            priority: 1,
            result: {
              food: extra.food,
              unitGrams: extra.food.defaultGrams,
              standardPortionGrams: extra.standardPortionGrams,
              confidence: 'estimated',
              isLiquid: Boolean(extra.isLiquid),
              isOil: Boolean(extra.isOil),
              preferPiece: Boolean(extra.preferPiece),
              isCatalogDefault: false,
            },
          };
        }
      }
    }
  }

  if (bestCandidate) {
    return bestCandidate.result;
  }

  // 2. Correspondance par score sur tout le catalogue (y compris marques, aliments scannés et personnalisés)
  const clauseWords = clauseNorm
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !IGNORED_MATCH_WORDS.has(w));

  let bestDbFood: { score: number; food: FoodItem } | null = null;
  for (const food of allFoods) {
    const nameNorm = normalizeText(food.name).replace(/['’]/g, ' ');
    const fullNorm = normalizeText(`${food.name} ${food.brand ?? ''}`).replace(/['’]/g, ' ');
    let score = 0;

    if (clauseNorm.length >= 4 && (fullNorm.includes(clauseNorm) || clauseNorm.includes(nameNorm))) {
      score = 100 + nameNorm.length;
    } else if (clauseWords.length > 0) {
      const foodTokens = fullNorm
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !IGNORED_MATCH_WORDS.has(w));
      const matched = clauseWords.filter((cw) =>
        foodTokens.some((ft) => ft === cw || (cw.length >= 5 && ft.startsWith(cw)))
      );
      if (
        matched.length > 0 &&
        (matched.length === clauseWords.length || matched.length >= 2 || (clauseWords.length === 1 && clauseWords[0].length >= 5))
      ) {
        score = matched.length * 15;
      }
    }

    if (brandNorm && score > 0) {
      const fBrandNorm = normalizeText(food.brand ?? '').replace(/['’]/g, ' ');
      if (fBrandNorm === brandNorm) score += 25;
    }

    if (score > 0 && (!bestDbFood || score > bestDbFood.score)) {
      bestDbFood = { score, food };
    }
  }

  if (bestDbFood) {
    const portionNorm = normalizeText(bestDbFood.food.portionLabel);
    const isLiquid = /\bml\b|\bcl\b|\blitre\b/.test(portionNorm);
    return {
      food: bestDbFood.food,
      unitGrams: bestDbFood.food.defaultGrams,
      standardPortionGrams: getStandardProductWeightGrams(bestDbFood.food.name) ?? undefined,
      confidence: 'exact',
      isLiquid,
      isOil: false,
      preferPiece: false,
      isCatalogDefault: !bestDbFood.food.barcode && !bestDbFood.food.isCustom,
    };
  }

  return null;
}

const COUNTABLE_SPLIT_NOUNS =
  'verres?|tasses?|bols?|pots?|tranches?|canettes?|bouteilles?|cuill[èe]res?|poign[ée]es?|parts?|assiettes?|doses?|scoops?|pi[èe]ces?|oeufs?|œufs?|bananes?|pommes?|avocats?|croissants?|steaks?|yaourts?|yogourts?|petits?[\\s-]+suisses?|faisselles?|skyrs?|compotes?|gourdes?|biscottes?|cracottes?|tartines?|madeleines?|carr[ée]s?|babybels?|kiris?|actimels?|yops?|danettes?|kiwis?|oranges?|poires?|cl[ée]mentines?|mandarines?|mangues?|myrtilles?|fraises?|framboises?|p[êe]ches?|abricots?|prunes?|pruneaux?|ananas|melons?|figues?|dattes?|sandwichs?|sandwiches?|wraps?|burgers?|pizzas?|caf[ée]s?|galettes?|pancakes?|cr[êe]pes?|gaufres?|brioches?|falafels?|sardines?|nuggets|entrec[ôo]tes?|pitas?';

const PLURAL_FOOD_DES_NOUNS =
  'myrtilles?|fraises?|framboises?|m[ûu]res?|cerises?|raisins?|amandes?|noix|flocons|p[âa]tes|lentilles|haricots|brocolis|courgettes|carottes|[ée]pinards|champignons|tomates|pommes\\s+de\\s+terre|frites|oeufs|œufs|petits?[\\s-]+suisses?|yaourts?|lasagnes?|falafels?|sardines?|nuggets';

const AMBIGUOUS_SINGLE_CUE_WORDS = new Set([
  'nature',
  'salade',
  'suisse',
  'frais',
  'fraiche',
  'sauce',
  'creme',
  'puree',
  'jus',
  'sirop',
  'eau',
  'sucre',
  'sel',
  'poivre',
  'soja',
  'vanille',
  'huile',
  'fruit',
  'fruits',
  'legume',
  'legumes',
  'grille',
  'grillee',
  'cuit',
  'cuite',
  'cru',
  'crue',
  'fume',
  'fumee',
]);

const PRECEDING_FOOD_MODIFIERS = new Set([
  'un',
  'une',
  'des',
  'le',
  'la',
  'les',
  'demi',
  'demie',
  'quart',
  'petit',
  'petite',
  'petits',
  'petites',
  'grand',
  'grande',
  'tranche',
  'tranches',
  'pot',
  'pots',
  'verre',
  'verres',
  'bol',
  'bols',
  'tasse',
  'tasses',
  'cuillere',
  'cuilleres',
  'soupe',
  'cafe',
  'poignee',
  'poignees',
  'part',
  'parts',
  'assiette',
  'assiettes',
  'dose',
  'doses',
  'scoop',
  'scoops',
  'piece',
  'pieces',
  'boite',
  'boites',
  'sachet',
  'sachets',
  'canette',
  'canettes',
  'bouteille',
  'bouteilles',
  'barquette',
  'barquettes',
  'de',
  'du',
  'd',
  '1/2',
  '1/4',
]);

const GENITIVE_CONNECTOR_WORDS = new Set([
  'de',
  'du',
  'd',
  'au',
  'aux',
  'a',
  'en',
  'sans',
  'sur',
]);

let cachedCueTokenSequences: string[][] | null = null;

function getMultiFoodCueTokenSequences(): string[][] {
  if (cachedCueTokenSequences) return cachedCueTokenSequences;

  const seen = new Set<string>();
  const sequences: string[][] = [];

  const registerTerm = (term: string) => {
    const tokens = normalizeText(term)
      .replace(/['’-]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return;
    if (tokens.length === 1 && AMBIGUOUS_SINGLE_CUE_WORDS.has(tokens[0])) return;
    const key = tokens.join(' ');
    if (seen.has(key)) return;
    seen.add(key);
    sequences.push(tokens);
  };

  for (const mapping of SYNONYM_TO_FOOD_ID) {
    for (const term of mapping.terms) registerTerm(term);
  }
  for (const extra of EXTRA_GENERIC_DISHES) {
    for (const term of extra.terms) registerTerm(term);
  }

  sequences.sort((a, b) => b.length - a.length || b.join('').length - a.join('').length);
  cachedCueTokenSequences = sequences;
  return sequences;
}

function isPrecedingModifierToken(rawWord: string): boolean {
  const cleaned = normalizeText(rawWord).replace(/['’-]/g, ' ').trim();
  if (!cleaned) return false;
  if (/^\d+(?:[.,]\d+)?$/.test(cleaned)) return true;
  const parts = cleaned.split(/\s+/);
  return parts.every((p) => PRECEDING_FOOD_MODIFIERS.has(p));
}

function hasGenitiveConnectorBetween(
  rawWords: string[],
  prevEndRawIdx: number,
  currStartRawIdx: number
): boolean {
  if (currStartRawIdx <= prevEndRawIdx + 1) return false;
  for (let idx = prevEndRawIdx + 1; idx < currStartRawIdx; idx++) {
    const norm = normalizeText(rawWords[idx]).replace(/['’-]/g, ' ').trim();
    const parts = norm.split(/\s+/).filter(Boolean);
    if (parts.some((p) => GENITIVE_CONNECTOR_WORDS.has(p))) {
      return true;
    }
  }
  return false;
}

function splitUnpunctuatedMultiFoodClause(clause: string): string[] {
  const rawWords = clause.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length < 2) return [clause.trim()];

  const flatTokens: Array<{ norm: string; rawWordIdx: number }> = [];
  for (let rawIdx = 0; rawIdx < rawWords.length; rawIdx++) {
    const parts = normalizeText(rawWords[rawIdx])
      .replace(/['’-]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    for (const p of parts) {
      flatTokens.push({ norm: p, rawWordIdx: rawIdx });
    }
  }

  if (flatTokens.length < 2) return [clause.trim()];

  const cueSequences = getMultiFoodCueTokenSequences();
  const matches: Array<{ startRawIdx: number; endRawIdx: number }> = [];

  let i = 0;
  while (i < flatTokens.length) {
    let matchedSeqLen = 0;
    for (const seq of cueSequences) {
      if (i + seq.length > flatTokens.length) continue;
      let ok = true;
      for (let k = 0; k < seq.length; k++) {
        if (flatTokens[i + k].norm !== seq[k]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        matchedSeqLen = seq.length;
        break;
      }
    }

    if (matchedSeqLen > 0) {
      const startRawIdx = flatTokens[i].rawWordIdx;
      const endRawIdx = flatTokens[i + matchedSeqLen - 1].rawWordIdx;
      matches.push({ startRawIdx, endRawIdx });
      // Avance jusqu'après le dernier mot brut consommé par le match
      let nextTok = i + matchedSeqLen;
      while (nextTok < flatTokens.length && flatTokens[nextTok].rawWordIdx <= endRawIdx) {
        nextTok++;
      }
      i = nextTok;
    } else {
      i++;
    }
  }

  if (matches.length < 2) {
    return [clause.trim()];
  }

  // Calcule les points de coupure en respectant les modificateurs avant chaque aliment et les liens génitifs ("de", "au")
  const splitStarts: number[] = [0];
  let activePrevEnd = matches[0].endRawIdx;

  for (let m = 1; m < matches.length; m++) {
    const curr = matches[m];
    if (curr.startRawIdx <= activePrevEnd) {
      activePrevEnd = Math.max(activePrevEnd, curr.endRawIdx);
      continue;
    }

    if (hasGenitiveConnectorBetween(rawWords, activePrevEnd, curr.startRawIdx)) {
      activePrevEnd = curr.endRawIdx;
      continue;
    }

    let cutIdx = curr.startRawIdx;
    while (cutIdx > activePrevEnd + 1 && isPrecedingModifierToken(rawWords[cutIdx - 1])) {
      cutIdx--;
    }

    if (cutIdx > splitStarts[splitStarts.length - 1]) {
      splitStarts.push(cutIdx);
    }
    activePrevEnd = curr.endRawIdx;
  }

  if (splitStarts.length < 2) {
    return [clause.trim()];
  }

  const out: string[] = [];
  for (let s = 0; s < splitStarts.length; s++) {
    const from = splitStarts[s];
    const to = s + 1 < splitStarts.length ? splitStarts[s + 1] : rawWords.length;
    const part = rawWords.slice(from, to).join(' ').trim();
    if (part.length >= 2) {
      out.push(part);
    }
  }

  return out.length > 0 ? out : [clause.trim()];
}

function stripLeadingVoiceHedges(text: string): string {
  return text
    .replace(
      /^(?:(?:environ|[àa]\s+peu\s+pr[èe]s|autour\s+de|presque|un\s+petit\s+peu\s+de?|un\s+peu\s+de?)\s+)+/i,
      ''
    )
    .trim();
}

function splitMealSegments(cleaned: string): string[] {
  // 1. Remplacement des nombres parlés avant le découpage sans ponctuation
  const numericAware = replaceSpokenFrenchNumbers(cleaned);

  // 2. Découpage sur les séparateurs explicites et transitions naturelles (sans couper "et demi" / "1,5")
  const primaryChunks = numericAware
    .split(
      /(?:,(?!\d)|\+|;|\n|\bavec\b|\bplus\b|\bpuis\b|\bensuite\b|\bapr[èe]s\b|\bsans\s+oublier\b|\bet\s+aussi\b|\bet\s+en\s+dessert\b|\ben\s+dessert\b|\ben\s+entr[ée]e(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ])|\ben\s+accompagnement\b|\ben\s+collation\b|\bpour\s+le\s+go[ûu]ter\b|\bj['’ ]ai\s+aussi\s+(?:mang[ée]|pris|bu)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ])|\bj['’ ]ai\s+(?:mang[ée]|pris|bu)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ])|\baccompagn[ée]e?s?\s+de\b|\bsuivi(?:e)?s?\s+de\b|\bet\b(?!\s+(?:demi|demie|quart)\b))/gi
    )
    .map((s) => stripLeadingVoiceHedges(s.trim()))
    .filter((s) => s.length >= 2);

  // 3. Découpage des phrases dictées sans ponctuation avant un nouvel aliment quantifié ou "des <aliments>"
  const unitAnchoredRegex = new RegExp(
    `(\\S)\\s+(?=\\d+(?:[.,]\\d+)?\\s*(?:kg|kilos?|kilogrammes?|g|gr|grammes?|ml|millilitres?|cl|centilitres?|l|litres?)\\b)`,
    'gi'
  );
  const nounAnchoredRegex = new RegExp(
    `([a-zàâäéèêëïîôùûüçœ]{3,}|[0-9])\\s+(?=(?:\\d+(?:[.,]\\d+)?|1\\/2|1\\/4|un\\s+demi|une\\s+demie?|un\\s+quart|un|une)\\s+(?:${COUNTABLE_SPLIT_NOUNS})(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ]))`,
    'gi'
  );
  const desAnchoredRegex = new RegExp(
    `([a-zàâäéèêëïîôùûüçœ]{3,}|[0-9])\\s+(?=des\\s+(?:${PLURAL_FOOD_DES_NOUNS})(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ]))`,
    'gi'
  );

  const segments: string[] = [];
  for (const chunk of primaryChunks) {
    const withBreaks = chunk
      .replace(unitAnchoredRegex, '$1\n')
      .replace(nounAnchoredRegex, '$1\n')
      .replace(desAnchoredRegex, '$1\n');
    for (const part of withBreaks.split('\n')) {
      const stripped = stripLeadingVoiceHedges(part.trim());
      if (stripped.length < 2) continue;
      const subParts = splitUnpunctuatedMultiFoodClause(stripped);
      for (const sub of subParts) {
        const finalPart = stripLeadingVoiceHedges(sub);
        if (finalPart.length >= 2) {
          segments.push(finalPart);
        }
      }
    }
  }

  return segments;
}

function cleanAlimentLabel(rawSegment: string, matchedToken: string, fallbackName: string): string {
  const leadingArticleRegex = /^(?:(?:un|une|le|la|les|des|du|de la|de)\s+|(?:de\s+)?[dl]['’]\s*)/i;
  let text = matchedToken ? rawSegment.replace(matchedToken, ' ') : rawSegment;
  text = text
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,:;/-]+/, '')
    .replace(/[\s.,:;/-]+$/, '')
    .replace(leadingArticleRegex, '')
    .replace(leadingArticleRegex, '')
    .replace(/\s+(?:et demi(?:e)?|et quart)$/i, '')
    .replace(/\bpetits?[\s-]+suisses?\b/gi, 'petit-suisse')
    .replace(/\byaourts\b/gi, 'yaourt')
    .replace(/\bbiscottes\b/gi, 'biscotte')
    .replace(/\bcracottes\b/gi, 'cracotte')
    .trim();

  if (text.length < 2) {
    return fallbackName;
  }
  return text;
}

function extractUnitAndAlimentFromSegment(
  rawSegment: string,
  marque: string,
  match: ResolvedFoodMatch | null
): ExtractedNutritionItem {
  const normalized = normalizeText(rawSegment).replace(/['’]/g, ' ');
  const isLiquid = match?.isLiquid ?? false;
  const preferPiece = match?.preferPiece ?? false;
  const defaultGrams = match?.food.defaultGrams ?? 150;
  const fallbackName = match?.food.name ?? rawSegment.trim();
  const standardGrams =
    match?.standardPortionGrams ??
    getStandardProductWeightGrams(`${rawSegment} ${marque}`) ??
    null;

  // 1. Poids explicite (kg, g, gr, grammes)
  const weightMatch = rawSegment.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilos?|kilogrammes?|g|gr|grammes?)\b/i);
  if (weightMatch) {
    const val = parseFloat(weightMatch[1].replace(',', '.'));
    const unitRaw = weightMatch[2].toLowerCase();
    const qty = unitRaw.startsWith('k') ? Math.round(val * 1000) : Math.round(val * 10) / 10;
    return {
      aliment: cleanAlimentLabel(rawSegment, weightMatch[0], fallbackName),
      marque,
      quantité: Math.max(1, qty),
      unité: 'g',
    };
  }

  // 2. Volume explicite (ml, cl, l)
  const volMatch = rawSegment.match(/(\d+(?:[.,]\d+)?)\s*(ml|millilitres?|cl|centilitres?|l|litres?)\b/i);
  if (volMatch) {
    const val = parseFloat(volMatch[1].replace(',', '.'));
    const unitRaw = volMatch[2].toLowerCase();
    let qty = val;
    if (unitRaw === 'cl' || unitRaw.startsWith('centilitre')) qty = val * 10;
    else if (unitRaw === 'l' || unitRaw.startsWith('litre')) qty = val * 1000;
    return {
      aliment: cleanAlimentLabel(rawSegment, volMatch[0], fallbackName),
      marque,
      quantité: Math.max(1, Math.round(qty)),
      unité: 'ml',
    };
  }

  // 3. Récipients liquides courants (verre, tasse, canette, bouteille)
  const liquidContainerMatch = rawSegment.match(
    /(?:(\d+(?:[.,]\d+)?|un\s+demi|une\s+demie?|un|une|demi|demie)\s+)?(verres?|tasses?|canettes?|bouteilles?)\b/i
  );
  if (liquidContainerMatch) {
    const countToken = (liquidContainerMatch[1] ?? '').toLowerCase();
    let count = 1;
    if (/demi/.test(countToken)) count = 0.5;
    else if (countToken && !/^(un|une)$/.test(countToken)) {
      const parsed = parseFloat(countToken.replace(',', '.'));
      if (!Number.isNaN(parsed) && parsed > 0) count = parsed;
    }
    const container = liquidContainerMatch[2].toLowerCase();
    const mlPerUnit = container.startsWith('tasse')
      ? 200
      : container.startsWith('canette')
      ? 330
      : container.startsWith('bouteille')
      ? 500
      : 250;
    return {
      aliment: cleanAlimentLabel(rawSegment, liquidContainerMatch[0], fallbackName),
      marque,
      quantité: Math.round(count * mlPerUnit),
      unité: 'ml',
    };
  }

  // 4. Cuillères, poignées, doses/scoops
  const spoonMatch = rawSegment.match(
    /(?:(\d+(?:[.,]\d+)?|un\s+demi|une\s+demie?|un|une|demi|demie)\s+)?(?:cuill[èe]res?\s+[àa]\s+(soupe|caf[ée])|poign[ée]es?|scoops?|doses?)\b/i
  );
  if (spoonMatch) {
    const countToken = (spoonMatch[1] ?? '').toLowerCase();
    let count = 1;
    if (/demi/.test(countToken)) count = 0.5;
    else if (countToken && !/^(un|une)$/.test(countToken)) {
      const parsed = parseFloat(countToken.replace(',', '.'));
      if (!Number.isNaN(parsed) && parsed > 0) count = parsed;
    }
    const baseAmt = spoonMatch[2]
      ? spoonMatch[2].toLowerCase().startsWith('caf')
        ? 5
        : 15
      : 30;
    return {
      aliment: cleanAlimentLabel(rawSegment, spoonMatch[0], fallbackName),
      marque,
      quantité: Math.max(1, Math.round(count * baseAmt)),
      unité: isLiquid ? 'ml' : 'g',
    };
  }

  // 5. Fractions et pièces (avec conversion vers poids fixe standard si produit courant)
  const hasTrailingHalf = /^\s*(?:\d+(?:[.,]\d+)?|un|une)\b.*\bet\s+demi(?:e)?\b/i.test(rawSegment);
  const fractionMatch = !hasTrailingHalf
    ? rawSegment.match(
        /\b(1\/2|un\s+demi|une\s+demie?|demi(?:e)?(?![\s-]?(?:[ée]cr[ée]m[ée]|sel|sec))|1\/4|un\s+quart|quart)\b/i
      )
    : null;
  if (fractionMatch) {
    const token = fractionMatch[0].toLowerCase();
    const qty = /quart|1\/4/.test(token) ? 0.25 : 0.5;
    const cleanedFood = cleanAlimentLabel(rawSegment, fractionMatch[0], fallbackName)
      .replace(/^(?:tranches?|parts?|portions?|pots?|pi[èe]ces?)\s+(?:de\s+|d['’])?/i, '')
      .trim();
    if (standardGrams) {
      return {
        aliment: cleanedFood || fallbackName,
        marque,
        quantité: Math.max(1, Math.round(qty * standardGrams)),
        unité: 'g',
      };
    }
    return {
      aliment: cleanedFood || fallbackName,
      marque,
      quantité: qty,
      unité: 'pièce',
    };
  }

  const pieceUnitMatch = rawSegment.match(
    /(?:(\d+(?:[.,]\d+)?|un|une)\s+)(tranches?|parts?|portions?|pots?|pi[èe]ces?|bols?|assiettes?)\b/i
  );
  if (pieceUnitMatch) {
    const rawCount = pieceUnitMatch[1].toLowerCase();
    const baseCount = rawCount === 'un' || rawCount === 'une' ? 1 : parseFloat(rawCount.replace(',', '.'));
    const count = hasTrailingHalf && Number.isInteger(baseCount) ? baseCount + 0.5 : baseCount;
    const safeCount = Number.isNaN(count) ? 1 : Math.round(count * 100) / 100;
    const isBolFromageBlanc =
      pieceUnitMatch[2].toLowerCase().startsWith('bol') && /\bfromage\s+blanc\b/.test(normalized);

    if (isBolFromageBlanc) {
      return {
        aliment: cleanAlimentLabel(rawSegment, pieceUnitMatch[0], fallbackName),
        marque,
        quantité: Math.max(1, Math.round(safeCount * 150)),
        unité: 'g',
      };
    }

    if (standardGrams) {
      return {
        aliment: cleanAlimentLabel(rawSegment, pieceUnitMatch[0], fallbackName),
        marque,
        quantité: Math.max(1, Math.round(safeCount * standardGrams)),
        unité: 'g',
      };
    }

    return {
      aliment: cleanAlimentLabel(rawSegment, pieceUnitMatch[0], fallbackName),
      marque,
      quantité: safeCount,
      unité: 'pièce',
    };
  }

  // Nombre simple sans unité explicite (ex : "2 petits-suisses", "2 œufs", "un yaourt", "poulet 150")
  const leadingNumberOrArticle = rawSegment.match(/^\s*(\d+(?:[.,]\d+)?|un|une)\b/i);
  if (leadingNumberOrArticle) {
    const token = leadingNumberOrArticle[1].toLowerCase();
    const numVal = token === 'un' || token === 'une' ? 1 : parseFloat(token.replace(',', '.'));
    const finalNum = hasTrailingHalf && Number.isInteger(numVal) ? numVal + 0.5 : numVal;

    if (finalNum > 0 && finalNum <= 12) {
      const cleanedLabel = cleanAlimentLabel(rawSegment, leadingNumberOrArticle[0], fallbackName);
      if (standardGrams) {
        return {
          aliment: cleanedLabel,
          marque,
          quantité: Math.max(1, Math.round(finalNum * standardGrams)),
          unité: 'g',
        };
      }
      return {
        aliment: cleanedLabel,
        marque,
        quantité: Math.round(finalNum * 100) / 100,
        unité: 'pièce',
      };
    }
    if (finalNum > 12 && finalNum <= 2000) {
      return {
        aliment: cleanAlimentLabel(rawSegment, leadingNumberOrArticle[0], fallbackName),
        marque,
        quantité: Math.round(finalNum),
        unité: isLiquid ? 'ml' : 'g',
      };
    }
  }

  const bareNumberMatch = rawSegment.match(/\b(\d+(?:[.,]\d+)?)\b/);
  if (bareNumberMatch) {
    const numVal = parseFloat(bareNumberMatch[1].replace(',', '.'));
    if (numVal > 12 && numVal <= 2000) {
      return {
        aliment: cleanAlimentLabel(rawSegment, bareNumberMatch[0], fallbackName),
        marque,
        quantité: Math.round(numVal),
        unité: isLiquid ? 'ml' : 'g',
      };
    }
    if (numVal > 0 && numVal <= 12) {
      const cleanedLabel = cleanAlimentLabel(rawSegment, bareNumberMatch[0], fallbackName);
      if (standardGrams) {
        return {
          aliment: cleanedLabel,
          marque,
          quantité: Math.max(1, Math.round(numVal * standardGrams)),
          unité: 'g',
        };
      }
      return {
        aliment: cleanedLabel,
        marque,
        quantité: Math.round(numVal * 100) / 100,
        unité: 'pièce',
      };
    }
  }

  // 6. Repli sans quantité explicite
  const cleanedDefault = cleanAlimentLabel(rawSegment, '', fallbackName);
  if (standardGrams) {
    return {
      aliment: cleanedDefault,
      marque,
      quantité: standardGrams,
      unité: 'g',
    };
  }

  if (preferPiece) {
    return {
      aliment: cleanedDefault,
      marque,
      quantité: 1,
      unité: 'pièce',
    };
  }

  if (/\b(grand|grande|gros|grosse)\b/.test(normalized)) {
    return {
      aliment: cleanedDefault,
      marque,
      quantité: Math.round(defaultGrams * 1.35),
      unité: isLiquid ? 'ml' : 'g',
    };
  }

  return {
    aliment: cleanedDefault,
    marque,
    quantité: defaultGrams,
    unité: isLiquid ? 'ml' : 'g',
  };
}

/**
 * Nettoie et valide le JSON pur produit selon le schéma strict à 4 clés :
 * Array<{ aliment: string; marque: string; quantité: number; unité: 'g' | 'ml' | 'pièce' }>
 */
export function parseStrictNutritionJson(rawOutput: string): ExtractedNutritionItem[] {
  let trimmed = rawOutput.trim();
  if (!trimmed) {
    throw new Error('Réponse JSON vide.');
  }

  trimmed = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const firstBracket = trimmed.indexOf('[');
    const lastBracket = trimmed.lastIndexOf(']');
    if (firstBracket === -1 || lastBracket <= firstBracket) {
      throw new Error('Aucun tableau JSON valide trouvé dans la réponse.');
    }
    parsed = JSON.parse(trimmed.slice(firstBracket, lastBracket + 1));
  }

  if (!Array.isArray(parsed)) {
    throw new Error('Le JSON extrait doit être une liste.');
  }

  const normalizedItems: ExtractedNutritionItem[] = [];
  for (const row of parsed) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const rawAliment = typeof record.aliment === 'string' ? record.aliment.trim() : '';
    if (!rawAliment) continue;

    const normalizedAliment = normalizePhoneticFruits(rawAliment)
      .replace(/\bpetits?[\s-]+suisses?\b/gi, 'petit-suisse')
      .trim();

    const rawMarque = typeof record.marque === 'string' ? record.marque.trim() : '';
    const marque = isMeaningfulBrand(rawMarque) ? rawMarque : '';

    const rawQty = record['quantité'] ?? record.quantite;
    let qty =
      typeof rawQty === 'number'
        ? rawQty
        : typeof rawQty === 'string'
        ? parseFloat(rawQty.replace(',', '.'))
        : NaN;

    if (!Number.isFinite(qty) || qty <= 0) {
      qty = 1;
    }

    const rawUnit = String(record['unité'] ?? record.unite ?? 'g')
      .trim()
      .toLowerCase();

    let unit: NutritionUnit = 'g';
    if (rawUnit === 'kg' || rawUnit.startsWith('kilo')) {
      qty *= 1000;
      unit = 'g';
    } else if (rawUnit === 'g' || rawUnit === 'gr' || rawUnit.startsWith('gramme')) {
      unit = 'g';
    } else if (rawUnit === 'l' || rawUnit === 'litre' || rawUnit === 'litres') {
      qty *= 1000;
      unit = 'ml';
    } else if (rawUnit === 'cl' || rawUnit.startsWith('centilitre')) {
      qty *= 10;
      unit = 'ml';
    } else if (rawUnit === 'ml' || rawUnit.startsWith('millilitre')) {
      unit = 'ml';
    } else if (
      rawUnit === 'pièce' ||
      rawUnit === 'pièces' ||
      rawUnit === 'piece' ||
      rawUnit === 'pieces' ||
      rawUnit === 'unité' ||
      rawUnit === 'unite' ||
      rawUnit === 'unites' ||
      rawUnit === 'portion' ||
      rawUnit === 'portions' ||
      rawUnit === 'tranche' ||
      rawUnit === 'tranches' ||
      rawUnit === 'part' ||
      rawUnit === 'parts'
    ) {
      unit = 'pièce';
    }

    // Application du poids fixe standardisé pour les produits courants emballés en 'pièce'
    if (unit === 'pièce') {
      const combinedNorm = normalizeText(`${normalizedAliment} ${marque}`).replace(/['’]/g, ' ');
      if (PACKAGED_PIECE_TO_GRAMS_PATTERN.test(combinedNorm)) {
        const stdGrams = getStandardProductWeightGrams(`${normalizedAliment} ${marque}`);
        if (stdGrams) {
          qty = Math.max(1, Math.round(qty * stdGrams));
          unit = 'g';
        }
      }
    }

    normalizedItems.push({
      aliment: normalizedAliment,
      marque,
      quantité: Math.round(qty * 100) / 100,
      unité: unit,
    });
  }

  return normalizedItems;
}

export function formatStrictNutritionJson(items: ExtractedNutritionItem[]): string {
  const strict = items.map((item) => ({
    aliment: item.aliment,
    marque: item.marque ?? '',
    quantité: item.quantité,
    unité: item.unité,
  }));
  return JSON.stringify(strict, null, 2);
}

/**
 * Extracteur local hors-ligne respectant les 4 règles d'or (format 4 clés, poids fixes, marque, fruits)
 */
export function extractNutritionItemsLocally(
  description: string,
  allFoods: FoodItem[]
): ExtractedNutritionItem[] {
  const preCleaned = description
    .trim()
    .replace(/’/g, "'")
    .replace(
      /^(?:(?:bonjour|salut|alors|ce matin|ce midi|ce soir|au petit[- ]d[ée]jeuner|au petit[- ]d[ée]j|au d[ée]jeuner|au d[îi]ner|en collation|pour mon repas|j[' ]ai mang[ée]|j[' ]ai pris|j[' ]ai bu|je prends|je mange|je bois)\s+)+/i,
      ''
    )
    .trim();

  if (!preCleaned) return [];

  const speechRepaired = stripLeadingVoiceHedges(repairFrenchNutritionSpeech(preCleaned));
  const fruitNormalized = normalizePhoneticFruits(speechRepaired);
  const segments = splitMealSegments(fruitNormalized);
  const extracted: ExtractedNutritionItem[] = [];

  for (const rawSegment of segments) {
    const segment = stripLeadingVoiceHedges(rawSegment);
    if (!segment) continue;
    const { marque, segmentForFood, scannedMatchedFood } = extractBrandFromSegment(segment, allFoods);
    const norm = normalizeText(segmentForFood).replace(/['’]/g, ' ');
    const match = findBestFoodMatch(norm, allFoods, marque || undefined) ?? (
      scannedMatchedFood
        ? {
            food: scannedMatchedFood,
            unitGrams: scannedMatchedFood.defaultGrams,
            confidence: 'exact' as const,
            isLiquid: /\bml\b|\bcl\b/.test(normalizeText(scannedMatchedFood.portionLabel)),
            isOil: false,
            preferPiece: false,
            isCatalogDefault: false,
          }
        : null
    );
    const item = extractUnitAndAlimentFromSegment(segmentForFood, marque, match);
    extracted.push({
      aliment: item.aliment,
      marque: item.marque,
      quantité: item.quantité,
      unité: item.unité,
    });
  }

  if (extracted.length === 0) {
    const { marque, segmentForFood } = extractBrandFromSegment(fruitNormalized, allFoods);
    const norm = normalizeText(segmentForFood).replace(/['’]/g, ' ');
    const match = findBestFoodMatch(norm, allFoods, marque || undefined);
    const item = extractUnitAndAlimentFromSegment(segmentForFood, marque, match);
    extracted.push({
      aliment: item.aliment,
      marque: item.marque,
      quantité: item.quantité,
      unité: item.unité,
    });
  }

  return extracted;
}

/**
 * Convertit la liste JSON stricte { aliment, marque, quantité, unité } en ingrédients chiffrés pour le journal
 */
export function resolveExtractedItemsToIngredients(
  items: ExtractedNutritionItem[],
  allFoods: FoodItem[]
): AiParsedIngredient[] {
  const results: AiParsedIngredient[] = [];
  const usedSignatures = new Set<string>();

  items.forEach((item, index) => {
    const normalizedAliment = normalizePhoneticFruits(item.aliment);
    const norm = normalizeText(normalizedAliment).replace(/['’]/g, ' ');
    const marqueClean = isMeaningfulBrand(item.marque) ? item.marque.trim() : '';
    const match = findBestFoodMatch(norm, allFoods, marqueClean || undefined);

    const signature = `${match?.food.id ?? norm}|${normalizeText(marqueClean)}|${item.quantité}|${item.unité}`;
    if (usedSignatures.has(signature)) return;
    usedSignatures.add(signature);

    let food: FoodItem;
    if (match?.food) {
      if (marqueClean) {
        const matchedBrandNorm = normalizeText(match.food.brand ?? '');
        const desiredBrandNorm = normalizeText(marqueClean);
        if (matchedBrandNorm === desiredBrandNorm && (match.food.barcode || match.food.isCustom)) {
          food = match.food;
        } else {
          const brandSlug = normalizeText(marqueClean).replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'brand';
          food = {
            ...match.food,
            id: `branded_${match.food.id}_${brandSlug}`,
            brand: marqueClean,
          };
        }
      } else if (match.isCatalogDefault) {
        // Ne pas injecter de marque d'exemple de la base locale si aucune marque n'a été mentionnée/scannée
        food = {
          ...match.food,
          brand: undefined,
        };
      } else {
        food = match.food;
      }
    } else {
      food = {
        id: `ai-custom-${index}-${normalizeText(normalizedAliment).replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'food'}`,
        name: normalizedAliment.charAt(0).toUpperCase() + normalizedAliment.slice(1).slice(0, 48),
        brand: marqueClean || undefined,
        emoji: '🍽️',
        category: 'Plats français',
        caloriesPer100g: 155,
        carbsPer100g: 16,
        proteinPer100g: 10,
        fatPer100g: 5.5,
        defaultGrams: getStandardProductWeightGrams(`${normalizedAliment} ${marqueClean}`) ?? 150,
        portionLabel: '1 portion estimée (150 g)',
      };
    }

    const unitGrams = match?.standardPortionGrams ?? match?.unitGrams ?? food.defaultGrams;
    const isOil = match?.isOil ?? false;

    let grams = 150;
    if (item.unité === 'g') {
      grams = Math.max(1, Math.round(item.quantité));
    } else if (item.unité === 'ml') {
      grams = Math.max(1, Math.round(item.quantité * (isOil ? 0.92 : 1)));
    } else {
      grams = Math.max(5, Math.round(item.quantité * unitGrams));
    }

    const rawText = `${item.quantité} ${item.unité} ${normalizedAliment}${marqueClean ? ` (${marqueClean})` : ''}`.trim();

    results.push({
      id: `voice_${index}_${food.id}`,
      food,
      grams,
      rawText,
      confidence: match?.confidence ?? 'estimated',
      extracted: {
        aliment: normalizedAliment,
        marque: marqueClean,
        quantité: item.quantité,
        unité: item.unité,
      },
    });
  });

  return results;
}

export function parseFrenchMealDescription(
  description: string,
  allFoods: FoodItem[]
): AiParsedIngredient[] {
  const extracted = extractNutritionItemsLocally(description, allFoods);
  return resolveExtractedItemsToIngredients(extracted, allFoods);
}
