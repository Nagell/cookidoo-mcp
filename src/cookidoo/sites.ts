// The Cookidoo sites a user can choose: country, host and locale that fit together.
// Cookidoo refuses other pairs, so they are never stored separately.

// What a login and the client need to know about a site.
export interface SiteAddress {
  // The `market` Cookidoo's own pages send to the login: gb for the United Kingdom, not uk.
  country: string;
  locale: string;
  host: string;
}

export interface Site extends SiteAddress {
  id: string;
  name: { de: string; en: string };
}

// In the order the login page offers them (docs/login-contract.md). Add a site only after
// login, create and read were tested there.
export const SITES: readonly Site[] = [
  { id: "de-DE", country: "de", locale: "de-DE", host: "cookidoo.de", name: { de: "Deutschland", en: "Germany" } },
  { id: "de-AT", country: "at", locale: "de-AT", host: "cookidoo.at", name: { de: "Österreich", en: "Austria" } },
  { id: "de-CH", country: "ch", locale: "de-CH", host: "cookidoo.ch", name: { de: "Schweiz", en: "Switzerland" } },
  { id: "en-GB", country: "gb", locale: "en-GB", host: "cookidoo.co.uk", name: { de: "Vereinigtes Königreich", en: "United Kingdom" } },
];

// The site with this id, or undefined when it is not offered.
export const findSite = (id: unknown): Site | undefined => SITES.find((site) => site.id === id);
