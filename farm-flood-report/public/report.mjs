export const SAMPLE_TRANSCRIPT = "The flood came up Monday by my back plot in Chase Village. I lost about half an acre of yardlong beans. They were ready to pick. Some of the okra was still growing when it went under.";
export const MARKET_SNAPSHOT = {
  published: true,
  name: 'Norris Deonarine Northern Wholesale Market, Macoya',
  date: '2026-12-10',
  source: 'https://dal2rygekk7fq.cloudfront.net/www.namdevco.com/uploads/NorrisDeonarineNorthernWholesaleMarket20261209and20261210reportgroupdaily.1796907434.pdf',
  quotes: [
    { crop: 'Bodi · Green Arrow, grade A', price: 45, unit: '2.27 kg bundle' },
    { crop: 'Ochro · Local variety, grade A', price: 20, unit: '100 pods' },
  ],
};
export const STAGES = ['Newly established', 'Growing', 'Harvesting'];
export const SOURCES = {
  office: 'https://agriculture.gov.tt/contact-us/ran-offices/',
  form: 'https://agriculture.gov.tt/wp-content/uploads/2020/10/Disaster-Assessment-Claim-form-Crops.pdf',
  market: 'https://www.namdevco.com/market-information',
  weather: 'https://open-meteo.com/',
  station: 'https://www.metoffice.gov.tt/our-services/climate-data',
};

export function newCrop(name = '') {
  return { name, variety: '', area: '', unit: 'ha', planted: '', stage: '', evidence: '' };
}

export function newReport() {
  return {
    example: false, locality: '', plot: '', land: '', tenure: '', start: '', end: '',
    observation: '', name: '', phone: '', address: '', farmerId: '', nationalId: '',
    email: '', transcript: '', transcriptSource: '', crops: [newCrop()], location: null,
    weather: null, market: null,
  };
}

export function sampleReport() {
  return {
    ...newReport(), example: true, locality: 'Chase Village', transcript: SAMPLE_TRANSCRIPT,
    transcriptSource: 'Illustrative transcript',
    crops: parseNote(SAMPLE_TRANSCRIPT).crops,
    location: { lat: 10.4765, lon: -61.4111, source: 'Illustrative farm pin' },
    weather: { example: true, total: 68, period: '6–8 Dec 2026', source: 'Piarco station (illustrative)' },
    market: {
      example: true, name: 'Macoya wholesale', date: '2026-12-08',
      source: '',
      quotes: [{ crop: 'Bodi', price: 7.50, unit: 'bundle' }, { crop: 'Ochro', price: 0.8, unit: 'each' }],
    },
  };
}

export function dateLabel(date) {
  return date ? new Date(date + 'T12:00:00Z').toLocaleDateString('en-TT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
}

export function shiftDate(date, days) {
  const value = new Date(date + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function todayInTrinidad() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Port_of_Spain', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function hectares(area, unit) {
  return area === '' || !Number.isFinite(Number(area)) || Number(area) <= 0
    ? null : Number(area) * ({ ha: 1, ac: 0.40468564224, m2: 0.0001 }[unit] ?? 1);
}

export function areaLabel(area, unit) {
  const converted = hectares(area, unit);
  return converted === null ? '' : new Intl.NumberFormat('en-TT', { minimumFractionDigits: 2, maximumFractionDigits: converted >= .01 ? 2 : 6 }).format(converted) + ' ha';
}

const words = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  'a quarter': .25, quarter: .25, 'one quarter': .25,
  'a half': .5, half: .5, 'one half': .5, 'three quarters': .75, 'eight hundred': 800,
};
const amountWords = Object.keys(words).sort((a, b) => b.length - a.length).join('|');
const areaPattern = new RegExp('\\b(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[./]\\d+)?|' + amountWords + ')(?:\\s+of)?(?:\\s+an?)?\\s*-?\\s*(square met(?:er|re)s?|m[2²]|hectares?|ha|acres?|ac)(?!\\w)', 'i');

function noteArea(value) {
  const match = value.match(areaPattern);
  if (!match) return {};
  const amount = match[1].toLowerCase().replaceAll(',', '');
  const fraction = amount.split('/').map(Number);
  const area = words[amount] ?? (fraction.length === 2 ? fraction[0] / fraction[1] : Number(amount));
  const unit = /^(?:acre|ac)/i.test(match[2]) ? 'ac' : /^(?:m|square)/i.test(match[2]) ? 'm2' : 'ha';
  return area > 0 && Number.isFinite(area) ? { area: String(area), unit } : {};
}

export function parseNote(note) {
  const types = {
    Bodi: /\b(?:bodi|bo[ -]?dee|yard[ -]?long beans?|long beans?)\b/i,
    Ochro: /\b(?:ochros?|okra|oh[ -]?kro|o['’]cro)\b/i,
  };
  const sentences = note.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim());
  const crops = Object.entries(types).flatMap(([name, pattern]) => {
    const matchIndex = sentences.findIndex(sentence => pattern.test(sentence));
    if (matchIndex < 0) return [];
    const sentence = sentences[matchIndex];
    const otherCrops = Object.entries(types).filter(([other]) => other !== name).map(([, otherPattern]) => otherPattern);
    const shared = otherCrops.some(other => other.test(sentence));
    const next = sentences[matchIndex + 1];
    const evidence = next && /^(?:it\b|they\b)/i.test(next) ? sentence + ' ' + next : sentence;
    const stage = shared ? '' : /\b(?:ready to (?:pick|harvest)|harvesting|been picking)\b/i.test(evidence) ? 'Harvesting'
      : /\b(?:still growing|growing)\b/i.test(evidence) ? 'Growing'
        : /\b(?:just planted|newly established)\b/i.test(evidence) ? 'Newly established' : '';
    const lossContext = /\b(?:lost|damaged|gone|under|flooded|washed)\b/i.test(sentence);
    return [{ ...newCrop(name), ...(shared || !lossContext ? {} : noteArea(sentence)), stage, evidence }];
  });
  return { crops, locality: /\bchase village\b/i.test(note) ? 'Chase Village' : '' };
}

export function fieldPrompts(report) {
  const fields = [
    ['locality', 'Enter the farm locality.'],
    ['plot', 'Add the plot, street or directions for the affected parcel.'],
    ['land', 'Choose private or state land.'],
    ['tenure', 'Choose how you hold or use the land.'],
    ['start', 'What date did the flooding start?'],
    ['end', 'When did the water go down?'],
    ['name', 'Add the claimant’s full name.'],
    ['phone', 'Add a contact number.'],
    ['address', 'Add the claimant’s home address.'],
    ['farmerId', 'Add the farmer registration number.'],
    ['nationalId', 'Add the national ID or passport number.'],
  ];
  const missing = fields.filter(([field]) => !report[field]?.trim()).map(([id, text]) => ({ id, text }));
  if (report.start && report.end && report.end < report.start) {
    missing.push({ id: 'end', text: 'The end date should be on or after the flood start.' });
  }
  report.crops.forEach((crop, index) => {
    const name = crop.name.trim() || 'Crop ' + (index + 1);
    if (!crop.name.trim()) missing.push({ id: 'crop-' + index + '-name', text: name + ' needs a name.' });
    if (hectares(crop.area, crop.unit) === null) missing.push({ id: 'crop-' + index + '-area', text: 'How much ' + name.toLowerCase() + ' was damaged?' });
    if (!crop.stage) missing.push({ id: 'crop-' + index + '-stage', text: 'What stage was ' + name.toLowerCase() + ' at?' });
    if (!crop.planted) missing.push({ id: 'crop-' + index + '-planted', text: 'Which month did you plant ' + name.toLowerCase() + '?' });
    if (!crop.variety.trim()) missing.push({ id: 'crop-' + index + '-variety', text: 'What variety of ' + name.toLowerCase() + ' was it?' });
  });
  return missing;
}
