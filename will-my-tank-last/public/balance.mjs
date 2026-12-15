export const tomatoStage = Object.freeze({
  initial: 0.6,
  development: 0.88,
  mid: 1.15,
  late: 0.8
});

const TT_ZONE = 'America/Port_of_Spain';

export const locations = {
  piarco: {name: 'Piarco', area: 'East Trinidad', lat: 10.6, lon: -61.34},
  arima: {name: 'Arima', area: 'East Trinidad', lat: 10.64, lon: -61.28},
  chaguanas: {name: 'Chaguanas', area: 'Central Trinidad', lat: 10.52, lon: -61.41},
  'sangre-grande': {name: 'Sangre Grande', area: 'East Trinidad', lat: 10.59, lon: -61.13},
  'san-fernando': {name: 'San Fernando', area: 'South Trinidad', lat: 10.28, lon: -61.46},
  scarborough: {name: 'Scarborough', area: 'Tobago', lat: 11.18, lon: -60.73},
  'crown-point': {name: 'Crown Point', area: 'Tobago', lat: 11.15, lon: -60.83}
};

export function sampleWeather(now = new Date()) {
  const day = new Intl.DateTimeFormat('sv-SE', {timeZone: TT_ZONE, year: 'numeric', month: '2-digit', day: '2-digit'}).format(now);
  const start = Date.parse(day + 'T00:00:00Z');
  const rain = [0, 0, 2, 0, 0, 0, 0];
  const et0 = [4.2, 4.3, 3.7, 4.4, 4.2, 4.7, 4.6];
  return rain.map((mm, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
    rain: mm,
    et0: et0[index]
  }));
}

export async function fetchWeather(location) {
  const params = new URLSearchParams({
    latitude: location.lat,
    longitude: location.lon,
    daily: 'precipitation_sum,et0_fao_evapotranspiration',
    timezone: TT_ZONE,
    forecast_days: 7
  });
  const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params, {
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error('Weather request failed');
  const {daily} = await response.json();
  if (daily?.time?.length !== 7) throw new Error('Seven forecast days required');
  return daily.time.map((date, index) => {
    const rain = daily.precipitation_sum?.[index];
    const et0 = daily.et0_fao_evapotranspiration?.[index];
    if (!Number.isFinite(rain) || rain < 0 || !Number.isFinite(et0) || et0 < 0) {
      throw new Error('Incomplete forecast');
    }
    return {date, rain, et0};
  });
}

export function simulateTank(weather, plan, dry = false) {
  let tank = plan.start;
  let soil = plan.soil;
  return weather.map((day, index) => {
    const rain = dry ? 0 : day.rain;
    const runoff = plan.roof * 0.8 * Math.max(0, rain - 0.5);
    const refill = !dry && index + 1 === plan.refillDay ? plan.refill : 0;
    const added = Math.min(plan.capacity - tank, runoff + refill);
    tank += added;

    // Credit the day's effective rain and retain up to 15 mm for later days.
    const cropDemand = day.et0 * tomatoStage[plan.stage];
    const soilSupply = soil + rain * 0.7;
    const needed = (Math.max(0, cropDemand - soilSupply) * plan.area) / plan.efficiency;
    soil = Math.min(15, Math.max(0, soilSupply - cropDemand));

    const drawn = Math.min(needed, Math.max(0, tank - plan.reserve));
    tank -= drawn;
    return {
      ...day, rain, added, needed, drawn,
      left: Math.max(0, tank - plan.reserve),
      short: Math.max(0, needed - drawn)
    };
  });
}

export function summarize(days) {
  return {
    demand: days.reduce((sum, day) => sum + day.needed, 0),
    gap: days.reduce((sum, day) => sum + day.short, 0),
    first: days.findIndex((day) => isShort(day.short)),
    left: days.at(-1).left
  };
}

export function isShort(litres) {
  return litres > 0.01;
}

const volume = new Intl.NumberFormat('en-TT', {maximumFractionDigits: 0});
const dateFormat = new Intl.DateTimeFormat('en-TT', {timeZone: 'UTC', day: 'numeric', month: 'short'});

export function formatLitres(value) {
  return isShort(value) && value < 1 ? '<1 L' : volume.format(value) + ' L';
}

export function formatDay(date) {
  return dateFormat.format(new Date(date + 'T12:00:00Z'));
}

const sampleAreas = [
  {area: 'East Trinidad', growers: 8, short: [2, 5], gaps: [720, 2110], first: [3, 2]},
  {area: 'Central Trinidad', growers: 6, short: [1, 4], gaps: [280, 1370], first: [4, 2]},
  {area: 'South Trinidad', growers: 7, short: [2, 5], gaps: [560, 1880], first: [5, 2]},
  {area: 'Tobago', growers: 5, short: [1, 3], gaps: [310, 1090], first: [5, 3]}
];

export function weeklyPreview(area, scenarios) {
  return sampleAreas.map((row) => {
    if (row.area !== area || !scenarios) return row;
    return {
      area,
      growers: row.growers + 1,
      short: row.short.map((count, i) => count + Number(scenarios[i].first >= 0)),
      gaps: row.gaps.map((gap, i) => gap + scenarios[i].gap),
      first: row.first.map((first, i) => scenarios[i].first >= 0 ? Math.min(first, scenarios[i].first) : first)
    };
  });
}
