#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { chromium } from "playwright-core";

const OUT_DIR = path.resolve(process.cwd(), "public", "screenshots");
const OG_OUT_PATH = path.resolve(process.cwd(), "public", "og.jpg");

const args = process.argv.slice(2);
const baseUrl =
  args.find((a) => a.startsWith("--url="))?.split("=")[1] ||
  "http://127.0.0.1:3100";
const onlyMode =
  args.find((a) => a.startsWith("--only="))?.split("=")[1] || "all";

// Demo catalog with both Turkish (stored) and English (display-time TMDB mock) metadata.
// Never uses any real account or user data.
const DEMO_CATALOG = [
  // --- WATCHED (12 varied movies & shows, ratings 4..10, rewatches 1..4) ---
  {
    key: "movie_157336",
    isCompleted: true,
    isWatchlist: false,
    rating: 10,
    watchCount: 4,
    runtime: 169,
    updatedAt: 1735000018000,
    providers: [8, 119],
    media_type: "movie",
    id: 157336,
    poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    vote_average: 8.4,
    vote_count: 35600,
    release_date: "2014-11-05",
    genre_ids: [12, 18, 878],
    tr: {
      title: "Yıldızlararası",
      overview:
        "İnsanlığın dünyadaki geleceği tehlikedeyken, bir grup kâşif yeni bir yuva aramak için uzayda bir solucan deliğinden geçer.",
      genres: [
        { id: 12, name: "Macera" },
        { id: 18, name: "Dram" },
        { id: 878, name: "Bilim Kurgu" },
      ],
    },
    en: {
      title: "Interstellar",
      overview:
        "As humanity's future on Earth grows uncertain, a team of explorers travels through a wormhole in space in search of a new home.",
      genres: [
        { id: 12, name: "Adventure" },
        { id: 18, name: "Drama" },
        { id: 878, name: "Science Fiction" },
      ],
    },
  },
  {
    key: "tv_1396",
    isCompleted: true,
    isWatchlist: false,
    rating: 10,
    watchCount: 2,
    runtime: 2790,
    updatedAt: 1735000017000,
    providers: [8],
    media_type: "tv",
    id: 1396,
    poster_path: "/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg",
    vote_average: 8.9,
    vote_count: 14500,
    first_air_date: "2008-01-20",
    genre_ids: [18, 80],
    tr: {
      name: "Breaking Bad",
      overview:
        "Ağır bir hastalık teşhisi alan lise kimya öğretmeni Walter White, ailesinin geleceğini güvenceye almak için tehlikeli bir yola girer.",
    },
    en: {
      name: "Breaking Bad",
      overview:
        "Diagnosed with terminal lung cancer, high school chemistry teacher Walter White turns to manufacturing methamphetamine to secure his family's future.",
    },
  },
  {
    key: "movie_496243",
    isCompleted: true,
    isWatchlist: false,
    rating: 9,
    watchCount: 2,
    runtime: 132,
    updatedAt: 1735000016000,
    providers: [119],
    media_type: "movie",
    id: 496243,
    poster_path: "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
    vote_average: 8.5,
    vote_count: 18300,
    release_date: "2019-05-30",
    genre_ids: [35, 53, 18],
    tr: {
      title: "Parazit",
      overview:
        "İşsiz Kim ailesi, varlıklı Park ailesinin hayatına birer birer dâhil olurken beklenmedik bir sır her şeyi altüst eder.",
    },
    en: {
      title: "Parasite",
      overview:
        "All unemployed, Ki-taek's family takes peculiar interest in the wealthy Park household until an unexpected incident entangles them.",
    },
  },
  {
    key: "movie_129",
    isCompleted: true,
    isWatchlist: false,
    rating: 9,
    watchCount: 3,
    runtime: 125,
    updatedAt: 1735000015000,
    providers: [8],
    media_type: "movie",
    id: 129,
    poster_path: "/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg",
    vote_average: 8.5,
    vote_count: 16400,
    release_date: "2001-07-20",
    genre_ids: [16, 10751, 14],
    tr: {
      title: "Ruhların Kaçışı",
      overview:
        "Genç Chihiro, yeni evlerine taşınırken ailesiyle birlikte ruhların hüküm sürdüğü gizemli bir dünyaya adım atar.",
    },
    en: {
      title: "Spirited Away",
      overview:
        "A young girl, Chihiro, becomes trapped in a strange new world of spirits and must find a way to free herself and her parents.",
    },
  },
  {
    key: "movie_120467",
    isCompleted: true,
    isWatchlist: false,
    rating: 8,
    watchCount: 2,
    runtime: 100,
    updatedAt: 1735000014000,
    providers: [337],
    media_type: "movie",
    id: 120467,
    poster_path: "/eWdyYQreja6JGCzqHWXpWHDrrPo.jpg",
    vote_average: 8.0,
    vote_count: 14800,
    release_date: "2014-02-26",
    genre_ids: [35, 18],
    tr: {
      title: "Büyük Budapeşte Oteli",
      overview:
        "İki savaş arasındaki dönemde ünlü bir Avrupa otelinin efsanevi konsiyerji Gustave H. ile sadık komisi Zero'nun maceraları.",
    },
    en: {
      title: "The Grand Budapest Hotel",
      overview:
        "The adventures of Gustave H., a legendary concierge at a famous European hotel between the wars, and his lobby boy Zero.",
    },
  },
  {
    key: "movie_27205",
    isCompleted: true,
    isWatchlist: false,
    rating: 8,
    watchCount: 3,
    runtime: 148,
    updatedAt: 1735000013000,
    providers: [1899],
    media_type: "movie",
    id: 27205,
    poster_path: "/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg",
    vote_average: 8.4,
    vote_count: 36200,
    release_date: "2010-07-15",
    genre_ids: [28, 878, 12],
    tr: {
      title: "Başlangıç",
      overview:
        "Rüya paylaşım teknolojisiyle kurumsal sırları çalan Dom Cobb'a bu kez bir kişinin zihnine fikir yerleştirme görevi verilir.",
    },
    en: {
      title: "Inception",
      overview:
        "Cobb, a skilled thief who extracts secrets from the subconscious, is offered a chance at redemption if he can plant an idea instead.",
    },
  },
  {
    key: "tv_94997",
    isCompleted: true,
    isWatchlist: false,
    rating: 7,
    watchCount: 1,
    runtime: 1080,
    updatedAt: 1735000012000,
    providers: [1899],
    media_type: "tv",
    id: 94997,
    poster_path: "/z2yahl2uefxDCl0nogcRBstwruJ.jpg",
    vote_average: 8.4,
    vote_count: 4800,
    first_air_date: "2022-08-21",
    genre_ids: [10765, 18, 10759],
    tr: {
      name: "Ejderha Evi",
      overview:
        "Game of Thrones olaylarından 200 yıl önce Targaryen Hanedanı'nın iç savaşa sürüklenen taht mücadelesi.",
    },
    en: {
      name: "House of the Dragon",
      overview:
        "Set 200 years before Game of Thrones, the story of House Targaryen's internal struggle for the Iron Throne.",
    },
  },
  {
    key: "movie_475557",
    isCompleted: true,
    isWatchlist: false,
    rating: 7,
    watchCount: 1,
    runtime: 122,
    updatedAt: 1735000011000,
    providers: [1899],
    media_type: "movie",
    id: 475557,
    poster_path: "/udDclJoHjfjb8Ekgsd4FDteOkCU.jpg",
    vote_average: 8.2,
    vote_count: 25400,
    release_date: "2019-10-01",
    genre_ids: [80, 53, 18],
    tr: {
      title: "Joker",
      overview:
        "Gotham'da toplum tarafından dışlanan komedyen Arthur Fleck, yavaş yavaş kaosa ve suç dünyasına sürüklenir.",
    },
    en: {
      title: "Joker",
      overview:
        "During the 1980s, a failed stand-up comedian in Gotham City descends into madness and sparks a violent movement.",
    },
  },
  {
    key: "tv_66732",
    isCompleted: true,
    isWatchlist: false,
    rating: 6,
    watchCount: 1,
    runtime: 1870,
    updatedAt: 1735000010000,
    providers: [8],
    media_type: "tv",
    id: 66732,
    poster_path: "/uOOtwVbSr4QDjAGIifLDwpb2Pdl.jpg",
    vote_average: 8.6,
    vote_count: 17600,
    first_air_date: "2016-07-15",
    genre_ids: [18, 10765, 9648],
    tr: {
      name: "Stranger Things",
      overview:
        "Küçük bir kasabada bir çocuğun kaybolması, gizli deneyler ve doğaüstü olayların kapısını aralar.",
    },
    en: {
      name: "Stranger Things",
      overview:
        "When a young boy vanishes in a small town, a mystery unfolds involving secret experiments and supernatural forces.",
    },
  },
  {
    key: "movie_603692",
    isCompleted: true,
    isWatchlist: false,
    rating: 6,
    watchCount: 1,
    runtime: 169,
    updatedAt: 1735000009000,
    providers: [119],
    media_type: "movie",
    id: 603692,
    poster_path: "/vZloFAK7NmvMGKE7VkF5UHaz0I.jpg",
    vote_average: 7.7,
    vote_count: 6500,
    release_date: "2023-03-22",
    genre_ids: [28, 53, 80],
    tr: {
      title: "John Wick 4",
      overview:
        "John Wick, Yüksek Şura'ya karşı özgürlüğünü kazanmak için dünyanın dört bir yanında yeni düşmanlarla yüzleşir.",
    },
    en: {
      title: "John Wick: Chapter 4",
      overview:
        "With the price on his head rising, John Wick uncovers a path to defeating The High Table across the globe.",
    },
  },
  {
    key: "movie_76600",
    isCompleted: true,
    isWatchlist: false,
    rating: 5,
    watchCount: 1,
    runtime: 192,
    updatedAt: 1735000008000,
    providers: [337],
    media_type: "movie",
    id: 76600,
    poster_path: "/t6HIqrRAclMCA60NsSmeqe9RmNV.jpg",
    vote_average: 7.6,
    vote_count: 11800,
    release_date: "2022-12-14",
    genre_ids: [878, 12, 28],
    tr: {
      title: "Avatar: Suyun Yolu",
      overview:
        "Jake Sully ve Neytiri, ailelerini korumak için Pandora'nın okyanus kabilelerine sığınmak zorunda kalır.",
    },
    en: {
      title: "Avatar: The Way of Water",
      overview:
        "Jake Sully and Neytiri must leave their home and explore the aquatic regions of Pandora to protect their family.",
    },
  },
  {
    key: "movie_550",
    isCompleted: true,
    isWatchlist: false,
    rating: 4,
    watchCount: 1,
    runtime: 139,
    updatedAt: 1735000007000,
    providers: [337],
    media_type: "movie",
    id: 550,
    poster_path: "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg",
    vote_average: 8.4,
    vote_count: 29400,
    release_date: "1999-10-15",
    genre_ids: [18, 53],
    tr: {
      title: "Dövüş Kulübü",
      overview:
        "Uykusuzluk çeken bir ofis çalışanı, karizmatik sabun satıcısı Tyler Durden ile yeraltı dövüş kulübü kurar.",
    },
    en: {
      title: "Fight Club",
      overview:
        "An insomniac office worker and a charismatic soap maker form an underground fight club that spirals out of control.",
    },
  },

  // --- SEPARATE WATCHLIST (6 varied movies & shows) ---
  {
    key: "movie_693134",
    isCompleted: false,
    isWatchlist: true,
    rating: 0,
    watchCount: 0,
    runtime: 166,
    updatedAt: 1735000006000,
    providers: [1899],
    media_type: "movie",
    id: 693134,
    poster_path: "/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg",
    vote_average: 8.2,
    vote_count: 5800,
    release_date: "2024-02-27",
    genre_ids: [878, 12],
    tr: {
      title: "Dune: Çöl Gezegeni Bölüm İki",
      overview:
        "Paul Atreides, ailesini yok edenlere karşı Fremenlerle birleşerek çöl gezegeninde yeni bir mücadeleye hazırlanır.",
    },
    en: {
      title: "Dune: Part Two",
      overview:
        "Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.",
    },
  },
  {
    key: "movie_872585",
    isCompleted: false,
    isWatchlist: true,
    rating: 0,
    watchCount: 0,
    runtime: 181,
    updatedAt: 1735000005000,
    providers: [119],
    media_type: "movie",
    id: 872585,
    poster_path: "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
    vote_average: 8.1,
    vote_count: 9400,
    release_date: "2023-07-19",
    genre_ids: [18, 53],
    tr: {
      title: "Oppenheimer",
      overview:
        "Teorik fizikçi J. Robert Oppenheimer'ın Manhattan Projesi'ndeki rolü ve yarattığı tarihsel sonuçlar.",
    },
    en: {
      title: "Oppenheimer",
      overview:
        "The story of theoretical physicist J. Robert Oppenheimer and his role in developing the atomic bomb.",
    },
  },
  {
    key: "movie_769",
    isCompleted: false,
    isWatchlist: true,
    rating: 0,
    watchCount: 0,
    runtime: 145,
    updatedAt: 1735000004000,
    providers: [8],
    media_type: "movie",
    id: 769,
    poster_path: "/aKuFiU82s5ISJpGZp7YkIr3kCUd.jpg",
    vote_average: 8.5,
    vote_count: 12900,
    release_date: "1990-09-12",
    genre_ids: [18, 80],
    tr: {
      title: "Sıkı Dostlar",
      overview:
        "Genç Henry Hill'in New York'taki İtalyan-Amerikan suç dünyasındaki yükselişi ve düşüşü.",
    },
    en: {
      title: "GoodFellas",
      overview:
        "The rise and fall of mob associate Henry Hill and his friends over three decades in New York.",
    },
  },
  {
    key: "movie_424",
    isCompleted: false,
    isWatchlist: true,
    rating: 0,
    watchCount: 0,
    runtime: 195,
    updatedAt: 1735000003000,
    providers: [119],
    media_type: "movie",
    id: 424,
    poster_path: "/sF1U4EUQS8YHUYjNl3pMGNIQyr0.jpg",
    vote_average: 8.6,
    vote_count: 15800,
    release_date: "1993-12-15",
    genre_ids: [18],
    tr: {
      title: "Schindler'in Listesi",
      overview:
        "İkinci Dünya Savaşı sırasında sanayici Oskar Schindler, fabrikasında çalıştırdığı yüzlerce insanın hayatını kurtarmak için harekete geçer.",
    },
    en: {
      title: "Schindler's List",
      overview:
        "In German-occupied Poland during World War II, industrialist Oskar Schindler gradually becomes concerned for his Jewish workforce.",
    },
  },
  {
    key: "movie_155",
    isCompleted: false,
    isWatchlist: true,
    rating: 0,
    watchCount: 0,
    runtime: 152,
    updatedAt: 1735000002000,
    providers: [1899],
    media_type: "movie",
    id: 155,
    poster_path: "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
    vote_average: 8.5,
    vote_count: 32900,
    release_date: "2008-07-16",
    genre_ids: [18, 28, 80, 53],
    tr: {
      title: "Kara Şövalye",
      overview:
        "Batman, Teğmen Gordon ve Savcı Harvey Dent, Gotham şehrini kaosa sürükleyen Joker'e karşı mücadele eder.",
    },
    en: {
      title: "The Dark Knight",
      overview:
        "Batman raises the stakes in his war on crime as the Joker unleashes chaos on the people of Gotham.",
    },
  },
  {
    key: "movie_238",
    isCompleted: false,
    isWatchlist: true,
    rating: 0,
    watchCount: 0,
    runtime: 175,
    updatedAt: 1735000001000,
    providers: [8],
    media_type: "movie",
    id: 238,
    poster_path: "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",
    vote_average: 8.7,
    vote_count: 20600,
    release_date: "1972-03-14",
    genre_ids: [18, 80],
    tr: {
      title: "Baba",
      overview:
        "Corleone ailesinin reisi Vito Corleone, yeraltı dünyasındaki gücünü istemeden en küçük oğlu Michael'a devretmeye hazırlanır.",
    },
    en: {
      title: "The Godfather",
      overview:
        "Spanning the years 1945 to 1955, the aging patriarch of an organized crime dynasty transfers control to his reluctant son.",
    },
  },
];

// Stored records intentionally keep Turkish values (demonstrating display-time EN translation
// without rewriting stored IndexedDB records).
const STORED_DEMO_LOGS = DEMO_CATALOG.map((entry) => ({
  key: entry.key,
  log: {
    isCompleted: entry.isCompleted,
    isWatchlist: entry.isWatchlist,
    rating: entry.rating,
    watchCount: entry.watchCount,
    runtime: entry.runtime,
    updatedAt: entry.updatedAt,
    providers: entry.providers,
    itemData: {
      id: entry.id,
      media_type: entry.media_type,
      ...(entry.tr.title ? { title: entry.tr.title } : {}),
      ...(entry.tr.name ? { name: entry.tr.name } : {}),
      overview: entry.tr.overview,
      poster_path: entry.poster_path,
      vote_average: entry.vote_average,
      vote_count: entry.vote_count,
      ...(entry.release_date ? { release_date: entry.release_date } : {}),
      ...(entry.first_air_date ? { first_air_date: entry.first_air_date } : {}),
      genre_ids: entry.genre_ids,
    },
  },
}));

function buildItemForLang(entry, isEn) {
  const loc = isEn ? entry.en : entry.tr;
  return {
    id: entry.id,
    media_type: entry.media_type,
    ...(loc.title ? { title: loc.title } : {}),
    ...(loc.name ? { name: loc.name } : {}),
    overview: loc.overview,
    poster_path: entry.poster_path,
    vote_average: entry.vote_average,
    vote_count: entry.vote_count,
    ...(entry.release_date ? { release_date: entry.release_date } : {}),
    ...(entry.first_air_date ? { first_air_date: entry.first_air_date } : {}),
    genre_ids: entry.genre_ids,
    runtime: entry.runtime,
  };
}

function findChromiumExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }

  const pwCacheDir = path.join(os.homedir(), ".cache", "ms-playwright");
  if (fs.existsSync(pwCacheDir)) {
    const entries = fs.readdirSync(pwCacheDir).sort().reverse();
    for (const entry of entries) {
      if (entry.startsWith("chromium-")) {
        const candidate = path.join(
          pwCacheDir,
          entry,
          "chrome-linux64",
          "chrome",
        );
        if (fs.existsSync(candidate)) return candidate;
      }
      if (entry.startsWith("chromium_headless_shell-")) {
        const candidate = path.join(
          pwCacheDir,
          entry,
          "chrome-headless-shell-linux64",
          "chrome-headless-shell",
        );
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }

  for (const bin of [
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/brave",
  ]) {
    if (fs.existsSync(bin)) return bin;
  }

  return undefined;
}

async function waitForPageReady(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const imgs = Array.from(document.querySelectorAll("img"));
    await Promise.all(
      imgs.map((img) => {
        if (img.complete && img.naturalWidth > 0) return Promise.resolve();
        return new Promise((resolve) => {
          const timer = setTimeout(resolve, 6000);
          img.addEventListener(
            "load",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
          img.addEventListener(
            "error",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
      }),
    );
  });
  await page.waitForTimeout(350);
}

async function assertNoHorizontalOverflow(page, label) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  if (scrollWidth > innerWidth) {
    throw new Error(
      `Horizontal overflow on ${label}: scrollWidth=${scrollWidth} > innerWidth=${innerWidth}`,
    );
  }
  console.log(`  ✓ No horizontal overflow on ${label} (${scrollWidth}/${innerWidth})`);
}

async function installTmdbDemoMocks(page) {
  await page.route("**/api/tmdb**", async (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.searchParams.get("endpoint") || "";
    const isEn = url.searchParams.get("language") === "en-US";
    const allItems = DEMO_CATALOG.map((e) => buildItemForLang(e, isEn));

    if (endpoint.startsWith("/watch/providers/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: [
            { provider_id: 8, provider_name: "Netflix", logo_path: "" },
            { provider_id: 119, provider_name: "Amazon Prime Video", logo_path: "" },
            { provider_id: 337, provider_name: "Disney Plus", logo_path: "" },
            { provider_id: 1899, provider_name: "Max", logo_path: "" },
          ],
        }),
      });
    }

    if (endpoint === "/movie/now_playing") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: [],
          total_pages: 1,
          total_results: 0,
        }),
      });
    }

    if (endpoint === "/movie/upcoming") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: allItems.filter((i) => i.media_type === "movie").slice(0, 6),
          total_pages: 1,
          total_results: 6,
        }),
      });
    }

    // Match individual /{type}/{id} requests (for DetailDrawer + display-time localization)
    const itemMatch = /^\/(movie|tv)\/(\d+)$/.exec(endpoint);
    if (itemMatch) {
      const targetType = itemMatch[1];
      const targetId = Number(itemMatch[2]);
      const entry = DEMO_CATALOG.find(
        (e) => e.media_type === targetType && e.id === targetId,
      );
      if (entry) {
        const base = buildItemForLang(entry, isEn);
        const loc = isEn ? entry.en : entry.tr;
        if (entry.id === 157336) {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ...base,
              imdb_id: "tt0816692",
              genres: loc.genres,
              credits: {
                crew: [{ id: 525, name: "Christopher Nolan", job: "Director" }],
                cast: [
                  { id: 10297, name: "Matthew McConaughey", character: "Cooper", profile_path: null },
                  { id: 1813, name: "Anne Hathaway", character: "Brand", profile_path: null },
                  { id: 83002, name: "Jessica Chastain", character: "Murph", profile_path: null },
                ],
              },
              "watch/providers": {
                results: {
                  TR: {
                    link: "https://www.themoviedb.org/movie/157336/watch?locale=TR",
                    flatrate: [],
                  },
                },
              },
              recommendations: {
                results: allItems.slice(1, 7),
              },
              videos: { results: [] },
            }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(base),
        });
      }
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        results: allItems,
        total_pages: 1,
        total_results: allItems.length,
      }),
    });
  });
}

function buildLocalizedCacheForLang(lang) {
  const isEn = lang === "en";
  const entries = {};
  for (const entry of DEMO_CATALOG) {
    const loc = isEn ? entry.en : entry.tr;
    entries[entry.key] = {
      ...(loc.title ? { title: loc.title } : {}),
      ...(loc.name ? { name: loc.name } : {}),
      ...(loc.overview ? { overview: loc.overview } : {}),
    };
  }
  return entries;
}

async function seedDemoIndexedDb(page, targetLang) {
  const l10nData = buildLocalizedCacheForLang(targetLang);
  await page.evaluate(
    async ({ records, lang, l10nEntries }) => {
      localStorage.setItem("backstory_local_mode", "1");
      localStorage.setItem("backstory-lang", lang);
      localStorage.setItem("backstory-landing-lang", lang);
      localStorage.setItem("backstory-theme-mode", "dark");
      localStorage.setItem("backstory-accent-color", "#e29a48");
      sessionStorage.setItem("backstory_local_banner_dismissed", "1");
      sessionStorage.removeItem("backstory_tmdb_l10n:tr");
      sessionStorage.removeItem("backstory_tmdb_l10n:en");
      sessionStorage.setItem(
        `backstory_tmdb_l10n:${lang}`,
        JSON.stringify({ sessionKey: "local", data: l10nEntries }),
      );

      await new Promise((resolve, reject) => {
        const req = window.indexedDB.open("backstory_local_db", 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("media_logs")) {
            db.createObjectStore("media_logs", { keyPath: "key" });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("media_logs", "readwrite");
          const store = tx.objectStore("media_logs");
          store.clear();
          for (const rec of records) {
            store.put(rec);
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    },
    { records: STORED_DEMO_LOGS, lang: targetLang, l10nEntries: l10nData },
  );
}

async function captureAppShotsForLang(browser, lang) {
  const isEn = lang === "en";
  console.log(`Capturing local-mode app screenshots [${lang.toUpperCase()}]...`);

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "dark",
  });
  const page = await context.newPage();
  await page.route("https://*.supabase.co/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await installTmdbDemoMocks(page);

  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await seedDemoIndexedDb(page, lang);
  await page.reload({ waitUntil: "networkidle" });

  await page.waitForTimeout(300);

  // 1. Watched Library (Desktop 1440)
  const watchedTabName = isEn ? "Watched" : "İzlediklerim";
  const watchedHeading = isEn ? "Watched (" : "İzlediklerin (";
  await page.getByRole("button", { name: watchedTabName, exact: true }).click();
  await page.waitForSelector(`h2:has-text("${watchedHeading}")`);
  if (isEn) {
    await page.waitForSelector('h3:has-text("Interstellar")', { timeout: 20000 });
    await page.waitForSelector('h3:has-text("Parasite")', { timeout: 20000 });
    await page.waitForSelector('h3:has-text("Inception")', { timeout: 20000 });
    await page.waitForSelector('h3:has-text("Fight Club")', { timeout: 20000 });
  }
  await waitForPageReady(page);
  await assertNoHorizontalOverflow(page, `app-library-${lang}-desktop`);
  await page.screenshot({
    path: path.join(OUT_DIR, `app-library-${lang}-desktop.jpg`),
    type: "jpeg",
    quality: 74,
  });
  console.log(`  Saved public/screenshots/app-library-${lang}-desktop.jpg`);

  // OpenGraph image (1200x750) from English library with the new logo
  if (isEn) {
    await page.setViewportSize({ width: 1200, height: 750 });
    await waitForPageReady(page);
    await page.screenshot({
      path: OG_OUT_PATH,
      type: "jpeg",
      quality: 80,
    });
    console.log("  Saved public/og.jpg (1200x750)");
    await page.setViewportSize({ width: 1440, height: 900 });
    await waitForPageReady(page);
  }

  // 2. Detail Drawer & Watchlist (EN only — used in README)
  if (isEn) {
    const heroTitle = "Interstellar";
    const openAria = `Open details for ${heroTitle}`;
    await page.getByRole("button", { name: openAria }).first().click();
    await page.waitForSelector(`#detail-drawer-title`, { timeout: 15000 });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, "app-detail-en-desktop.jpg"),
      type: "jpeg",
      quality: 80,
    });
    console.log("  Saved public/screenshots/app-detail-en-desktop.jpg");

    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);

    await page.getByRole("button", { name: "Watchlist", exact: true }).click();
    await page.waitForSelector('h2:has-text("Watchlist (")');
    await page.waitForSelector('h3:has-text("Dune: Part Two")', { timeout: 20000 });
    await waitForPageReady(page);
    await assertNoHorizontalOverflow(page, "app-watchlist-en-desktop");
    await page.screenshot({
      path: path.join(OUT_DIR, "app-watchlist-en-desktop.jpg"),
      type: "jpeg",
      quality: 75,
    });
    console.log("  Saved public/screenshots/app-watchlist-en-desktop.jpg");
  }

  // 3. Stats Dashboard (Desktop 1440, TR & EN — used on LandingPage and README)
  const statsTabName = isEn ? "Stats" : "İstatistikler";
  await page.getByRole("button", { name: statsTabName, exact: true }).click();
  await page.waitForSelector(`h2:has-text("${statsTabName}")`);
  await waitForPageReady(page);
  await assertNoHorizontalOverflow(page, `app-stats-${lang}-desktop`);
  await page.screenshot({
    path: path.join(OUT_DIR, `app-stats-${lang}-desktop.jpg`),
    type: "jpeg",
    quality: 75,
  });
  console.log(`  Saved public/screenshots/app-stats-${lang}-desktop.jpg`);

  await context.close();
}

async function captureLandingShots(browser) {
  console.log("Capturing landing page screenshot (EN, desktop 1440)...");
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "dark",
  });
  const page = await context.newPage();

  await page.route("https://*.supabase.co/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );

  await page.addInitScript(() => {
    localStorage.removeItem("backstory_local_mode");
    localStorage.setItem("backstory-lang", "en");
    localStorage.setItem("backstory-landing-lang", "en");
    localStorage.setItem("backstory-theme-mode", "dark");
    localStorage.setItem("backstory-accent-color", "#e29a48");
  });

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.waitForSelector('h1:has-text("A personal movie")');
  await waitForPageReady(page);
  await assertNoHorizontalOverflow(page, "landing-en-desktop");

  await page.screenshot({
    path: path.join(OUT_DIR, "landing-en-desktop.jpg"),
    type: "jpeg",
    quality: 82,
  });
  console.log("  Saved public/screenshots/landing-en-desktop.jpg");

  await context.close();
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const executablePath = findChromiumExecutable();
  if (!executablePath) {
    throw new Error(
      "No Chromium/Chrome/Brave executable found. Run `npx playwright install chromium` or set CHROME_PATH.",
    );
  }
  console.log(`Using browser: ${executablePath}`);

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  try {
    if (onlyMode === "all" || onlyMode === "app") {
      await captureAppShotsForLang(browser, "tr");
      await captureAppShotsForLang(browser, "en");
    }
    if (onlyMode === "all" || onlyMode === "landing") {
      await captureLandingShots(browser);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
