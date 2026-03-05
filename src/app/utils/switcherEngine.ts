// Qwerty Switcher Engine — keyboard layout detection & switching
// Dictionary + bigram + morphology based analysis
// Base dictionaries: ~25 000 explicit entries
// Morphological expander generates ~60 000+ inflected forms → total 80 000–100 000 words

import { englishCoreWords } from './dictionaries/englishCore';
import { englishExtendedWords } from './dictionaries/englishExtended';
import { russianCoreWords } from './dictionaries/russianCore';
import { russianExtendedWords } from './dictionaries/russianExtended';
import { russianSlangWords } from './dictionaries/russianSlang';
import { russianJargonWords } from './dictionaries/russianJargon';
import { russianProfanityWords } from './dictionaries/russianProfanity';
import { isExcluded, looksLikeCaptcha, getWordConfidenceAdjustment, getUserBigramLang } from './learningProfile';

// Character maps: QWERTY → ЙЦУКЕН and vice versa
const enToRu: Record<string, string> = {
  'q': 'й', 'w': 'ц', 'e': 'у', 'r': 'к', 't': 'е', 'y': 'н', 'u': 'г',
  'i': 'ш', 'o': 'щ', 'p': 'з', '[': 'х', ']': 'ъ', 'a': 'ф', 's': 'ы',
  'd': 'в', 'f': 'а', 'g': 'п', 'h': 'р', 'j': 'о', 'k': 'л', 'l': 'д',
  ';': 'ж', "'": 'э', 'z': 'я', 'x': 'ч', 'c': 'с', 'v': 'м', 'b': 'и',
  'n': 'т', 'm': 'ь', ',': 'б', '.': 'ю', '/': '.',
  'Q': 'Й', 'W': 'Ц', 'E': 'У', 'R': 'К', 'T': 'Е', 'Y': 'Н', 'U': 'Г',
  'I': 'Ш', 'O': 'Щ', 'P': 'З', '{': 'Х', '}': 'Ъ', 'A': 'Ф', 'S': 'Ы',
  'D': 'В', 'F': 'А', 'G': 'П', 'H': 'Р', 'J': 'О', 'K': 'Л', 'L': 'Д',
  ':': 'Ж', '"': 'Э', 'Z': 'Я', 'X': 'Ч', 'C': 'С', 'V': 'М', 'B': 'И',
  'N': 'Т', 'M': 'Ь', '<': 'Б', '>': 'Ю', '?': ',',
  '`': 'ё', '~': 'Ё',
};

const ruToEn: Record<string, string> = {};
for (const [en, ru] of Object.entries(enToRu)) {
  ruToEn[ru] = en;
}

// Build English dictionary
const englishWords = new Set<string>();
for (const word of englishCoreWords) englishWords.add(word);
for (const word of englishExtendedWords) englishWords.add(word);

// Build Russian dictionary
const russianWords = new Set<string>();
for (const word of russianCoreWords) russianWords.add(word);
for (const word of russianExtendedWords) russianWords.add(word);
for (const word of russianSlangWords) russianWords.add(word);
for (const word of russianJargonWords) russianWords.add(word);
for (const word of russianProfanityWords) russianWords.add(word);

// ============================================================
// Morphological form generator — expands base dictionaries
// by generating inflected forms using Russian & English
// morphological rules. Runs lazily on first analysis call.
// ============================================================

let morphExpanded = false;

function expandMorphology() {
  if (morphExpanded) return;
  morphExpanded = true;

  const baseRu = Array.from(russianWords);
  const baseEn = Array.from(englishWords);

  // --- Consonant alternation map for Russian verbs ---
  // When conjugating, the final consonant of the stem can change
  const consonantAlternations: Record<string, string> = {
    'г': 'ж', 'к': 'ч', 'х': 'ш',
    'с': 'ш', 'з': 'ж', 'т': 'ч',
    'д': 'ж', 'б': 'бл', 'п': 'пл',
    'в': 'вл', 'ф': 'фл', 'м': 'мл',
    'ст': 'щ', 'ск': 'щ',
  };

  // Generate forms with consonant alternations for -ить verbs
  function addAlternatedForms(stem: string): void {
    // Check 2-char alternations first (ст→щ, ск→щ)
    const lastTwo = stem.slice(-2);
    const lastOne = stem.slice(-1);
    let altStem = '';

    if (consonantAlternations[lastTwo]) {
      altStem = stem.slice(0, -2) + consonantAlternations[lastTwo];
    } else if (consonantAlternations[lastOne]) {
      altStem = stem.slice(0, -1) + consonantAlternations[lastOne];
    }

    if (altStem && altStem.length >= 2) {
      // 1st person singular and related forms use alternated stem
      const forms = [
        altStem + 'у', altStem + 'ю',           // я хожу, я пишу
        altStem + 'ение', altStem + 'ения',      // хождение, вождение
        altStem + 'ённый', altStem + 'ённая', altStem + 'ённое',
        altStem + 'енный', altStem + 'енная', altStem + 'енное',
      ];
      for (const f of forms) russianWords.add(f);
    }
  }

  // --- Common irregular Russian verb forms ---
  const irregularVerbs: string[][] = [
    // быть (to be)
    ['есть', 'был', 'была', 'было', 'были', 'буду', 'будешь', 'будет', 'будем', 'будете', 'будут', 'будь', 'будьте', 'бывший', 'бывшая', 'бывшее', 'бывшие', 'бывает', 'бывают', 'бывал', 'бывала', 'бывали'],
    // идти / ходить (to go)
    ['идти', 'иду', 'идёшь', 'идёт', 'идём', 'идёте', 'идут', 'шёл', 'шла', 'шло', 'шли', 'иди', 'идите', 'идущий', 'идущая', 'идущее', 'идущие', 'шедший', 'шедшая', 'шедшее', 'шедшие'],
    ['ходить', 'хожу', 'ходишь', 'ходит', 'ходим', 'ходите', 'ходят', 'ходил', 'ходила', 'ходило', 'ходили', 'ходи', 'ходите'],
    // есть / кушать (to eat)
    ['есть', 'ем', 'ешь', 'ест', 'едим', 'едите', 'едят', 'ел', 'ела', 'ело', 'ели', 'ешь', 'ешьте', 'евший', 'евшая', 'евшее', 'едящий', 'еда', 'еды', 'еде', 'еду', 'едой'],
    // дать / давать (to give)
    ['дать', 'дам', 'дашь', 'даст', 'дадим', 'дадите', 'дадут', 'дал', 'дала', 'дало', 'дали', 'дай', 'дайте', 'данный', 'данная', 'данное', 'данные'],
    // хотеть (to want)
    ['хотеть', 'хочу', 'хочешь', 'хочет', 'хотим', 'хотите', 'хотят', 'хотел', 'хотела', 'хотело', 'хотели', 'хотя', 'хотящий'],
    // мочь (can)
    ['мочь', 'могу', 'можешь', 'может', 'можем', 'можете', 'могут', 'мог', 'могла', 'могло', 'могли', 'могущий'],
    // знать (to know) - with alternation
    ['знать', 'знаю', 'знаешь', 'знает', 'знаем', 'знаете', 'знают', 'знал', 'знала', 'знало', 'знали', 'знай', 'знайте', 'знающий', 'знающая', 'знающее'],
    // жить (to live)
    ['жить', 'живу', 'живёшь', 'живёт', 'живём', 'живёте', 'живут', 'жил', 'жила', 'жило', 'жили', 'живи', 'живите', 'живущий', 'живущая', 'живущее', 'живущие'],
    // видеть (to see)
    ['видеть', 'вижу', 'видишь', 'видит', 'видим', 'видите', 'видят', 'видел', 'видела', 'видело', 'видели', 'видевший', 'видящий', 'виден', 'видна', 'видно', 'видны'],
    // писать (to write)
    ['писать', 'пишу', 'пишешь', 'пишет', 'пишем', 'пишете', 'пишут', 'писал', 'писала', 'писало', 'писали', 'пиши', 'пишите', 'пишущий', 'писавший', 'написать', 'написал', 'написала', 'написали', 'напишу', 'напишешь', 'напишет'],
    // сказать / говорить (to say)
    ['сказать', 'скажу', 'скажешь', 'скажет', 'скажем', 'скажете', 'скажут', 'сказал', 'сказала', 'сказало', 'сказали', 'скажи', 'скажите', 'сказанный', 'сказавший'],
    ['говорить', 'говорю', 'говоришь', 'говорит', 'говорим', 'говорите', 'говорят', 'говорил', 'говорила', 'говорило', 'говорили', 'говори', 'говорите', 'говорящий', 'говоривший'],
    // искать (to search) — ск→щ
    ['искать', 'ищу', 'ищешь', 'ищет', 'ищем', 'ищете', 'ищут', 'искал', 'искала', 'искало', 'искали', 'ищи', 'ищите', 'ищущий', 'искавший'],
    // брать (to take)
    ['брать', 'беру', 'берёшь', 'берёт', 'берём', 'берёте', 'берут', 'брал', 'брала', 'брало', 'брали', 'бери', 'берите', 'берущий', 'бравший'],
    // пить (to drink)
    ['пить', 'пью', 'пьёшь', 'пьёт', 'пьём', 'пьёте', 'пьют', 'пил', 'пила', 'пило', 'пили', 'пей', 'пейте', 'пьющий', 'пивший'],
    // лечь / лежать / ложиться
    ['лечь', 'лягу', 'ляжешь', 'ляжет', 'ляжем', 'ляжете', 'лягут', 'лёг', 'легла', 'легло', 'легли', 'ляг', 'лягте'],
    ['лежать', 'лежу', 'лежишь', 'лежит', 'лежим', 'лежите', 'лежат', 'лежал', 'лежала', 'лежало', 'лежали', 'лежащий'],
    // стать / становиться
    ['стать', 'стану', 'станешь', 'станет', 'станем', 'станете', 'станут', 'стал', 'стала', 'стало', 'стали', 'стань', 'станьте', 'ставший'],
    // бежать (to run)
    ['бежать', 'бегу', 'бежишь', 'бежит', 'бежим', 'бежите', 'бегут', 'бежал', 'бежала', 'бежало', 'бежали', 'беги', 'бегите', 'бегущий', 'бежавший'],
    // ехать (to ride/drive)
    ['ехать', 'еду', 'едешь', 'едет', 'едем', 'едете', 'едут', 'ехал', 'ехала', 'ехало', 'ехали', 'езжай', 'езжайте', 'едущий', 'ехавший'],
    // петь (to sing)
    ['петь', 'пою', 'поёшь', 'поёт', 'поём', 'поёте', 'поют', 'пел', 'пела', 'пело', 'пели', 'пой', 'пойте', 'поющий', 'певший'],
    // плакать — к→ч
    ['плакать', 'плачу', 'плачешь', 'плачет', 'плачем', 'плачете', 'плачут', 'плакал', 'плакала', 'плакало', 'плакали', 'плачь', 'плачьте', 'плачущий'],
    // резать — з→ж
    ['резать', 'режу', 'режешь', 'режет', 'режем', 'режете', 'режут', 'резал', 'резала', 'резало', 'резали', 'режь', 'режьте', 'режущий'],
    // водить — д→ж
    ['водить', 'вожу', 'водишь', 'водит', 'водим', 'водите', 'водят', 'водил', 'водила', 'водило', 'водили', 'води', 'водите', 'водящий', 'вождение'],
    // носить — с→ш
    ['носить', 'ношу', 'носишь', 'носит', 'носим', 'носите', 'носят', 'носил', 'носила', 'носило', 'носили', 'носи', 'носите', 'носящий', 'ношение'],
    // любить — б→бл
    ['любить', 'люблю', 'любишь', 'любит', 'любим', 'любите', 'любят', 'любил', 'любила', 'любило', 'любили', 'люби', 'любите', 'любящий', 'любивший', 'любимый', 'любимая', 'любимое', 'любимые'],
    // купить — п→пл
    ['купить', 'куплю', 'купишь', 'купит', 'купим', 'купите', 'купят', 'купил', 'купила', 'купило', 'купили', 'купи', 'купите', 'купивший', 'купленный'],
    // ловить — в→вл
    ['ловить', 'ловлю', 'ловишь', 'ловит', 'ловим', 'ловите', 'ловят', 'ловил', 'ловила', 'ловило', 'ловили', 'лови', 'ловите', 'ловящий'],
    // простить — ст→щ
    ['простить', 'прощу', 'простишь', 'простит', 'простим', 'простите', 'простят', 'простил', 'простила', 'простило', 'простили', 'прости', 'простите', 'простивший', 'прощённый', 'прощение'],
    // пустить — ст→щ
    ['пустить', 'пущу', 'пустишь', 'пустит', 'пустим', 'пустите', 'пустят', 'пустил', 'пустила', 'пустило', 'пустили', 'пусти', 'пустите', 'пустивший', 'пущенный'],
    // ответить — т→ч
    ['ответить', 'отвечу', 'ответишь', 'ответит', 'ответим', 'ответите', 'ответят', 'ответил', 'ответила', 'ответило', 'ответили', 'ответь', 'ответьте', 'ответивший'],
    // возить — з→ж
    ['возить', 'вожу', 'возишь', 'возит', 'возим', 'возите', 'возят', 'возил', 'возила', 'возило', 'возили', 'в��зи', 'возите', 'возящий'],
    // платить — т→ч
    ['платить', 'плачу', 'платишь', 'платит', 'платим', 'платите', 'платят', 'платил', 'платила', 'платило', 'платили', 'плати', 'платите', 'платящий', 'плативший'],
    // встретить — т→ч
    ['встретить', 'встречу', 'встретишь', 'встретит', 'встретим', 'встретите', 'встретят', 'встретил', 'встретила', 'встретило', 'встретили', 'встреть', 'встретьте'],
    // учить
    ['учить', 'учу', 'учишь', 'учит', 'учим', 'учите', 'учат', 'учил', 'учила', 'учило', 'учили', 'учи', 'учите', 'учащий', 'учивший', 'ученик', 'ученица', 'ученики', 'учёный', 'учёная', 'учёные'],
    // спать
    ['спать', 'сплю', 'спишь', 'спит', 'спим', 'спите', 'спят', 'спал', 'спала', 'спало', 'спали', 'спи', 'спите', 'спящий', 'спавший'],
    // стоять
    ['стоять', 'стою', 'стоишь', 'стоит', 'стоим', 'стоите', 'стоят', 'стоял', 'стояла', 'стояло', 'стояли', 'стой', 'стойте', 'стоящий', 'стоявший'],
    // сидеть
    ['сидеть', 'сижу', 'сидишь', 'сидит', 'сидим', 'сидите', 'сидят', 'сидел', 'сидела', 'сидело', 'сидели', 'сиди', 'сидите', 'сидящий', 'сидевший'],
    // лететь
    ['лететь', 'лечу', 'летишь', 'летит', 'летим', 'летите', 'летят', 'летел', 'летела', 'летело', 'летели', 'лети', 'летите', 'летящий', 'летевший'],
    // слышать
    ['слышать', 'слышу', 'слышишь', 'слышит', 'слышим', 'слышите', 'слышат', 'слышал', 'слышала', 'слышало', 'слышали', 'слышь', 'слышьте', 'слышащий', 'слышавший'],
    // держать
    ['держать', 'держу', 'держишь', 'держит', 'держим', 'держите', 'держат', 'держал', 'держала', 'держало', 'держали', 'держи', 'держите', 'держащий', 'державший'],
    // взять
    ['взять', 'возьму', 'возьмёшь', 'возьмёт', 'возьмём', 'возьмёте', 'возьмут', 'взял', 'взяла', 'взяло', 'взяли', 'возьми', 'возьмите', 'взявший', 'взятый', 'взятая', 'взятое'],
    // понять
    ['понять', 'пойму', 'поймёшь', 'поймёт', 'поймём', 'поймёте', 'поймут', 'понял', 'поняла', 'поняло', 'поняли', 'пойми', 'поймите', 'понявший', 'понятый', 'понятная', 'понятное', 'понятие'],
    // начать
    ['начать', 'начну', 'начнёшь', 'начнёт', 'начнём', 'начнёте', 'начнут', 'начал', 'начала', 'начало', 'начали', 'начни', 'начните', 'начавший', 'начатый'],
  ];

  for (const forms of irregularVerbs) {
    for (const f of forms) {
      russianWords.add(f);
    }
  }

  // --- Russian morphological expansion ---
  for (const w of baseRu) {
    if (w.length < 3) continue;

    // Verb paradigms (infinitives)
    if (w.endsWith('ать')) {
      const stem = w.slice(0, -3);
      if (stem.length >= 2) {
        const forms = [
          stem + 'аю', stem + 'аешь', stem + 'ает',
          stem + 'аем', stem + 'аете', stem + 'ают',
          stem + 'ал', stem + 'ала', stem + 'ало', stem + 'али',
          stem + 'ай', stem + 'айте',
          stem + 'ая', stem + 'ающий', stem + 'ающая', stem + 'ающее', stem + 'ающие',
          stem + 'авший', stem + 'авшая', stem + 'авшее', stem + 'авшие',
          stem + 'анный', stem + 'анная', stem + 'анное', stem + 'анные',
          stem + 'ание', stem + 'ания', stem + 'анию', stem + 'анием', stem + 'ании',
          stem + 'ка',
        ];
        for (const f of forms) russianWords.add(f);
      }
    }
    if (w.endsWith('ять')) {
      const stem = w.slice(0, -3);
      if (stem.length >= 2) {
        const forms = [
          stem + 'яю', stem + 'яешь', stem + 'яет',
          stem + 'яем', stem + 'яете', stem + 'яют',
          stem + 'ял', stem + 'яла', stem + 'яло', stem + 'яли',
          stem + 'яй', stem + 'яйте',
          stem + 'яя', stem + 'яющий', stem + 'яющая', stem + 'яющее', stem + 'яющие',
        ];
        for (const f of forms) russianWords.add(f);
      }
    }
    if (w.endsWith('ить')) {
      const stem = w.slice(0, -3);
      if (stem.length >= 2) {
        const forms = [
          stem + 'лю', stem + 'ишь', stem + 'ит',
          stem + 'им', stem + 'ите', stem + 'ят',
          stem + 'ил', stem + 'ила', stem + 'ило', stem + 'или',
          stem + 'и', stem + 'ите',
          stem + 'ящий', stem + 'ящая', stem + 'ящее', stem + 'ящие',
          stem + 'ивший', stem + 'ившая', stem + 'ившее', stem + 'ившие',
          stem + 'енный', stem + 'енная', stem + 'енное', stem + 'енные',
          stem + 'ение', stem + 'ения', stem + 'ению', stem + 'ением', stem + 'ении',
          stem + 'итель', stem + 'ительница',
        ];
        for (const f of forms) russianWords.add(f);
        // Apply consonant alternations for 1st person singular
        addAlternatedForms(stem);
      }
    }
    if (w.endsWith('еть')) {
      const stem = w.slice(0, -3);
      if (stem.length >= 2) {
        const forms = [
          stem + 'ею', stem + 'еешь', stem + 'еет',
          stem + 'еем', stem + 'еете', stem + 'еют',
          stem + 'ел', stem + 'ела', stem + 'ело', stem + 'ели',
          stem + 'ей', stem + 'ейте',
        ];
        for (const f of forms) russianWords.add(f);
      }
    }
    if (w.endsWith('овать')) {
      const stem = w.slice(0, -5);
      if (stem.length >= 2) {
        const forms = [
          stem + 'ую', stem + 'уешь', stem + 'ует',
          stem + 'уем', stem + 'уете', stem + 'уют',
          stem + 'овал', stem + 'овала', stem + 'овало', stem + 'овали',
          stem + 'уй', stem + 'уйте',
          stem + 'ующий', stem + 'ующая', stem + 'ующее', stem + 'ующие',
          stem + 'ованный', stem + 'ованная', stem + 'ованное', stem + 'ованные',
          stem + 'ование', stem + 'ования',
        ];
        for (const f of forms) russianWords.add(f);
      }
    }
    if (w.endsWith('ывать') || w.endsWith('ивать')) {
      const stem = w.slice(0, -5);
      const vowel = w[w.length - 5] === 'ы' ? 'ы' : 'и';
      if (stem.length >= 2) {
        const forms = [
          stem + vowel + 'ваю', stem + vowel + 'ваешь', stem + vowel + 'вает',
          stem + vowel + 'ваем', stem + vowel + 'ваете', stem + vowel + 'вают',
          stem + vowel + 'вал', stem + vowel + 'вала', stem + vowel + 'вали',
          stem + vowel + 'вай', stem + vowel + 'вайте',
          stem + vowel + 'вающий', stem + vowel + 'вающая',
          stem + vowel + 'вание', stem + vowel + 'вания',
        ];
        for (const f of forms) russianWords.add(f);
      }
    }

    // Noun declensions
    if (w.endsWith('а') && !w.endsWith('ать') && !w.endsWith('ла') && w.length >= 4) {
      const stem = w.slice(0, -1);
      const forms = [
        stem + 'ы', stem + 'е', stem + 'у', stem + 'ой', stem + 'ою',
        stem + '', stem + 'ам', stem + 'ами', stem + 'ах',
      ];
      for (const f of forms) if (f.length >= 3) russianWords.add(f);
    }
    if (w.endsWith('я') && !w.endsWith('ять') && w.length >= 4) {
      const stem = w.slice(0, -1);
      const forms = [
        stem + 'и', stem + 'е', stem + 'ю', stem + 'ей', stem + 'ею',
        stem + 'ь', stem + 'ям', stem + 'ями', stem + 'ях',
      ];
      for (const f of forms) if (f.length >= 3) russianWords.add(f);
    }
    if (w.endsWith('о') && w.length >= 4) {
      const stem = w.slice(0, -1);
      const forms = [
        stem + 'а', stem + 'у', stem + 'ом', stem + 'е',
        stem + 'а', stem + 'ов', stem + 'ам', stem + 'ами', stem + 'ах',
      ];
      for (const f of forms) if (f.length >= 3) russianWords.add(f);
    }
    if (w.endsWith('е') && !w.endsWith('еть') && w.length >= 4) {
      const stem = w.slice(0, -1);
      const forms = [
        stem + 'я', stem + 'ю', stem + 'ем', stem + 'е',
        stem + 'я', stem + 'ей', stem + 'ям', stem + 'ями', stem + 'ях',
      ];
      for (const f of forms) if (f.length >= 3) russianWords.add(f);
    }
    // Masculine nouns ending in consonant
    const lastChar = w[w.length - 1];
    if (/[бвгджзклмнпрстфхцчшщ]/.test(lastChar) && w.length >= 3 && !w.endsWith('ть')) {
      const forms = [
        w + 'а', w + 'у', w + 'ом', w + 'е',
        w + 'ы', w + 'ов', w + 'ам', w + 'ами', w + 'ах',
      ];
      for (const f of forms) russianWords.add(f);
    }
    // Masculine -ь nouns
    if (w.endsWith('ь') && w.length >= 4 && !w.endsWith('ть') && !w.endsWith('ться')) {
      const stem = w.slice(0, -1);
      const forms = [
        stem + 'я', stem + 'ю', stem + 'ём', stem + 'ем', stem + 'е',
        stem + 'и', stem + 'ей', stem + 'ям', stem + 'ями', stem + 'ях',
      ];
      for (const f of forms) russianWords.add(f);
    }

    // Adjective paradigms
    if (w.endsWith('ый') && w.length >= 5) {
      const stem = w.slice(0, -2);
      const forms = [
        stem + 'ая', stem + 'ое', stem + 'ые',
        stem + 'ого', stem + 'ой', stem + 'ому', stem + 'ым',
        stem + 'ую', stem + 'ых', stem + 'ыми',
        stem + 'о', stem + 'ее', stem + 'ейший', stem + 'ейшая', stem + 'ейшее', stem + 'ейшие',
      ];
      for (const f of forms) russianWords.add(f);
    }
    if (w.endsWith('ий') && w.length >= 5 && !w.endsWith('ший')) {
      const stem = w.slice(0, -2);
      const forms = [
        stem + 'яя', stem + 'ее', stem + 'ие',
        stem + 'его', stem + 'ей', stem + 'ему', stem + 'им',
        stem + 'юю', stem + 'их', stem + 'ими',
      ];
      for (const f of forms) russianWords.add(f);
    }
    if (w.endsWith('ой') && w.length >= 5 && /[а-я]/.test(w[w.length - 3])) {
      const stem = w.slice(0, -2);
      const forms = [
        stem + 'ая', stem + 'ое', stem + 'ые',
        stem + 'ого', stem + 'ой', stem + 'ому', stem + 'ым',
        stem + 'ую', stem + 'ых', stem + 'ыми',
      ];
      for (const f of forms) russianWords.add(f);
    }

    // -ность / -ость abstract nouns
    if (w.endsWith('ость') || w.endsWith('ность')) {
      const forms = [
        w.slice(0, -1) + 'и', w.slice(0, -1) + 'ью', w.slice(0, -1) + 'ей',
        w.slice(0, -1) + 'ям', w.slice(0, -1) + 'ями', w.slice(0, -1) + 'ях',
      ];
      for (const f of forms) russianWords.add(f);
    }

    // -ение / -ание nouns
    if (w.endsWith('ение') || w.endsWith('ание')) {
      const stem = w.slice(0, -1);
      const forms = [
        stem + 'я', stem + 'ю', stem + 'ем', stem + 'и',
        stem + 'ий', stem + 'ям', stem + 'ями', stem + 'ях',
      ];
      for (const f of forms) russianWords.add(f);
    }

    // Reflexive verbs (-ться / -ся)
    if (w.endsWith('ться') && w.length >= 6) {
      const base = w.slice(0, -2); // remove ся
      // base ends in "ть", generate non-reflexive forms + ся
      const stem = base.slice(0, -2); // remove ть
      if (stem.length >= 2) {
        const lastV = base[base.length - 3]; // vowel before ть
        if (lastV === 'а' || lastV === 'я') {
          const s2 = stem.slice(0, -1); // remove the vowel
          const forms = [
            s2 + lastV + 'юсь', s2 + lastV + 'ешься', s2 + lastV + 'ется',
            s2 + lastV + 'емся', s2 + lastV + 'етесь', s2 + lastV + 'ются',
            s2 + lastV + 'лся', s2 + lastV + 'лась', s2 + lastV + 'лось', s2 + lastV + 'лись',
          ];
          for (const f of forms) if (f.length >= 4) russianWords.add(f);
        }
        if (lastV === 'и') {
          const s2 = stem.slice(0, -1);
          const forms = [
            s2 + 'люсь', s2 + 'ишься', s2 + 'ится',
            s2 + 'имся', s2 + 'итесь', s2 + 'ятся',
            s2 + 'ился', s2 + 'илась', s2 + 'илось', s2 + 'ились',
          ];
          for (const f of forms) if (f.length >= 4) russianWords.add(f);
        }
      }
    }

    // Diminutives
    if (/[бвгджзклмнпрстфхцчшщ]/.test(lastChar) && w.length >= 3) {
      russianWords.add(w + 'ик');
      russianWords.add(w + 'ика');
      russianWords.add(w + 'ику');
      russianWords.add(w + 'ике');
      russianWords.add(w + 'иком');
    }
    if (w.endsWith('ка') && w.length >= 4) {
      const stem = w.slice(0, -2);
      russianWords.add(stem + 'очка');
      russianWords.add(stem + 'очки');
      russianWords.add(stem + 'очку');
      russianWords.add(stem + 'очкой');
    }

    // Comparative adjective forms
    if (w.endsWith('ый') || w.endsWith('ий') || w.endsWith('ой')) {
      const stem = w.slice(0, -2);
      if (stem.length >= 2) {
        russianWords.add(stem + 'ее');
        russianWords.add(stem + 'ей');
      }
    }

    // Agent nouns (-тель)
    if (w.endsWith('тель') && w.length >= 6) {
      const forms = [
        w + 'я', w + 'ю', w + 'ем', w + 'е',
        w + 'и', w + 'ей', w + 'ям', w + 'ями', w + 'ях',
        w + 'ница', w + 'ницы', w + 'нице', w + 'ницу', w + 'ницей',
        w + 'ный', w + 'ная', w + 'ное', w + 'ные',
        w + 'ство', w + 'ства', w + 'ству',
      ];
      for (const f of forms) russianWords.add(f);
    }

    // -ец nouns (боец, певец, отец)
    if (w.endsWith('ец') && w.length >= 4) {
      const stem = w.slice(0, -2);
      const forms = [
        stem + 'ца', stem + 'цу', stem + 'цом', stem + 'це',
        stem + 'цы', stem + 'цов', stem + 'цам', stem + 'цами', stem + 'цах',
      ];
      for (const f of forms) russianWords.add(f);
    }

    // -ник nouns (работник, ученик, чайник)
    if (w.endsWith('ник') && w.length >= 5) {
      const forms = [
        w + 'а', w + 'у', w + 'ом', w + 'е',
        w + 'и', w + 'ов', w + 'ам', w + 'ами', w + 'ах',
        w.slice(0, -1) + 'ца', w.slice(0, -1) + 'цы',
      ];
      for (const f of forms) russianWords.add(f);
    }

    // -ция nouns (ситуация, организация)
    if (w.endsWith('ция') && w.length >= 5) {
      const stem = w.slice(0, -1);
      const forms = [
        stem + 'и', stem + 'ю', stem + 'ей', stem + 'й',
        stem + 'ям', stem + 'ями', stem + 'ях',
        w.slice(0, -2) + 'онный', w.slice(0, -2) + 'онная', w.slice(0, -2) + 'онное',
      ];
      for (const f of forms) russianWords.add(f);
    }

    // -ка fem nouns (книжка, девушка, рубашка)
    if (w.endsWith('ка') && w.length >= 4 && !w.endsWith('очка')) {
      const stem = w.slice(0, -2);
      const forms = [
        stem + 'ки', stem + 'ке', stem + 'ку', stem + 'кой', stem + 'кою',
        stem + 'ок', stem + 'кам', stem + 'ками', stem + 'ках',
      ];
      for (const f of forms) if (f.length >= 3) russianWords.add(f);
    }

    // Prefixed verb forms (по-, при-, вы-, у-, за-, с-, на-, от-, до-, пере-, раз-, об-, под-)
    if (w.endsWith('ать') && w.length >= 5) {
      const prefixes = ['по', 'при', 'вы', 'у', 'за', 'с', 'на', 'от', 'до', 'пере', 'раз', 'об', 'под'];
      for (const p of prefixes) {
        if (!w.startsWith(p)) {
          russianWords.add(p + w);
        }
      }
    }
    if (w.endsWith('ить') && w.length >= 5) {
      const prefixes = ['по', 'при', 'вы', 'у', 'за', 'с', 'на', 'от', 'до', 'пере', 'раз', 'об', 'под'];
      for (const p of prefixes) {
        if (!w.startsWith(p)) {
          russianWords.add(p + w);
        }
      }
    }
  }

  // --- English morphological expansion ---
  const enVowels = new Set(['a', 'e', 'i', 'o', 'u']);

  for (const w of baseEn) {
    if (w.length < 3) continue;

    const last = w[w.length - 1];
    const secondLast = w[w.length - 2];

    // Plural / 3rd person -s / -es
    if (last === 's' || last === 'x' || last === 'z' || w.endsWith('sh') || w.endsWith('ch')) {
      englishWords.add(w + 'es');
    } else if (last === 'y' && !enVowels.has(secondLast)) {
      englishWords.add(w.slice(0, -1) + 'ies');
    } else {
      englishWords.add(w + 's');
    }

    // Past tense / past participle -ed
    if (last === 'e') {
      englishWords.add(w + 'd');
    } else if (last === 'y' && !enVowels.has(secondLast)) {
      englishWords.add(w.slice(0, -1) + 'ied');
    } else {
      englishWords.add(w + 'ed');
    }

    // Progressive -ing
    if (last === 'e' && w.length >= 4) {
      englishWords.add(w.slice(0, -1) + 'ing');
    } else {
      englishWords.add(w + 'ing');
    }

    // Agent -er / -or
    if (last === 'e') {
      englishWords.add(w + 'r');
    } else {
      englishWords.add(w + 'er');
    }

    // Adverb -ly
    if (last === 'y' && !enVowels.has(secondLast)) {
      englishWords.add(w.slice(0, -1) + 'ily');
    } else if (last === 'e') {
      englishWords.add(w + 'ly');  // simple + ly
    } else {
      englishWords.add(w + 'ly');
    }

    // Abstract noun -ness
    if (last === 'y' && !enVowels.has(secondLast)) {
      englishWords.add(w.slice(0, -1) + 'iness');
    } else {
      englishWords.add(w + 'ness');
    }

    // -tion / -sion for verbs ending in -te / -de / -se
    if (w.endsWith('te') && w.length >= 5) {
      englishWords.add(w.slice(0, -1) + 'ion');
      englishWords.add(w.slice(0, -1) + 'ions');
    }
    if (w.endsWith('de') && w.length >= 5) {
      englishWords.add(w.slice(0, -2) + 'sion');
      englishWords.add(w.slice(0, -2) + 'sions');
    }

    // Comparative -er / superlative -est (short adjectives)
    if (w.length <= 7 && /[a-z]/.test(last) && !w.endsWith('ly') && !w.endsWith('ed') && !w.endsWith('ing')) {
      if (last === 'e') {
        englishWords.add(w + 'r');
        englishWords.add(w + 'st');
      } else if (last === 'y' && !enVowels.has(secondLast)) {
        englishWords.add(w.slice(0, -1) + 'ier');
        englishWords.add(w.slice(0, -1) + 'iest');
      } else {
        englishWords.add(w + 'er');
        englishWords.add(w + 'est');
      }
    }

    // Negation un- / re- / pre- / mis- / over- / out-
    if (w.length >= 4 && /^[a-z]/.test(w[0])) {
      englishWords.add('un' + w);
      englishWords.add('re' + w);
      englishWords.add('pre' + w);
    }

    // Possessive / contraction
    englishWords.add(w + "'s");
  }

  if (typeof window !== 'undefined') {
    console.log(
      '[QwertySwitcher] Morphology expanded: RU=' + russianWords.size + ', EN=' + englishWords.size + ', total=' + (russianWords.size + englishWords.size)
    );
  }
}

// Ensure morphology is expanded before any analysis
function ensureDictionaries() {
  expandMorphology();
  ensureStemIndex();
}

/** Returns total dictionary coverage (explicit + morphologically generated) */
export function getDictionarySize(): number {
  ensureDictionaries();
  return russianWords.size + englishWords.size;
}

// Log dictionary sizes in dev
if (typeof window !== 'undefined') {
  console.log(
    '[QwertySwitcher] Base dictionaries loaded: RU=' + russianWords.size + ' words, EN=' + englishWords.size + ' words'
  );
}

// Pre-build a stem index for faster lookups (lazy — built on first use)
const russianStemIndex = new Set<string>();
let stemIndexBuilt = false;
function ensureStemIndex() {
  if (stemIndexBuilt) return;
  stemIndexBuilt = true;
  for (const word of russianWords) {
    for (let i = 3; i <= Math.min(word.length, 8); i++) {
      russianStemIndex.add(word.substring(0, i));
    }
  }
}

// User-added custom words
const customEnglishWords = new Set<string>();
const customRussianWords = new Set<string>();

/** Add a custom word to the appropriate dictionary. Returns 'ru' | 'en' | 'unknown'. */
export function addCustomWord(word: string): 'ru' | 'en' | 'unknown' {
  const lower = word.toLowerCase().trim();
  if (!lower) return 'unknown';
  const ruChars = lower.split('').filter(ch => /[а-яА-ЯёЁ]/.test(ch)).length;
  const enChars = lower.split('').filter(ch => /[a-zA-Z]/.test(ch)).length;
  if (ruChars > enChars) {
    customRussianWords.add(lower);
    russianWords.add(lower);
    return 'ru';
  }
  if (enChars > 0) {
    customEnglishWords.add(lower);
    englishWords.add(lower);
    return 'en';
  }
  return 'unknown';
}

/** Remove a custom word from the dictionary */
export function removeCustomWord(word: string): void {
  const lower = word.toLowerCase().trim();
  if (customRussianWords.delete(lower)) {
    const isCore = russianCoreWords.includes(lower) || russianExtendedWords.includes(lower);
    if (!isCore) russianWords.delete(lower);
  }
  if (customEnglishWords.delete(lower)) {
    const isCore = englishCoreWords.includes(lower) || englishExtendedWords.includes(lower);
    if (!isCore) englishWords.delete(lower);
  }
}

/** Load a batch of custom words (used on startup from localStorage) */
export function loadCustomWords(words: string[]): void {
  for (const w of words) {
    addCustomWord(w);
  }
}

/** Get current dictionary stats */
export function getDictionaryStats() {
  return {
    russian: russianWords.size,
    english: englishWords.size,
    customRussian: customRussianWords.size,
    customEnglish: customEnglishWords.size,
  };
}

// Russian character patterns (bigrams that commonly appear in Russian)
const russianBigrams = new Set([
  'ст', 'но', 'то', 'на', 'ен', 'ни', 'ра', 'ов', 'ко', 'ро',
  'ос', 'по', 'ли', 'не', 'ка', 'ре', 'пр', 'от', 'ер', 'ол',
  'ал', 'ан', 'та', 'ор', 'ат', 'ит', 'ел', 'ва', 'ве', 'во',
  'ет', 'де', 'ла', 'ме', 'мо', 'го', 'те', 'ти', 'об', 'да',
  'ье', 'ья', 'ий', 'ый', 'ой', 'ей', 'ть', 'ся',
  // Extended bigrams for better coverage
  'ав', 'аг', 'ад', 'аж', 'аз', 'ак', 'ам', 'ап', 'ар', 'ас',
  'бе', 'бл', 'бо', 'бр', 'бу', 'бы',
  'вл', 'вн', 'вс', 'вт', 'вы',
  'гл', 'гн', 'гр', 'гу',
  'ди', 'до', 'др', 'ду',
  'ев', 'ег', 'ед', 'ек', 'ем', 'еп', 'ес',
  'жа', 'же', 'жи', 'жн',
  'за', 'зв', 'зд', 'зн', 'зо', 'зу',
  'иг', 'из', 'ик', 'ил', 'им', 'ин', 'ио', 'ир', 'ис',
  'кл', 'кн', 'кр', 'ку',
  'ле', 'лж', 'ло', 'лу', 'лы', 'ль',
  'ма', 'ми', 'мн', 'му', 'мы',
  'нн', 'но', 'ну', 'нь',
  'ог', 'од', 'ож', 'оз', 'ок', 'ом', 'оп', 'от', 'оч',
  'па', 'пе', 'пи', 'пл', 'пн', 'пу',
  'ри', 'рн', 'ру', 'ры',
  'са', 'сб', 'св', 'сд', 'се', 'си', 'ск', 'сл', 'сн', 'со', 'сп', 'су',
  'тв', 'тр', 'ту', 'ты',
  'уб', 'уг', 'уд', 'уж', 'ук', 'ул', 'ум', 'ун', 'уп', 'ур', 'ус', 'ут',
  'фа', 'фо',
  'ха', 'хо', 'хр',
  'це', 'ци',
  'ча', 'че', 'чи', 'чк', 'чн', 'чт',
  'ша', 'ше', 'ши',
  'ще', 'щи',
  'эт',
  'юб', 'юд', 'юж', 'юн', 'юс', 'ют',
  'яв', 'яз', 'ян',
]);

const englishBigrams = new Set([
  'th', 'he', 'in', 'er', 'an', 're', 'on', 'at', 'en', 'nd',
  'ti', 'es', 'or', 'te', 'of', 'ed', 'is', 'it', 'al', 'ar',
  'st', 'to', 'nt', 'ng', 'se', 'ha', 'as', 'ou', 'io', 'le',
  've', 'co', 'me', 'de', 'hi', 'ri', 'ro', 'ic', 'ne', 'ea',
  'ra', 'ce', 'li', 'ch', 'll', 'be', 'ma', 'si', 'om', 'ur',
  // Extended
  'ab', 'ac', 'ad', 'ag', 'ai', 'ak', 'am', 'ap', 'aw', 'ay',
  'bl', 'bo', 'br', 'bu', 'by',
  'ca', 'ci', 'cl', 'cr', 'ct', 'cu',
  'da', 'di', 'do', 'dr', 'ds', 'du',
  'ee', 'ef', 'eg', 'ei', 'el', 'em', 'ep', 'et', 'ev', 'ex', 'ey',
  'fa', 'fe', 'fi', 'fl', 'fo', 'fr', 'fu',
  'ga', 'ge', 'gi', 'go', 'gr', 'gu',
  'ho', 'hu', 'hy',
  'id', 'ig', 'il', 'im', 'ir',
  'ja', 'jo', 'ju',
  'ke', 'ki', 'kn',
  'la', 'ld', 'lo', 'lu', 'ly',
  'mi', 'mo', 'mu', 'my',
  'na', 'ni', 'no', 'ns', 'nu',
  'ob', 'oc', 'od', 'og', 'ol', 'oo', 'op', 'os', 'ot', 'ov', 'ow',
  'pa', 'pe', 'ph', 'pi', 'pl', 'po', 'pr', 'pu',
  'qu',
  'rs', 'ru',
  'sa', 'sc', 'sh', 'sk', 'sl', 'sm', 'sn', 'so', 'sp', 'sq', 'ss', 'su', 'sw',
  'ta', 'tr', 'ts', 'tu', 'tw', 'ty',
  'ub', 'uc', 'ud', 'ug', 'ul', 'um', 'un', 'up', 'us', 'ut',
  'vi', 'vo',
  'wa', 'we', 'wh', 'wi', 'wo', 'wr',
  'ye', 'yo',
]);

// Convert text from one layout to another
export function convertEnToRu(text: string): string {
  return text.split('').map(ch => enToRu[ch] || ch).join('');
}

export function convertRuToEn(text: string): string {
  return text.split('').map(ch => ruToEn[ch] || ch).join('');
}

// Detect if a character is Russian
function isRussianChar(ch: string): boolean {
  return /[а-яА-ЯёЁ]/.test(ch);
}

// Detect if a character is English
function isEnglishChar(ch: string): boolean {
  return /[a-zA-Z]/.test(ch);
}

// Options that control analysis behavior (reserved for future use)
export interface AnalysisOptions {
}

// === Morphological stemmer for Russian ===
// Strips common endings to find stems, then checks dictionary
const russianEndingsToStrip = [
  // Long endings first (more specific)
  'ованный', 'ованная', 'ованное', 'ованные',
  'ающий', 'яющий', 'ующий', 'ящий', 'ущий',
  'авший', 'ивший', 'евший', 'увший',
  'ённый', 'енный', 'анный',
  'ность', 'ость', 'ство', 'ение', 'ание', 'тель',
  'ённо', 'ованно',
  'ами', 'ями', 'ого', 'его', 'ому', 'ему',
  'ишь', 'ешь', 'ать', 'ять', 'ить', 'еть', 'уть',
  'ась', 'ось', 'ись',
  'ый', 'ий', 'ой', 'ая', 'ое', 'ие', 'ые',
  'ов', 'ев', 'ей', 'ам', 'ом', 'ем', 'ах', 'ях',
  'ёт', 'ет', 'ит', 'ут', 'ют', 'ат', 'ят',
  'ал', 'ил', 'ел', 'ул',
  'ла', 'ли', 'ло',
  'ка', 'ки', 'ку', 'ке',
  'ся', 'сь',
  'ть',
  'а', 'я', 'о', 'е', 'у', 'ю', 'и', 'ы',
];

function russianStem(word: string): string[] {
  const stems: string[] = [];
  for (const ending of russianEndingsToStrip) {
    if (word.length > ending.length + 2 && word.endsWith(ending)) {
      stems.push(word.slice(0, -ending.length));
    }
  }
  return stems;
}

function fastRussianStemMatch(word: string): boolean {
  ensureDictionaries();
  const stems = russianStem(word);
  for (const stem of stems) {
    if (stem.length >= 3 && russianStemIndex.has(stem)) return true;
  }
  return false;
}

// Calculate how "Russian" a word looks (0-1 score)
function russianScore(word: string): number {
  const lower = word.toLowerCase();

  // Direct dictionary match
  if (russianWords.has(lower)) return 1.0;

  // Morphological stem match
  if (lower.length >= 4 && fastRussianStemMatch(lower)) return 0.85;

  // Check if it contains Russian characters
  const rusChars = lower.split('').filter(isRussianChar).length;
  const totalChars = lower.split('').filter(ch => /\S/.test(ch)).length;
  if (totalChars === 0) return 0;

  const charRatio = rusChars / totalChars;
  if (charRatio < 0.3) return 0;

  // Check bigrams
  let bigramScore = 0;
  let bigramCount = 0;
  for (let i = 0; i < lower.length - 1; i++) {
    const bigram = lower.substring(i, i + 2);
    if (russianBigrams.has(bigram)) bigramScore++;
    bigramCount++;
  }
  const bigramRatio = bigramCount > 0 ? bigramScore / bigramCount : 0;

  // Check common Russian endings
  const russianEndings = ['ть', 'ся', 'ый', 'ий', 'ой', 'ая', 'ое', 'ие', 'ые',
    'ов', 'ев', 'ей', 'ам', 'ом', 'ем', 'ах', 'ях', 'ёт', 'ет', 'ит', 'ут', 'ют',
    'ал', 'ил', 'ел', 'ла', 'ли', 'ло', 'ка', 'ки', 'ку', 'ке',
    'ся', 'сь', 'ись', 'ась', 'ось', 'ешь', 'ишь',
    'ого', 'его', 'ому', 'ему', 'ами', 'ями', 'ами',
    'ция', 'ние', 'тие', 'ство', 'ость', 'ность',
    'ённый', 'енный', 'анный', 'ованный',
    'ающий', 'яющий', 'ующий', 'ящий', 'ущий',
    'авший', 'ивший', 'евший', 'увший'];
  const hasRussianEnding = russianEndings.some(e => lower.endsWith(e)) ? 0.2 : 0;

  // Prefix check
  const russianPrefixes = ['по', 'на', 'за', 'от', 'до', 'пере', 'при', 'вы', 'раз', 'рас',
    'об', 'под', 'над', 'пред', 'без', 'бес', 'из', 'ис', 'не', 'ни',
    'воз', 'вос', 'низ', 'нис', 'со', 'все', 'меж', 'сверх', 'полу'];
  const hasRussianPrefix = russianPrefixes.some(p => lower.startsWith(p) && lower.length > p.length + 1) ? 0.15 : 0;

  return Math.min(1.0, charRatio * 0.4 + bigramRatio * 0.25 + hasRussianEnding + hasRussianPrefix);
}

// Calculate how "English" a word looks (0-1 score)
function englishScore(word: string): number {
  const lower = word.toLowerCase();

  // Direct dictionary match
  if (englishWords.has(lower)) return 1.0;

  // Check if it contains English characters
  const enChars = lower.split('').filter(isEnglishChar).length;
  const totalChars = lower.split('').filter(ch => /\S/.test(ch)).length;
  if (totalChars === 0) return 0;

  const charRatio = enChars / totalChars;
  if (charRatio < 0.3) return 0;

  // Check bigrams
  let bigramScore = 0;
  let bigramCount = 0;
  for (let i = 0; i < lower.length - 1; i++) {
    const bigram = lower.substring(i, i + 2);
    if (englishBigrams.has(bigram)) bigramScore++;
    bigramCount++;
  }
  const bigramRatio = bigramCount > 0 ? bigramScore / bigramCount : 0;

  // Check common English endings
  const englishEndings = ['ing', 'tion', 'sion', 'ness', 'ment', 'able', 'ible', 'ful', 'less',
    'ous', 'ive', 'ity', 'ence', 'ance', 'er', 'or', 'ly', 'ed', 'es', 'al',
    'ical', 'ally', 'ize', 'ise', 'ify', 'ated', 'ting', 'ling', 'bler',
    'eous', 'ious', 'uous', 'ular', 'ular'];
  const hasEnglishEnding = englishEndings.some(e => lower.endsWith(e)) ? 0.2 : 0;

  return Math.min(1.0, charRatio * 0.4 + bigramRatio * 0.25 + hasEnglishEnding);
}

export type DetectedLanguage = 'ru' | 'en' | 'unknown';
export type SwitchSuggestion = {
  original: string;
  converted: string;
  fromLang: DetectedLanguage;
  toLang: DetectedLanguage;
  confidence: number;
  shouldSwitch: boolean;
};

// Determine if text was typed in wrong layout
export function analyzeText(text: string, options?: AnalysisOptions): SwitchSuggestion {
  ensureDictionaries();
  const words = text.trim().split(/\s+/).filter(w => w.length > 0);
  if (words.length === 0) {
    return { original: text, converted: text, fromLang: 'unknown', toLang: 'unknown', confidence: 0, shouldSwitch: false };
  }

  // === EXCLUSION CHECK: skip analysis for excluded words ===
  if (words.length === 1 && isExcluded(words[0])) {
    return { original: text, converted: text, fromLang: 'unknown', toLang: 'unknown', confidence: 0, shouldSwitch: false };
  }

  // === CAPTCHA HEURISTIC: if text looks like CAPTCHA, don't switch ===
  if (looksLikeCaptcha(text)) {
    return { original: text, converted: text, fromLang: 'unknown', toLang: 'unknown', confidence: 0, shouldSwitch: false };
  }

  // Check if text contains mostly Russian or English characters
  const allChars = text.replace(/\s/g, '');
  const rusCharCount = allChars.split('').filter(isRussianChar).length;
  const enCharCount = allChars.split('').filter(isEnglishChar).length;
  const totalLetters = rusCharCount + enCharCount;

  if (totalLetters === 0) {
    return { original: text, converted: text, fromLang: 'unknown', toLang: 'unknown', confidence: 0, shouldSwitch: false };
  }

  // Determine current detected language based on characters
  const currentLang: DetectedLanguage = rusCharCount > enCharCount ? 'ru' : 'en';

  // Score the text as-is
  let currentScore = 0;
  let convertedScore = 0;

  if (currentLang === 'en') {
    // Text looks English — score it as English and as converted-to-Russian
    const converted = convertEnToRu(text);
    const convertedWords = converted.trim().split(/\s+/).filter(w => w.length > 0);

    for (const word of words) {
      currentScore += englishScore(word);
    }
    for (const word of convertedWords) {
      convertedScore += russianScore(word);
    }

    currentScore /= words.length;
    convertedScore /= convertedWords.length;

    if (convertedScore > currentScore && convertedScore > 0.3) {
      // Apply learning adjustment
      const adjustment = getWordConfidenceAdjustment(text.trim());
      const adjustedConfidence = Math.min(1, convertedScore * adjustment);
      return {
        original: text,
        converted,
        fromLang: 'en',
        toLang: 'ru',
        confidence: adjustedConfidence,
        shouldSwitch: adjustedConfidence > 0.3,
      };
    }
  } else {
    // Text looks Russian — score it as Russian and as converted-to-English
    const converted = convertRuToEn(text);
    const convertedWords = converted.trim().split(/\s+/).filter(w => w.length > 0);

    for (const word of words) {
      currentScore += russianScore(word);
    }
    for (const word of convertedWords) {
      convertedScore += englishScore(word);
    }

    currentScore /= words.length;
    convertedScore /= convertedWords.length;

    if (convertedScore > currentScore && convertedScore > 0.3) {
      // PURE-LANGUAGE PROTECTION: если текст состоит на 100% из русских символов,
      // переключаем в EN только если конвертированная форма — реальное английское слово.
      // Предотвращает ложные срабатывания типа "звук" → "pder":
      //   russianScore("звук") = 0.57 (нет в словаре, только биграммы)
      //   englishScore("pder") = 0.77 (биграммы de+er + окончание -er)
      // Теперь: "pder" не в englishWords → shouldSwitch: false ✓
      if (enCharCount === 0) {
        const convertedInDict = convertedWords.some(w => englishWords.has(w.toLowerCase()));
        if (!convertedInDict) {
          return { original: text, converted, fromLang: 'ru', toLang: 'en', confidence: convertedScore, shouldSwitch: false };
        }
      }
      // Apply learning adjustment
      const adjustment = getWordConfidenceAdjustment(text.trim());
      const adjustedConfidence = Math.min(1, convertedScore * adjustment);
      return {
        original: text,
        converted,
        fromLang: 'ru',
        toLang: 'en',
        confidence: adjustedConfidence,
        shouldSwitch: adjustedConfidence > 0.3,
      };
    }
  }

  return {
    original: text,
    converted: currentLang === 'en' ? convertEnToRu(text) : convertRuToEn(text),
    fromLang: currentLang,
    toLang: currentLang === 'en' ? 'ru' : 'en',
    confidence: currentScore,
    shouldSwitch: false,
  };
}

// Re-export native functions from nativeBridge
// NOTE: removed — App.tsx imports directly from nativeBridge, re-export created circular dependency

// Real-time word analysis (for live typing detection)
export function analyzeWord(word: string, options?: AnalysisOptions): SwitchSuggestion {
  return analyzeText(word, options);
}

// Convert entire text between layouts
export function switchLayout(text: string): string {
  const allChars = text.replace(/\s/g, '');
  const rusCharCount = allChars.split('').filter(isRussianChar).length;
  const enCharCount = allChars.split('').filter(isEnglishChar).length;

  if (rusCharCount > enCharCount) {
    return convertRuToEn(text);
  } else {
    return convertEnToRu(text);
  }
}

// === Dictionary lookup utility ===

/** Check if a word (exact form) exists in any loaded dictionary */
export function isInDictionary(word: string): boolean {
  const lower = word.toLowerCase();
  return russianWords.has(lower) || englishWords.has(lower);
}

/**
 * Refine the converted output by handling trailing/leading punctuation.
 *
 * Problem: characters like [ ] ; ' , . ` are NOT letters in English,
 * but map to Russian letters (х, ъ, ж, э, б, ю, ё). When included
 * in the buffer, they convert correctly mid-word ("hf,jnf" → "работа").
 * But trailing punctuation also converts: "ghbdtn." → "приветю" (wrong).
 *
 * Solution: if full conversion is NOT a dictionary word, try stripping
 * trailing/leading non-letter chars from the ORIGINAL buffer, convert
 * only the core, and keep original punctuation as-is.
 *
 * Examples:
 *   "hf,jnf"  → "работа"  (full conversion works, no stripping)
 *   "ghbdtn." → "привет." (stripped trailing ".", converted core "привет")
 *   ",jkmijq" → "большой" (full conversion works — leading "," = "б")
 *   ",jkmijq," → "большой," (stripped trailing ",", kept leading in core)
 */
export function refineCorrectedOutput(
  originalBuffer: string,
  fullConverted: string,
  fromLang: 'en' | 'ru'
): string {
  // If full conversion is already a known word, use it as-is
  if (isInDictionary(fullConverted)) return fullConverted;

  const convert = fromLang === 'en' ? convertEnToRu : convertRuToEn;
  const isLetter = (ch: string): boolean => /[a-zA-Zа-яА-ЯёЁ]/.test(ch);

  // Try stripping trailing non-letter chars from ORIGINAL buffer
  let trimEnd = originalBuffer.length;
  while (trimEnd > 0 && !isLetter(originalBuffer[trimEnd - 1])) {
    trimEnd--;
  }
  if (trimEnd < originalBuffer.length && trimEnd >= 2) {
    const coreConverted = convert(originalBuffer.slice(0, trimEnd));
    if (isInDictionary(coreConverted)) {
      return coreConverted + originalBuffer.slice(trimEnd);
    }
  }

  // Try stripping leading non-letter chars
  let trimStart = 0;
  while (trimStart < originalBuffer.length && !isLetter(originalBuffer[trimStart])) {
    trimStart++;
  }
  if (trimStart > 0 && originalBuffer.length - trimStart >= 2) {
    const coreConverted = convert(originalBuffer.slice(trimStart));
    if (isInDictionary(coreConverted)) {
      return originalBuffer.slice(0, trimStart) + coreConverted;
    }
  }

  // Try stripping both ends
  if (trimStart > 0 && trimEnd < originalBuffer.length && trimEnd > trimStart && trimEnd - trimStart >= 2) {
    const coreConverted = convert(originalBuffer.slice(trimStart, trimEnd));
    if (isInDictionary(coreConverted)) {
      return originalBuffer.slice(0, trimStart) + coreConverted + originalBuffer.slice(trimEnd);
    }
  }

  // Fallback: full conversion (stem/bigram matching still detects it)
  return fullConverted;
}

// Statistics tracking
export interface SwitcherStats {
  totalSwitches: number;
  autoSwitches: number;
  manualSwitches: number;
  ruToEnSwitches: number;
  enToRuSwitches: number;
  wordsAnalyzed: number;
}

export function getInitialStats(): SwitcherStats {
  return {
    totalSwitches: 0,
    autoSwitches: 0,
    manualSwitches: 0,
    ruToEnSwitches: 0,
    enToRuSwitches: 0,
    wordsAnalyzed: 0,
  };
}

// ============================================================
// CapsLock Fix — Detection and correction of inverted case
// ============================================================

export type CapsLockIssue = 'inverted' | 'allcaps' | 'none';

export function detectCapsLockIssue(text: string): CapsLockIssue {
  if (text.length < 3) return 'none';
  const letters = text.split('').filter(function(ch) { return /[a-zA-Zа-яА-ЯёЁ]/.test(ch); });
  if (letters.length < 3) return 'none';
  const firstIsLower = /[a-zа-яё]/.test(letters[0]);
  const restAllUpper = letters.slice(1).every(function(ch) { return /[A-ZА-ЯЁ]/.test(ch); });
  if (firstIsLower && restAllUpper) return 'inverted';
  const allUpper = letters.every(function(ch) { return /[A-ZА-ЯЁ]/.test(ch); });
  if (allUpper && letters.length >= 3) {
    const vowelCount = letters.filter(function(ch) {
      return /[аеёиоуыэюяAEIOUaeiouy]/i.test(ch);
    }).length;
    if (vowelCount >= 1) return 'allcaps';
  }
  return 'none';
}

export function fixCapsLock(text: string, issue: CapsLockIssue): string {
  if (issue === 'none') return text;
  if (issue === 'inverted' || issue === 'allcaps') {
    return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
  }
  return text;
}

export function shouldFixCapsLock(text: string, issue: CapsLockIssue): boolean {
  if (issue === 'none') return false;
  const fixed = fixCapsLock(text, issue);
  const fixedLower = fixed.toLowerCase();
  ensureDictionaries();
  if (russianWords.has(fixedLower) || englishWords.has(fixedLower)) return true;
  if (issue === 'inverted') {
    const letters = text.split('').filter(function(ch) { return /[a-zA-Zа-яА-ЯёЁ]/.test(ch); });
    const hasRu = letters.some(function(ch) { return /[а-яА-ЯёЁ]/.test(ch); });
    const hasEn = letters.some(function(ch) { return /[a-zA-Z]/.test(ch); });
    if (hasRu && hasEn) return false;
    // ─── FIX v2.1.1: не исправлять CapsLock если слово в другой раскладке даёт словарное слово ───
    // Сценарий: CapsLock ON, пользователь набирает «привет» → uiohook получает "gHBDTN"
    // detectCapsLockIssue → 'inverted' → fixCapsLock → "Ghbdtn" (НЕ в словаре!)
    // Но convertEnToRu("ghbdtn") → "привет" (В словаре!) → это проблема РАСКЛАДКИ, не CapsLock.
    // Без этого фикса: CapsLock fix перехватывает слово и делает return ДО анализа раскладки →
    // пользователь получает "Ghbdtn" вместо "Привет". Работает «время от времени» —
    // только когда CapsLock выключен.
    const convertedToRu = convertEnToRu(fixedLower);
    const convertedToEn = convertRuToEn(fixedLower);
    if (russianWords.has(convertedToRu) || englishWords.has(convertedToEn)) {
      return false; // Пропустить CapsLock fix — пусть analyzeText сделает layout switch
    }
    // Дополнительно: морфологический стемминг для конвертированной формы
    if (fixedLower.length >= 4) {
      if (fastRussianStemMatch(convertedToRu)) return false;
    }
    return true;
  }
  if (issue === 'allcaps' && fixedLower.length >= 4) {
    // FIX v2.1.1: allcaps тоже проверяем на layout-switch
    // "GHBDTN" → fix → "Ghbdtn" (не в словаре) → convertEnToRu → "привет" → layout issue
    const convertedToRu = convertEnToRu(fixedLower);
    const convertedToEn = convertRuToEn(fixedLower);
    if (russianWords.has(convertedToRu) || englishWords.has(convertedToEn)) {
      return false; // Layout issue, not CapsLock
    }
    if (fastRussianStemMatch(convertedToRu)) return false;
    if (fastRussianStemMatch(fixedLower)) return true;
  }
  return false;
}

// ============================================================
// Convert text utility — for hotkey conversion of selected text
// ============================================================

export function convertTextAuto(text: string): {
  converted: string;
  fromLang: DetectedLanguage;
  toLang: DetectedLanguage;
} {
  if (!text || text.trim().length === 0) {
    return { converted: text, fromLang: 'unknown', toLang: 'unknown' };
  }
  const allChars = text.replace(/\s/g, '');
  const rusCharCount = allChars.split('').filter(isRussianChar).length;
  const enCharCount = allChars.split('').filter(isEnglishChar).length;
  if (rusCharCount === 0 && enCharCount === 0) {
    return { converted: text, fromLang: 'unknown', toLang: 'unknown' };
  }
  if (enCharCount > rusCharCount) {
    return { converted: convertEnToRu(text), fromLang: 'en', toLang: 'ru' };
  } else {
    return { converted: convertRuToEn(text), fromLang: 'ru', toLang: 'en' };
  }
}

// ============================================================
// Word-level n-grams — common word pairs for context analysis
// ============================================================

const russianWordBigrams = new Set([
  'на работу', 'на работе', 'на столе', 'на улице', 'на дом', 'на дому',
  'в доме', 'в школе', 'в магазине', 'в городе', 'в стране', 'в мире',
  'в офисе', 'в машине', 'в комнате', 'в общем', 'в принципе', 'в итоге',
  'из дома', 'из города', 'из школы', 'из магазина', 'из офиса',
  'по дороге', 'по улице', 'по работе', 'по телефону', 'по почте',
  'за столом', 'за домом', 'за городом', 'за углом', 'за счёт',
  'от дома', 'от работы', 'от друга', 'от начала', 'от конца',
  'до дома', 'до работы', 'до конца', 'до утра', 'до вечера',
  'к дому', 'к работе', 'к другу', 'к сожалению', 'к счастью',
  'с работы', 'с утра', 'с вечера', 'с друзьями', 'с семьёй',
  'не знаю', 'не могу', 'не хочу', 'не буду', 'не надо', 'не нужно',
  'не понимаю', 'не помню', 'не вижу', 'не слышу', 'не думаю',
  'не работает', 'не получается', 'не знал', 'не знала',
  'так что', 'так как', 'так же', 'так вот', 'так себе',
  'всё равно', 'всё хорошо', 'всё нормально', 'всё понятно',
  'уже знаю', 'уже сделал', 'уже готово', 'уже поздно',
  'ещё раз', 'ещё нет', 'ещё один', 'ещё не',
  'хороший день', 'новый год', 'большой город',
  'последний раз', 'первый раз', 'каждый день', 'каждый раз',
  'доброе утро', 'добрый день', 'добрый вечер', 'спокойной ночи',
  'может быть', 'должен быть', 'нужно было', 'надо было',
  'конечно же', 'потому что', 'для того', 'из за', 'вместо того',
  'друг друга', 'друг другу', 'друг с другом',
  'что то', 'кто то', 'кое что', 'где то', 'как т��',
  'ну давай', 'ну ладно', 'ну хорошо',
  'спасибо большое', 'большое спасибо', 'спасибо за',
  'как дела', 'как ты', 'как вы', 'как это',
  'что это', 'что такое', 'кто это', 'кто такой',
  'я думаю', 'я считаю', 'я хочу', 'я могу', 'я знаю', 'я буду',
  'мы будем', 'мы можем', 'мы хотим', 'мы знаем',
  'он сказал', 'она сказала', 'они сказали',
  'это было', 'это будет', 'это значит', 'это нужно',
  'надо сделать', 'нужно сделать', 'можно сделать',
  'хочу сказать', 'хочу спросить', 'хочу знать',
]);

const englishWordBigrams = new Set([
  'the world', 'the time', 'the day', 'the way', 'the people',
  'the man', 'the woman', 'the house', 'the city', 'the country',
  'a lot', 'a bit', 'a few', 'a little', 'a new', 'a good',
  'look at', 'look for', 'look like', 'look up', 'look into',
  'go to', 'go back', 'go out', 'go home', 'go ahead',
  'come back', 'come on', 'come in', 'come from', 'come here',
  'get up', 'get out', 'get back', 'get in', 'get to',
  'take care', 'take off', 'take out', 'take over', 'take place',
  'make sure', 'make up', 'make it', 'make sense',
  'give up', 'give me', 'give it', 'give back',
  'think about', 'think of', 'think so', 'think that',
  'want to', 'need to', 'have to', 'try to', 'used to',
  'going to', 'able to', 'supposed to', 'allowed to',
  'of course', 'right now', 'as well', 'at least', 'at all',
  'so much', 'so far', 'so that', 'such as', 'as if',
  'in fact', 'in order', 'in case', 'in front', 'in general',
  'on time', 'on top', 'on fire', 'on hold',
  'no one', 'no way', 'not yet', 'not only', 'not sure',
  'each other', 'one another',
  'good morning', 'good night', 'good luck', 'good job',
  'thank you', 'thanks for', 'sorry for', 'sorry about',
  'how are', 'how much', 'how many', 'how about', 'how come',
  'what is', 'what are', 'what about', 'what if', 'what do',
  'i think', 'i know', 'i want', 'i need', 'i have', 'i can',
  'we have', 'we need', 'we can', 'we should', 'we will',
  'you know', 'you can', 'you should', 'you need', 'you want',
  'it is', 'it was', 'it will', 'there is', 'there are',
  'do not', 'does not', 'did not', 'will not', 'can not',
  'let me', 'let us', 'tell me', 'show me', 'help me',
]);

export function checkWordBigram(word1: string, word2: string): 'ru' | 'en' | null {
  const pair = (word1 + ' ' + word2).toLowerCase();
  // Сначала проверяем персональные биграммы пользователя (выше приоритет)
  const userLang = getUserBigramLang(word1, word2);
  if (userLang) return userLang;
  if (russianWordBigrams.has(pair)) return 'ru';
  if (englishWordBigrams.has(pair)) return 'en';
  return null;
}

export function analyzeWithWordNgrams(
  currentWord: string,
  recentWords: string[],
  threshold: number
): SwitchSuggestion | null {
  if (recentWords.length === 0) return null;
  var lastWord = recentWords[recentWords.length - 1];
  if (!lastWord) return null;

  // 1. Прямая проверка: raw currentWord
  var bigramLang = checkWordBigram(lastWord, currentWord);

  // 2. Если не найдено — попробовать КОНВЕРТИРОВАННУЮ форму currentWord.
  //    recentWords хранит ИСПРАВЛЕННЫЕ слова (например «привет»),
  //    а currentWord — RAW ввод в неправильной раскладке (например «rfr» вместо «как»).
  //    Биграммы хранят корректные пары («привет как»), поэтому нужно конвертировать.
  if (!bigramLang) {
    var asRu = convertEnToRu(currentWord);
    if (checkWordBigram(lastWord, asRu) === 'ru') {
      bigramLang = 'ru';
    } else {
      var asEn = convertRuToEn(currentWord);
      if (checkWordBigram(lastWord, asEn) === 'en') {
        bigramLang = 'en';
      }
    }
  }

  if (!bigramLang) return null;
  var currentLang = detectWordLang(currentWord);
  if (currentLang === bigramLang) return null;
  var converted = bigramLang === 'ru' ? convertEnToRu(currentWord) : convertRuToEn(currentWord);
  return {
    original: currentWord,
    converted: converted,
    fromLang: currentLang === 'unknown' ? (bigramLang === 'ru' ? 'en' : 'ru') : currentLang,
    toLang: bigramLang,
    confidence: 0.85,
    shouldSwitch: true,
  };
}

function detectWordLang(word: string): DetectedLanguage {
  const ruCount = word.split('').filter(isRussianChar).length;
  const enCount = word.split('').filter(isEnglishChar).length;
  if (ruCount > enCount) return 'ru';
  if (enCount > ruCount) return 'en';
  return 'unknown';
}