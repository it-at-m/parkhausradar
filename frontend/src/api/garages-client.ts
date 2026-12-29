import type {
  DatastreamType,
  FrostCollection,
  FrostDatastream,
  FrostObservation,
  FrostThing,
} from "@/api/frost";
import type { Garage, Measurement } from "@/types/Garage";
import type { GarageHistory } from "@/util/garageTrend";

import { defaultResponseHandler, getConfig } from "@/api/fetch-utils";
import {
  FROST_THINGS_PATH,
  garageHistoriesQuery,
  garageHistoryQuery,
  garagesQuery,
} from "@/api/frost";

// Requests on unstable connections can stall indefinitely, which would hold back every later refresh
const GARAGES_REQUEST_TIMEOUT_MS = 20_000;

export async function getGarages(): Promise<Garage[]> {
  const response = await fetch(`${FROST_THINGS_PATH}?${garagesQuery()}`, {
    ...getConfig(),
    signal: AbortSignal.timeout(GARAGES_REQUEST_TIMEOUT_MS),
  });
  defaultResponseHandler(response, "Parkhäuser konnten nicht geladen werden.");
  const collection: FrostCollection<FrostThing> = await response.json();
  return toGarages(collection.value);
}

/**
 * The counts of one garage since the given time, oldest first. Fails if the garage does not exist exactly once or
 * its datastreams do not match the model of the collector.
 */
export async function getGarageHistory(
  pNumber: string,
  since: Date
): Promise<GarageHistory> {
  const response = await fetch(
    `${FROST_THINGS_PATH}?${garageHistoryQuery(pNumber, since)}`,
    {
      ...getConfig(),
      signal: AbortSignal.timeout(GARAGES_REQUEST_TIMEOUT_MS),
    }
  );
  defaultResponseHandler(
    response,
    "Verlauf des Parkhauses konnte nicht geladen werden."
  );
  const collection: FrostCollection<Pick<FrostThing, "Datastreams">> =
    await response.json();
  const [thing] = collection.value;
  if (!thing || collection.value.length !== 1) {
    throw new Error(
      `${pNumber}: expected exactly one garage, got ${collection.value.length}`
    );
  }
  return toHistory(pNumber, thing.Datastreams);
}

/**
 * The counts of all garages by P-number since the given time, oldest first.
 * Garages that do not match the model of the collector are left out.
 */
export async function getGarageHistories(
  since: Date
): Promise<Map<string, GarageHistory>> {
  const response = await fetch(
    `${FROST_THINGS_PATH}?${garageHistoriesQuery(since)}`,
    {
      ...getConfig(),
      signal: AbortSignal.timeout(GARAGES_REQUEST_TIMEOUT_MS),
    }
  );
  defaultResponseHandler(
    response,
    "Verlauf der Parkhäuser konnte nicht geladen werden."
  );
  const collection: FrostCollection<
    Pick<FrostThing, "properties" | "Datastreams">
  > = await response.json();
  const histories = new Map<string, GarageHistory>();
  for (const { properties, Datastreams } of collection.value) {
    try {
      histories.set(
        properties.pNumber,
        toHistory(properties.pNumber, Datastreams)
      );
    } catch (error) {
      console.debug(error);
    }
  }
  return histories;
}

function toHistory(
  pNumber: string,
  datastreams: FrostDatastream[]
): GarageHistory {
  const measurements = (type: DatastreamType) =>
    datastreamOfType(pNumber, datastreams, type).Observations.map(
      (observation) => toMeasurement(pNumber, type, observation)
    );
  return {
    freeSpaces: measurements("freeSpaces"),
    capacity: measurements("capacity"),
  };
}

export function toGarages(things: FrostThing[]): Garage[] {
  const garages: Garage[] = [];
  for (const thing of things) {
    try {
      garages.push(toGarage(thing));
    } catch (error) {
      console.debug(error);
    }
  }
  // An empty map would look like a working app without garages, so loading has to fail visibly
  if (things.length > 0 && garages.length === 0) {
    throw new Error("None of the garages match the model of the collector");
  }
  return garages;
}

/**
 * Translates a FROST Thing into the app's model, so no other part of the app depends on the SensorThings structure.
 * Things that do not match the model written by the collector are rejected instead of being shown incompletely.
 */
export function toGarage(thing: FrostThing): Garage {
  const { pNumber, address, operatorUrl } = thing.properties;
  const garages = thing.Locations.filter((l) => l.properties.type === "garage");
  const [garage] = garages;
  if (!garage || garages.length !== 1) {
    throw new Error(
      `${pNumber}: expected exactly one garage location, got ${garages.length}`
    );
  }
  const unknownLocation = thing.Locations.find(
    (l) => l.properties.type !== "garage" && l.properties.type !== "entrance"
  );
  if (unknownLocation) {
    throw new Error(
      `${pNumber}: unknown location type ${unknownLocation.properties.type}`
    );
  }
  const unknownDatastream = thing.Datastreams.find(
    (d) =>
      d.properties.type !== "freeSpaces" && d.properties.type !== "capacity"
  );
  if (unknownDatastream) {
    throw new Error(
      `${pNumber}: unknown datastream type ${unknownDatastream.properties.type}`
    );
  }

  // The collector prefixes names with the P-number to keep them unique in FROST, users only need the name
  const namePrefix = `${pNumber} `;
  if (!thing.name.startsWith(namePrefix)) {
    throw new Error(`${pNumber}: name "${thing.name}" lacks its P-number`);
  }
  const name = thing.name.slice(namePrefix.length).trim();
  if (!name) {
    throw new Error(
      `${pNumber}: name "${thing.name}" has nothing besides its P-number`
    );
  }

  if (operatorUrl !== null && !isWebUrl(operatorUrl)) {
    throw new Error(`${pNumber}: operatorUrl "${operatorUrl}" is no web URL`);
  }

  return {
    pNumber,
    name,
    address,
    operatorUrl,
    location: garage.location.coordinates,
    entrances: thing.Locations.filter(
      (l) => l.properties.type === "entrance"
    ).map((l) => l.location.coordinates),
    freeSpaces: latestMeasurement(pNumber, thing.Datastreams, "freeSpaces"),
    capacity: latestMeasurement(pNumber, thing.Datastreams, "capacity"),
  };
}

// URL.canParse is missing before Safari 17, the build targets Safari 16.4
function isWebUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === "https:" || url.protocol === "http:";
}

function latestMeasurement(
  pNumber: string,
  datastreams: FrostDatastream[],
  type: DatastreamType
): Measurement | null {
  const [observation] = datastreamOfType(
    pNumber,
    datastreams,
    type
  ).Observations;
  return observation ? toMeasurement(pNumber, type, observation) : null;
}

function datastreamOfType(
  pNumber: string,
  datastreams: FrostDatastream[],
  type: DatastreamType
): FrostDatastream {
  const matching = datastreams.filter((d) => d.properties.type === type);
  const [datastream] = matching;
  if (!datastream || matching.length !== 1) {
    throw new Error(
      `${pNumber}: expected exactly one ${type} datastream, got ${matching.length}`
    );
  }
  return datastream;
}

function toMeasurement(
  pNumber: string,
  type: DatastreamType,
  observation: FrostObservation
): Measurement {
  const measuredAt = new Date(observation.phenomenonTime);
  if (Number.isNaN(measuredAt.getTime())) {
    throw new Error(
      `${pNumber}: ${type} has the invalid phenomenonTime ${observation.phenomenonTime}`
    );
  }
  return { value: observation.result, measuredAt };
}
