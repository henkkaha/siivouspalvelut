#!/usr/bin/env node
// Explicit, one-company ID-only discovery. Does not select, verify or write data.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const TEXT_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
const validId = /^[A-Za-z0-9_-]{10,255}$/;

export function makeSearchRequest(company, city) {
  if (!company || typeof company.name !== 'string' || !company.name.trim()) throw new Error('Unknown company');
  if (typeof city !== 'string' || !city.trim() || city.length > 80 || /[\r\n]/.test(city)) throw new Error('Provide one city');
  return {
    textQuery: company.name.trim() + ' siivous ' + city.trim() + ' Suomi',
    languageCode: 'fi', regionCode: 'FI', pageSize: 5
  };
}

export async function searchPlaceIds(company, city, { apiKey, fetcher = fetch } = {}) {
  if (typeof apiKey !== 'string' || !apiKey.trim()) throw new Error('Missing GOOGLE_PLACES_SERVER_API_KEY');
  const body = makeSearchRequest(company, city);
  const response = await fetcher(TEXT_SEARCH_URL, {
    method: 'POST', redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey.trim(),
      'X-Goog-FieldMask': 'places.id'
    },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000)
  });
  // Never include upstream bodies/errors or credentials in logs.
  if (!response.ok) throw new Error('Google ID search failed (HTTP ' + response.status + ')');
  const data = await response.json();
  const ids = [...new Set((Array.isArray(data.places) ? data.places : [])
    .map(place => place.id).filter(id => typeof id === 'string' && validId.test(id)))].slice(0, 5);
  return {
    companyId: company.id, query: body.textQuery,
    candidates: ids.map(placeId => ({ placeId, mappingVerified: false })),
    nextStep: 'Compare each candidate with the company’s own business identity and location; no candidate has been selected.'
  };
}

export async function main(args = process.argv.slice(2)) {
  const companies = JSON.parse(await readFile(new URL('../data/companies.json', import.meta.url), 'utf8'));
  const config = JSON.parse(await readFile(new URL('./google-ratings.config.json', import.meta.url), 'utf8'));
  if (args.includes('--list')) {
    console.log(JSON.stringify(companies.map(company => ({ companyId: company.id, name: company.name, ...config.profiles[company.id] })), null, 2));
    return;
  }
  const companyIndex = args.indexOf('--company');
  const cityIndex = args.indexOf('--city');
  const company = companies.find(item => item.id === args[companyIndex + 1]);
  if (companyIndex < 0 || cityIndex < 0 || !company) throw new Error('Usage: node integrations/find-google-place-ids.mjs --company COMPANY_ID --city CITY [--search]');
  const city = args[cityIndex + 1];
  const request = makeSearchRequest(company, city);
  if (!args.includes('--search')) {
    console.log(JSON.stringify({ mode: 'dry-run', companyId: company.id, request, fieldMask: 'places.id', note: 'No network request. Add --search with a separate server API key to request up to five IDs.' }, null, 2));
    return;
  }
  const result = await searchPlaceIds(company, city, { apiKey: process.env.GOOGLE_PLACES_SERVER_API_KEY });
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // Whitelist own messages so a fetch implementation cannot leak the key.
    const message = String(error && error.message || '');
    console.error(/^(Missing GOOGLE_|Usage:|Unknown company|Provide one city|Google ID search failed)/.test(message) ? message : 'Google ID search could not be completed.');
    process.exitCode = 1;
  });
}
