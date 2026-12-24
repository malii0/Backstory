import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filterAndSortPersonCredits, type PersonCredit } from "../lib/filmography";

describe("person filmography filtering and sorting", () => {
  it("hides documentaries, talk shows, self appearances, making-of, and barely voted titles", () => {
    const cast: PersonCredit[] = [
      {
        id: 1,
        title: "Interstellar",
        media_type: "movie",
        character: "Cooper",
        genre_ids: [12, 18, 878],
        vote_average: 8.4,
        vote_count: 35000,
        popularity: 95,
      },
      {
        id: 2,
        title: "The Making of Interstellar",
        media_type: "movie",
        character: "Himself",
        genre_ids: [99],
        vote_average: 9.5,
        vote_count: 120,
        popularity: 40,
      },
      {
        id: 3,
        name: "The Tonight Show Starring Jimmy Fallon",
        media_type: "tv",
        character: "Self - Guest",
        genre_ids: [10767, 35],
        vote_average: 7.0,
        vote_count: 400,
        popularity: 80,
      },
      {
        id: 4,
        title: "Student Short Film",
        media_type: "movie",
        character: "Lead",
        genre_ids: [18],
        vote_average: 10.0,
        vote_count: 2,
        popularity: 1,
      },
      {
        id: 5,
        title: "Dallas Buyers Club",
        media_type: "movie",
        character: "Ron Woodroof",
        genre_ids: [18, 36],
        vote_average: 7.9,
        vote_count: 8500,
        popularity: 45,
      },
      {
        id: 6,
        title: "Oscars Tribute Special",
        media_type: "movie",
        character: "Self",
        genre_ids: [18],
        vote_average: 8.5,
        vote_count: 90,
        popularity: 20,
      },
      {
        id: 7,
        title: "DVD Bonus Feature",
        media_type: "movie",
        character: "Lead",
        genre_ids: [18],
        video: true,
        vote_average: 9.0,
        vote_count: 50,
        popularity: 15,
      },
    ];

    const result = filterAndSortPersonCredits({ cast }, "Actor");
    assert.deepEqual(
      result.map((r) => r.id),
      [1, 5],
    );
  });

  it("sorts director credits by popularity and vote count rather than raw vote average", () => {
    const crew: PersonCredit[] = [
      {
        id: 10,
        title: "Obscure Festival Film",
        job: "Director",
        media_type: "movie",
        genre_ids: [18],
        vote_average: 9.8,
        vote_count: 30,
        popularity: 4,
      },
      {
        id: 11,
        title: "Inception",
        job: "Director",
        media_type: "movie",
        genre_ids: [28, 878],
        vote_average: 8.4,
        vote_count: 36000,
        popularity: 92,
      },
      {
        id: 12,
        title: "Doodlebug",
        job: "Director",
        media_type: "movie",
        genre_ids: [14, 53],
        vote_average: 7.1,
        vote_count: 600,
        popularity: 10,
      },
      {
        id: 13,
        title: "Oppenheimer",
        job: "Director",
        media_type: "movie",
        genre_ids: [18, 36],
        vote_average: 8.1,
        vote_count: 9500,
        popularity: 110,
      },
      {
        id: 14,
        title: "Tiny Short",
        job: "Director",
        media_type: "movie",
        genre_ids: [18],
        vote_average: 10.0,
        vote_count: 3,
        popularity: 1,
      },
    ];

    const result = filterAndSortPersonCredits({ crew }, "Director");
    assert.deepEqual(
      result.map((r) => r.id),
      [11, 13, 12, 10],
    );
  });
});
