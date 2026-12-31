// The words the question reader knows.

export const STATE_NAMES = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE',
  florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY',
  louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', 'west virginia': 'WV',
  virginia: 'VA', washington: 'WA', wisconsin: 'WI', wyoming: 'WY',
};
export const REGIONS = [
  [/\bnorth ?east(?:ern)?\b/g, ['MA', 'NJ', 'PA']], [/\bmid[- ]?atlantic\b/g, ['VA', 'MD', 'PA', 'NJ']],
  [/\b(?:south ?east(?:ern)?|(?:the|down) south)\b/g, ['NC', 'GA', 'FL']], [/\bmid ?west(?:ern)?\b/g, ['OH', 'IL']],
  [/\bwest coast\b/g, ['CA']], [/\bnew england\b/g, ['MA']], [/(?<!(?:north|south) )\bcarolina\b/g, ['NC', 'SC']], [/\beast coast\b/g, ['MA', 'NJ', 'PA', 'MD', 'VA', 'NC', 'GA', 'FL']],
];
export const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, twenty: 20 };
export const STROKE_WORDS = [
  ['free', 'free(?:style)?(?:rs?)?|freestylers?'], ['back', 'back(?:stroke(?:rs?|s)?)?'], ['breast', 'breast(?:stroke(?:rs?|s)?)?'],
  ['fly', '(?:butter)?fly(?:ers?)?|butterfl(?:y|ies|iers?|yers?)'], ['im', "im(?:'?ers?)?|i\\.m\\.?|individual medley|medley"],
];
export const GROUPS = [
  [/\bsprint(?:ers?|ing)?\b(?: free(?:style(?:rs?)?)?)?/g, ['50-free', '100-free']],
  [/\b(?:long )?distance(?: (?:free(?:style(?:rs?)?)?|swimmers?|kids?|people|events?))?\b/g, ['500-free', '1000-free', '1650-free']],
  [/\bmid(?:dle)?[- ]distance(?: free(?:style(?:rs?)?)?)?\b/g, ['200-free', '500-free']],
];
export const MAJORS = [
  [/\bengineer(?:ing|s)?\b/g, 'Engineering'], [/\bbiolog(?:y|ists?)\b|\bpre-?med\b/g, 'Biology'], [/\bbusiness\b|\bfinance\b/g, 'Business'],
  [/\bcomputer science\b|\bcomp(?:uter)? ?sci\b|\bCS\b/gi, 'Computer science'], [/\becon(?:omics)?\b/g, 'Economics'], [/\bnurs(?:ing|es?)\b/g, 'Nursing'],
  [/\bpsych(?:ology)?\b/g, 'Psychology'], [/\beducation\b|\bteaching\b/g, 'Education'], [/\bpolitical science\b|\bpoli ?sci\b/g, 'Political science'],
];
// Words that carry no filter of their own. Anything else left over is reported to the coach.
export const FILLER = new Set(`a an the and or but also with who whose whom which that this these those is are was were be been being am i im i'm we our us my me
you your they them their he she his her it its to of for from in on at by as into than then so if do does did done can could would should will may might
have has had having get got gets getting find show give list see search look looking want wants wanted need needs needed like me please any some all every
each both either other people person persons kid kids swimmer swimmers recruit recruits recruiting prospect prospects athlete athletes student students
best good great strong top fast faster fastest quick quickest right now currently today there here what what's whats where when how many much one ones
swim swims swimming swam gone race races racing time times event events go goes going went run runs yards yard scy short course high school hs college coach
team program interested study studying major majors majoring still only just let's lets out more most least about around already really very class grade
their under over sorted sort order rank ranked ranking first anyone someone somebody everybody everyone who's whos personal record pr pb prs bests career
make actually same narrow country worth calling help planning plans options candidates tell pull up speed watch too gems hidden who've stud studs live lives specialist specialists flat shot`.split(/\s+/));

const either = (strokes) => strokes.map(([, words]) => words).join('|');
export const ANY_STROKE = either(STROKE_WORDS);
/** The strokes that are a leg of an IM or a medley relay, in the order an IM swims them. */
export const LEGS = ['fly', 'back', 'breast', 'free'];
export const LEG_WORD = either(STROKE_WORDS.filter(([stroke]) => stroke !== 'im'));
/** "butterflyers" -> "fly" */
export const legOf = (word) => LEGS.find((leg) => new RegExp(`^(?:${STROKE_WORDS.find(([stroke]) => stroke === leg)[1]})$`).test(word));
