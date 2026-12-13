/**
 * Demo data for local development (no network needed):
 *   DATABASE_URL=pglite://./.data/pglite npm run seed && npm run dev
 * Do not run against your real database – it adds fake demo rows.
 */
import { migrateDb } from "../src/lib/db/migrate";
import { availability, ratings, titles, userTitleState } from "../src/lib/db/schema";

type Demo = [string, "movie" | "tv", number, string[], string[], number | null, number | null, string, string[], string[], number | null];
// title, type, year, genres, providers, imdb, rt, overview, directors, cast, runtime/seasons
const DEMO: Demo[] = [
  ["Dune: Part Two", "movie", 2024, ["Science-Fiction", "Action & Adventure"], ["prime", "apple"], 8.5, 92, "Paul Atreides unites with the Fremen while on a path of revenge against the conspirators who destroyed his family.", ["Denis Villeneuve"], ["Timothée Chalamet", "Zendaya", "Rebecca Ferguson"], 166],
  ["Severance", "tv", 2022, ["Drama", "Mystery & Thriller", "Science-Fiction"], ["apple"], 8.7, 96, "Employees at Lumon Industries have their work and personal memories surgically divided.", ["Dan Erickson"], ["Adam Scott", "Britt Lower", "John Turturro"], 2],
  ["Dark", "tv", 2017, ["Drama", "Mystery & Thriller", "Science-Fiction", "Made in Europe"], ["netflix"], 8.7, 95, "A missing child sets four families on a frantic hunt for answers in a small German town.", ["Baran bo Odar", "Jantje Friese"], ["Louis Hofmann", "Lisa Vicari", "Maja Schöne"], 3],
  ["Oppenheimer", "movie", 2023, ["History", "Drama"], ["prime", "netflix"], 8.3, 93, "The story of J. Robert Oppenheimer and the development of the atomic bomb.", ["Christopher Nolan"], ["Cillian Murphy", "Emily Blunt", "Matt Damon"], 181],
  ["The Bear", "tv", 2022, ["Drama", "Comedy"], ["disney"], 8.5, 99, "A young chef returns to Chicago to run his late brother's sandwich shop.", ["Christopher Storer"], ["Jeremy Allen White", "Ayo Edebiri", "Ebon Moss-Bachrach"], 4],
  ["Das Boot", "movie", 1981, ["War & Military", "Drama", "Made in Europe"], ["netflix", "prime"], 8.4, 98, "A German U-boat crew faces the claustrophobic terror of the Battle of the Atlantic.", ["Wolfgang Petersen"], ["Jürgen Prochnow", "Herbert Grönemeyer", "Klaus Wennemann"], 149],
  ["Shōgun", "tv", 2024, ["Drama", "History", "War & Military"], ["disney"], 8.6, 99, "An English navigator shipwrecked in Japan is drawn into a power struggle among feudal lords.", ["Rachel Kondo", "Justin Marks"], ["Hiroyuki Sanada", "Cosmo Jarvis", "Anna Sawai"], 1],
  ["Love Island Germany", "tv", 2017, ["Reality TV"], ["prime"], 3.4, null, "Singles move into a villa to find love and win a cash prize.", [], [], 9],
  ["Slow Horses", "tv", 2022, ["Mystery & Thriller", "Drama", "Comedy"], ["apple"], 8.2, 97, "A dysfunctional team of MI5 agents banished to Slough House.", ["Will Smith"], ["Gary Oldman", "Jack Lowden", "Kristin Scott Thomas"], 4],
  ["Barbie", "movie", 2023, ["Comedy", "Fantasy"], ["prime"], 6.8, 88, "Barbie suffers a crisis that leads her to question her world and her existence.", ["Greta Gerwig"], ["Margot Robbie", "Ryan Gosling", "America Ferrera"], 114],
  ["Im Westen nichts Neues", "movie", 2022, ["War & Military", "Drama", "Made in Europe"], ["netflix"], 7.8, 90, "A young German soldier's terrifying experiences on the Western Front during World War I.", ["Edward Berger"], ["Felix Kammerer", "Albrecht Schuch", "Daniel Brühl"], 148],
  ["Bluey", "tv", 2018, ["Animation", "Kids & Family"], ["disney"], 9.3, null, "An inexhaustible Blue Heeler puppy turns everyday family life into adventure.", ["Joe Brumm"], [], 3],
  ["Pachinko", "tv", 2022, ["Drama", "History"], ["apple"], 8.4, 98, "The hopes and dreams of a Korean immigrant family across four generations.", ["Soo Hugh"], ["Youn Yuh-jung", "Lee Min-ho", "Kim Min-ha"], 2],
  ["Grown Ups 2", "movie", 2013, ["Comedy"], ["netflix", "prime"], 5.4, 8, "Lenny moves his family back to his hometown, where he and his friends learn lessons.", ["Dennis Dugan"], ["Adam Sandler", "Kevin James", "Chris Rock"], 101],
  ["The Holdovers", "movie", 2023, ["Comedy", "Drama"], ["prime"], 7.9, 97, "A cranky teacher stays on campus over Christmas break with a troubled student.", ["Alexander Payne"], ["Paul Giamatti", "Da'Vine Joy Randolph", "Dominic Sessa"], 133],
  ["Andor", "tv", 2022, ["Science-Fiction", "Action & Adventure", "Drama"], ["disney"], 8.5, 96, "The tale of the burgeoning rebellion against the Empire.", ["Tony Gilroy"], ["Diego Luna", "Stellan Skarsgård", "Genevieve O'Reilly"], 2],
  ["Babylon Berlin", "tv", 2017, ["Crime", "Drama", "Made in Europe"], ["netflix", "prime"], 8.3, null, "Berlin, 1929: a police inspector uncovers an extortion ring amid political upheaval.", ["Tom Tykwer", "Achim von Borries"], ["Volker Bruch", "Liv Lisa Fries", "Peter Kurth"], 4],
  ["Past Lives", "movie", 2023, ["Romance", "Drama"], ["prime"], 7.8, 95, "Two childhood friends reunite in New York decades after being separated.", ["Celine Song"], ["Greta Lee", "Teo Yoo", "John Magaro"], 106],
];

async function main() {
  const db = await migrateDb();
  const now = new Date();
  for (const [i, d] of DEMO.entries()) {
    const [title, type, year, genres, providers, imdb, rt, overview, directors, cast, n] = d;
    const [row] = await db
      .insert(titles)
      .values({
        jwId: `demo-${i}`,
        type,
        originalTitle: title,
        titleEn: title,
        titleDe: title,
        overviewEn: overview,
        year,
        runtimeMin: type === "movie" ? n : 50,
        seasons: type === "tv" ? n : null,
        genres,
        directors,
        cast,
        popularity: 1000 - i,
        lastSeenAt: now,
        enrichedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: titles.id });
    if (!row) continue;
    for (const p of providers) await db.insert(availability).values({ titleId: row.id, provider: p, url: null });
    await db.insert(ratings).values({ titleId: row.id, imdbRating: imdb, rtScore: rt, updatedAt: now });
    if (title === "Dark" || title === "Severance")
      await db.insert(userTitleState).values({ profileId: 1, titleId: row.id, favorite: true });
    if (title === "Shōgun") await db.insert(userTitleState).values({ profileId: 1, titleId: row.id, watchlist: true });
  }
  console.log(`[seed] ${DEMO.length} demo titles`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
