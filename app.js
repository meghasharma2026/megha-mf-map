// US Multifamily Investment Map
// Loads scores.json (built by scripts/build_data.py) and renders a colored choropleth.

const STATES_GEOJSON = 'https://raw.githubusercontent.com/PublicaMundi/MappingAPI/master/data/geojson/us-states.json';

const CATEGORY_META = {
  economics:      { label:'Economics',        desc:'Mean of 8 fundamentals below (10-yr trends).' },
  housing_policy: { label:'Housing policy',   desc:'Favorability for multifamily development: zoning friction, rent control, tenant law, permit timelines. Higher = friendlier.' },
  env_policy:     { label:'Env policy',       desc:'Environmental compliance burden for development: CEQA-style review, wetland rules, energy mandates. Higher = lower friction.' },
  climate:        { label:'Climate (inv)',    desc:'FEMA National Risk Index inverted: hurricane, flood, wildfire, heat exposure. Higher score = lower physical risk.' },
  insurance:      { label:'Insurance (inv)',  desc:'Climate risk + insurer pullback / premium pressure (FL, CA, LA). Higher score = lower insurance cost & availability risk.' },
};
const CATEGORY_LABELS = Object.fromEntries(Object.entries(CATEGORY_META).map(([k,v]) => [k, v.label]));

const ECON_SUB_META = {
  population:  { label:'Population growth',     desc:'10-yr CAGR of total population (Census ACS).' },
  employment:  { label:'Employment growth',     desc:'10-yr CAGR of nonfarm payroll employment (BLS CES).' },
  income:      { label:'Income growth',         desc:'10-yr CAGR of median household income (Census ACS, inflation-adjusted).' },
  rent:        { label:'Rent growth',           desc:'10-yr trend in multifamily asking rent (CoStar).' },
  vacancy:     { label:'Vacancy (inv)',         desc:'Multifamily vacancy rate, inverted so tighter market = higher score (CoStar).' },
  tx_volume:   { label:'Transaction volume',    desc:'Multifamily sales volume, normalized to market size (CoStar).' },
  biz_starts:  { label:'New business starts',   desc:'Establishment births per capita (BLS BED).' },
  education:   { label:'Educational attainment',desc:'% adults 25+ with a bachelor’s degree or higher (Census ACS).' },
};
const ECON_SUB = Object.keys(ECON_SUB_META);

let weights = { economics:50, housing_policy:12, env_policy:13, climate:12, insurance:13 };
let scenario = 'composite';
let scores = {};        // { "CA": {composite, economics, ..., subs:{...}, name } }
let geoLayer = null;

const map = L.map('map', { zoomControl:true, preferCanvas:true }).setView([39.5, -98.5], 4);
L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
  attribution: '&copy; OSM &copy; CARTO', subdomains:'abcd', maxZoom:10
}).addTo(map);

// Color ramp (0..100). RdYlGn-ish.
function color(v) {
  if (v == null || isNaN(v)) return '#e5e7eb';
  const stops = [
    [0,   [165, 0, 38]],
    [25,  [244,109, 67]],
    [50,  [255,255,191]],
    [75,  [102,189, 99]],
    [100, [0, 104, 55]],
  ];
  for (let i=0; i<stops.length-1; i++) {
    const [a, ca] = stops[i], [b, cb] = stops[i+1];
    if (v >= a && v <= b) {
      const t = (v-a)/(b-a);
      const c = ca.map((x,j)=> Math.round(x + t*(cb[j]-x)));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return '#e5e7eb';
}

function normalizedWeights() {
  const sum = Object.values(weights).reduce((a,b)=>a+b, 0) || 1;
  const out = {};
  for (const k of Object.keys(weights)) out[k] = weights[k]/sum;
  return out;
}

function scoreFor(stateAbbr) {
  const s = scores[stateAbbr];
  if (!s) return null;
  if (scenario === 'composite') {
    const w = normalizedWeights();
    let total = 0;
    for (const k of Object.keys(w)) total += (s[k] ?? 50) * w[k];
    return total;
  }
  if (scenario in CATEGORY_META) return s[scenario];
  if (scenario in ECON_SUB_META) return s.subs?.[scenario];
  return null;
}

function styleFeature(f) {
  const abbr = f.properties.abbr || f.properties.STUSPS || stateNameToAbbr(f.properties.name);
  const v = scoreFor(abbr);
  return {
    fillColor: color(v),
    weight: 0.7,
    color: '#475569',
    fillOpacity: 0.85,
  };
}

const STATE_NAME_TO_ABBR = {
  "Alabama":"AL","Alaska":"AK","Arizona":"AZ","Arkansas":"AR","California":"CA","Colorado":"CO","Connecticut":"CT","Delaware":"DE","District of Columbia":"DC","Florida":"FL","Georgia":"GA","Hawaii":"HI","Idaho":"ID","Illinois":"IL","Indiana":"IN","Iowa":"IA","Kansas":"KS","Kentucky":"KY","Louisiana":"LA","Maine":"ME","Maryland":"MD","Massachusetts":"MA","Michigan":"MI","Minnesota":"MN","Mississippi":"MS","Missouri":"MO","Montana":"MT","Nebraska":"NE","Nevada":"NV","New Hampshire":"NH","New Jersey":"NJ","New Mexico":"NM","New York":"NY","North Carolina":"NC","North Dakota":"ND","Ohio":"OH","Oklahoma":"OK","Oregon":"OR","Pennsylvania":"PA","Rhode Island":"RI","South Carolina":"SC","South Dakota":"SD","Tennessee":"TN","Texas":"TX","Utah":"UT","Vermont":"VT","Virginia":"VA","Washington":"WA","West Virginia":"WV","Wisconsin":"WI","Wyoming":"WY"
};
function stateNameToAbbr(name){ return STATE_NAME_TO_ABBR[name]; }

const tt = document.getElementById('tooltip');
function showTooltip(e, f) {
  const abbr = stateNameToAbbr(f.properties.name) || f.properties.abbr;
  const s = scores[abbr];
  const v = scoreFor(abbr);
  const subs = s?.subs || {};
  const fmt = (val) => val==null ? '–' : val.toFixed(0);
  const swatch = (val) => `<span class="sw" style="background:${color(val)}"></span>`;
  const row = (label, val, desc) =>
    `<div class="row" title="${desc.replace(/"/g,'&quot;')}">
       <span class="lbl">${swatch(val)}${label}</span>
       <span class="val">${fmt(val)}</span>
     </div>
     <div class="desc">${desc}</div>`;
  const catRows = Object.entries(CATEGORY_META)
    .map(([k, m]) => row(m.label, s?.[k], m.desc)).join('');
  const econRows = Object.entries(ECON_SUB_META)
    .map(([k, m]) => row(m.label, subs[k], m.desc)).join('');
  tt.innerHTML = `
    <h3>${f.properties.name} (${abbr || '–'})</h3>
    <div class="big" style="color:${color(v)}">${v==null?'no data':v.toFixed(0)} / 100</div>
    <div class="sub-hdr">Categories</div>
    ${catRows}
    <div class="sub-hdr">Economics breakdown (10-yr)</div>
    ${econRows}
  `;
  tt.style.display = 'block';
  const pad = 14, w = tt.offsetWidth || 340, h = tt.offsetHeight || 300;
  let x = e.originalEvent.clientX + pad;
  let y = e.originalEvent.clientY + pad;
  if (x + w > window.innerWidth)  x = e.originalEvent.clientX - w - pad;
  if (y + h > window.innerHeight) y = Math.max(8, window.innerHeight - h - 8);
  tt.style.left = x + 'px';
  tt.style.top  = y + 'px';
}
function hideTooltip(){ tt.style.display='none'; }

function onEach(f, layer) {
  layer.on({
    mousemove: e => showTooltip(e, f),
    mouseout: hideTooltip,
    click: e => map.fitBounds(layer.getBounds()),
  });
}

function renderLegend() {
  const el = document.getElementById('legend');
  const stops = [0,20,40,60,80,100];
  el.innerHTML = '<h2>Score</h2>' + stops.map(v =>
    `<div class="legend-row"><div class="legend-swatch" style="background:${color(v)}"></div><span>${v}</span></div>`
  ).join('');
}

function refreshStyles(){ if (geoLayer) geoLayer.setStyle(styleFeature); }

document.querySelectorAll('#weights input[type=range]').forEach(inp => {
  inp.addEventListener('input', () => {
    weights[inp.dataset.key] = +inp.value;
    inp.nextElementSibling.textContent = inp.value;
    refreshStyles();
  });
});
document.getElementById('scenario').addEventListener('change', e => {
  scenario = e.target.value;
  refreshStyles();
});

// Scores come from data/scores.js (window.SCORES) loaded via <script> so this
// works under file:// without a local web server.
const scoresPromise = window.SCORES
  ? Promise.resolve(window.SCORES)
  : fetch('data/scores.json').then(r => r.json());

Promise.all([
  scoresPromise,
  fetch(STATES_GEOJSON).then(r => r.json()),
]).then(([s, geo]) => {
  scores = s;
  geoLayer = L.geoJSON(geo, { style: styleFeature, onEachFeature: onEach }).addTo(map);
  renderLegend();
}).catch(err => {
  console.error(err);
  document.getElementById('map').innerHTML = '<p style="padding:20px">Failed to load data. Run scripts/build_data.ps1 first, or check your internet connection (state shapes load from a CDN).</p>';
});
