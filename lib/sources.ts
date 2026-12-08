// Pages to ingest. Wikipedia allows automated access with an identifying
// User-Agent. Many news sites block scrapers (Autosport returned 403 and
// formula1.com refused the connection), so they were removed.
export const SOURCES: string[] = [
  "https://en.wikipedia.org/wiki/Formula_One",
  "https://en.wikipedia.org/wiki/2026_Formula_One_World_Championship",
  "https://en.wikipedia.org/wiki/2025_Formula_One_World_Championship",
  "https://en.wikipedia.org/wiki/List_of_Formula_One_World_Drivers%27_Champions",
  "https://en.wikipedia.org/wiki/List_of_Formula_One_World_Constructors%27_Champions",
  "https://www.skysports.com/f1",
];