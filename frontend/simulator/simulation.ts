// Simulated parking garages for local development, answered by the dev server instead of the FROST-Server.
// Every start assigns the main data quality cases to randomly chosen garages, so no fault sticks to one garage.
import type { FrostDatastream, FrostThing } from "../src/api/frost.ts";

export interface SimulatedGarage {
  pNumber: string;
  name: string;
  operatorUrl: string | null;
  capacity: number;
  location: [number, number];
  entrances: [number, number][];
}

export type Scenario =
  | "normal"
  | "frozen"
  | "freeAboveCapacity"
  | "changingCapacity"
  | "full"
  | "emptying";

export const FAULT_SCENARIOS: Scenario[] = [
  "frozen",
  "freeAboveCapacity",
  "changingCapacity",
  "full",
  "emptying",
];

interface Reading {
  free: number;
  capacity: number;
  measuredAt: Date;
}

interface GarageState {
  scenario: Scenario;
  /** Oldest first, the last one is the latest */
  readings: Reading[];
}

// Long enough for the trend in the details, which compares with the counts of half an hour ago
const HISTORY_MINUTES = 40;
const MINUTE_MS = 60_000;
// Spaces a filling garage loses and an emptying garage gains per minute, enough for a trend in the details
const SPACES_PER_MINUTE = 2;

type FrostHistory = Pick<FrostThing, "properties" | "Datastreams">;

export interface Simulation {
  readonly scenarios: Record<string, Scenario>;
  tick(now: Date): void;
  things(): FrostThing[];
  /** Answers the history queries for one or all garages, empty for an unknown garage like FROST */
  history(since: Date, pNumber?: string): FrostHistory[];
}

export function assignScenarios(
  garages: SimulatedGarage[],
  random: () => number
): Record<string, Scenario> {
  const shuffled = garages.map((garage) => garage.pNumber);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j] as string, shuffled[i] as string];
  }
  return Object.fromEntries(
    shuffled.map((pNumber, index) => [
      pNumber,
      FAULT_SCENARIOS[index] ?? "normal",
    ])
  );
}

// Typical occupancy over the day in the city centre: low at night, highest in the afternoon
function occupancyAt(date: Date): number {
  const hour = date.getHours() + date.getMinutes() / 60;
  return 0.15 + 0.7 * Math.exp(-(((hour - 14.5) / 4) ** 2));
}

function reportedCapacity(
  scenario: Scenario,
  capacity: number,
  now: Date
): number {
  if (scenario !== "changingCapacity") {
    return capacity;
  }
  // Some spaces are rented out over night, so the reported capacity shrinks
  const hour = now.getHours();
  return hour >= 20 || hour < 7 ? Math.round(capacity * 0.6) : capacity;
}

function latestReading(state: GarageState): Reading {
  return state.readings.at(-1) as Reading;
}

function nextFree(
  state: GarageState,
  capacity: number,
  now: Date,
  random: () => number
): number {
  const typical = Math.round(
    capacity * (1 - occupancyAt(now)) + (random() - 0.5) * 6
  );
  const { free } = latestReading(state);
  switch (state.scenario) {
    case "normal":
    case "changingCapacity":
      return Math.min(Math.max(typical, 0), capacity);
    case "full":
      return Math.max(free - SPACES_PER_MINUTE, 0);
    case "emptying":
      return Math.min(free + SPACES_PER_MINUTE, capacity);
    case "frozen":
      return free;
    case "freeAboveCapacity":
      return capacity * 2 + 143;
  }
}

export function createSimulation(
  garages: SimulatedGarage[],
  start: Date,
  random: () => number = Math.random
): Simulation {
  const scenarios = assignScenarios(garages, random);
  // Starts in the past, so the details show a trend right away
  const historyStart = new Date(start.getTime() - HISTORY_MINUTES * MINUTE_MS);
  const states = new Map<string, GarageState>(
    garages.map((garage) => {
      const scenario = scenarios[garage.pNumber] as Scenario;
      const capacity = reportedCapacity(
        scenario,
        garage.capacity,
        historyStart
      );
      const typicalFree = Math.round(
        capacity * (1 - occupancyAt(historyStart))
      );
      const initialFree = {
        normal: typicalFree,
        changingCapacity: typicalFree,
        // Still 20 spaces at the start, which it then fills up
        full: Math.min(20 + SPACES_PER_MINUTE * HISTORY_MINUTES, capacity),
        // Nearly full when the history starts, so it keeps emptying for a while after the start
        emptying: Math.min(10, capacity),
        frozen: Math.round(capacity * 0.4),
        freeAboveCapacity: capacity * 2 + 143,
      }[scenario];
      return [
        garage.pNumber,
        {
          scenario,
          readings: [{ free: initialFree, capacity, measuredAt: historyStart }],
        },
      ];
    })
  );

  function tick(now: Date): void {
    for (const garage of garages) {
      const state = states.get(garage.pNumber) as GarageState;
      const capacity = reportedCapacity(state.scenario, garage.capacity, now);
      const free = nextFree(state, capacity, now, random);
      const oldest = now.getTime() - HISTORY_MINUTES * MINUTE_MS;
      state.readings = [
        ...state.readings.filter(
          ({ measuredAt }) => measuredAt.getTime() >= oldest
        ),
        { free, capacity, measuredAt: now },
      ];
    }
  }

  for (let minute = 1; minute <= HISTORY_MINUTES; minute++) {
    tick(new Date(historyStart.getTime() + minute * MINUTE_MS));
  }

  function history(since: Date, pNumber?: string): FrostHistory[] {
    return garages
      .filter((garage) => pNumber === undefined || garage.pNumber === pNumber)
      .map((garage) => ({
        properties: thingProperties(garage),
        Datastreams: datastreams(
          (states.get(garage.pNumber) as GarageState).readings.filter(
            ({ measuredAt }) => measuredAt >= since
          )
        ),
      }));
  }

  function datastreams(readings: Reading[]): FrostDatastream[] {
    return (["freeSpaces", "capacity"] as const).map((type) => ({
      properties: { type },
      Observations: readings.map((reading) => ({
        phenomenonTime: reading.measuredAt.toISOString(),
        result: type === "freeSpaces" ? reading.free : reading.capacity,
      })),
    }));
  }

  function thingProperties(garage: SimulatedGarage): FrostThing["properties"] {
    return {
      pNumber: garage.pNumber,
      address: null,
      operatorUrl: garage.operatorUrl,
    };
  }

  function things(): FrostThing[] {
    return garages.map((garage, index) => {
      const state = states.get(garage.pNumber) as GarageState;
      return {
        "@iot.id": index + 1,
        name: `${garage.pNumber} ${garage.name}`,
        properties: thingProperties(garage),
        Locations: [
          {
            name: `${garage.pNumber} Parkhaus`,
            location: { type: "Point", coordinates: garage.location },
            properties: { type: "garage" },
          },
          ...garage.entrances.map((coordinates, entranceIndex) => ({
            name: `${garage.pNumber} Einfahrt ${entranceIndex + 1}`,
            location: { type: "Point" as const, coordinates },
            properties: { type: "entrance" as const },
          })),
        ],
        Datastreams: datastreams([latestReading(state)]),
      };
    });
  }

  return { scenarios, tick, things, history };
}
