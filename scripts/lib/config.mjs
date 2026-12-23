// Site-wide constants: one place for names, paths, the data source and the store types.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIST = path.join(ROOT, 'dist');            // the built site (deployed, never committed)
export const CACHE = path.join(ROOT, '.cache');         // raw pulls and build outputs (never committed)
export const STATE_DIR = path.join(CACHE, 'state');     // last week's snapshot (from the GitHub Release)

export const SITE = {
  name: 'EBTNearby',
  origin: (process.env.SITE_ORIGIN || 'https://ebtnearby.com').replace(/\/$/, ''),
  disclaimer: 'Not affiliated with USDA or any state agency.',
};

// Map tiles (assets/js/map.js, stamped in at build time as __MAP_CONFIG__). One place to switch the provider:
// OpenStreetMap's own tile servers are free but meant for light use (tile usage policy: visible attribution,
// a valid Referer, no heavy use, no offline prefetching). If traffic grows, point `tiles` at another raster
// provider or a Cloudflare-cached proxy and update `attribution` to what that provider requires.
export const MAP = {
  tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  maxZoom: 19,
};

export const API =
  'https://services1.arcgis.com/RLQu0rK7h4kbsBq5/arcgis/rest/services/snap_retailer_location_data/FeatureServer/0/query';
export const PAGE_SIZE = 1000;
export const SLEEP_MS = 1000;

// Cloudflare Pages allows 20,000 files per deploy. Keep a margin.
export const FILE_LIMIT = 19000;
export const DROP_LIMIT = 0.05;           // abort when the store count falls more than 5% vs last week
export const RECENT_DAYS = 30;            // "new" and "stopped" pages cover this many days
export const ITEMLIST_MAX = 100;          // ItemList schema lists at most this many stores
export const TYPE_LIST_MAX = 300;           // a type page lists stores up to this count, else counties
// Light pages: a county or city with more stores than this links to smaller pages (towns, then ZIP areas)
// instead of listing every store.
export const PAGE_LIST_MAX = 300;        // a type page lists stores up to this count, else counties

// 50 states + DC, then the territories that are in the SNAP retailer data.
export const STATES = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'],
  ['FL', 'Florida'], ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'],
  ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'],
  ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'],
  ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'],
  ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'],
  ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'],
  ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'], ['SD', 'South Dakota'],
  ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'],
  ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
  ['GU', 'Guam'], ['VI', 'U.S. Virgin Islands'],
].map(([code, name]) => ({ code, name, slug: slugify(name) }));
export const STATE_BY_CODE = new Map(STATES.map((s) => [s.code, s]));

// Store types in the source, in the order pages list them. `code` is the short form used in JSON.
export const TYPES = [
  { src: 'Supermarket', code: 'SM', slug: 'supermarkets', one: 'Supermarket', many: 'Supermarkets' },
  { src: 'Super Store', code: 'SS', slug: 'super-stores', one: 'Super store', many: 'Super stores' },
  { src: 'Grocery Store', code: 'GR', slug: 'grocery-stores', one: 'Grocery store', many: 'Grocery stores' },
  { src: 'Farmers and Markets', code: 'FM', slug: 'farmers-markets', one: 'Farmers market or farm', many: 'Farmers markets and farms' },
  { src: 'Specialty Store', code: 'SP', slug: 'specialty-stores', one: 'Specialty store', many: 'Specialty stores' },
  { src: 'Convenience Store', code: 'CV', slug: 'convenience-stores', one: 'Convenience store', many: 'Convenience stores' },
  { src: 'Restaurant Meals Program', code: 'RM', slug: 'restaurant-meals-program', one: 'Restaurant Meals Program', unit: 'Restaurant Meals Program restaurant', many: 'Restaurant Meals Program restaurants' },
  { src: 'Other', code: 'OT', slug: null, one: 'Other retailer', many: 'Other retailers' },
];
export const TYPE_BY_SRC = new Map(TYPES.map((t) => [t.src, t]));
export const TYPE_BY_CODE = new Map(TYPES.map((t) => [t.code, t]));

export const INCENTIVES = {
  GusNIP: 'GusNIP nutrition incentive (extra money for fruits and vegetables)',
  Waiver: 'Incentive program run under a SNAP waiver',
};

// Per-state page slugs that a city slug must never take.
export const RESERVED = new Set([
  ...TYPES.filter((t) => t.slug).map((t) => t.slug),
  'snap-incentives', 'new-snap-retailers', 'stopped-accepting-snap',
]);

export function slugify(s) {
  return String(s)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
}
