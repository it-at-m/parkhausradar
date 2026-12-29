// Shape of the FROST-Server (SensorThings API) responses used by the app.
// Kept free of other imports, so the dev server simulation can share it.

export const FROST_THINGS_PATH = "/api/frost/v1.1/Things";

export type DatastreamType = "freeSpaces" | "capacity";
export type LocationType = "garage" | "entrance";

export interface FrostObservation {
  phenomenonTime: string;
  result: number;
}

export interface FrostDatastream {
  properties: { type: DatastreamType };
  Observations: FrostObservation[];
}

export interface FrostLocation {
  name: string;
  location: { type: "Point"; coordinates: [number, number] };
  properties: { type: LocationType };
}

export interface FrostThing {
  "@iot.id": number;
  name: string;
  properties: {
    pNumber: string;
    address: string | null;
    operatorUrl: string | null;
  };
  Locations: FrostLocation[];
  Datastreams: FrostDatastream[];
}

export interface FrostCollection<T> {
  value: T[];
}

/**
 * All parking garages with their locations and the latest observation of each datastream in one request.
 * Built with URLSearchParams, because the RefArch gateway re-encodes queries with unencoded characters like "(" or ";".
 */
export function garagesQuery(): URLSearchParams {
  return new URLSearchParams({
    $select: "id,name,properties",
    $top: "1000",
    $expand: [
      "Locations($select=name,location,properties)",
      "Datastreams($select=properties;$expand=Observations($top=1;$orderby=phenomenonTime desc;$select=phenomenonTime,result))",
    ].join(","),
  });
}

// Above the one observation per minute the collector writes, even if it catches up after an outage
const HISTORY_MAX_OBSERVATIONS = 200;

function historyExpand(since: Date): string {
  return `Datastreams($select=properties;$expand=Observations($filter=phenomenonTime ge ${since.toISOString()};$orderby=phenomenonTime asc;$top=${HISTORY_MAX_OBSERVATIONS};$select=phenomenonTime,result))`;
}

/**
 * The observations of both datastreams of one garage since the given time, oldest first
 */
export function garageHistoryQuery(
  pNumber: string,
  since: Date
): URLSearchParams {
  return new URLSearchParams({
    $filter: `properties/pNumber eq '${pNumber.replaceAll("'", "''")}'`,
    $select: "properties",
    $expand: historyExpand(since),
  });
}

/**
 * The same observations of all garages. Only requested while the list is shown, so the query for the map stays small.
 */
export function garageHistoriesQuery(since: Date): URLSearchParams {
  return new URLSearchParams({
    $select: "properties",
    $top: "1000",
    $expand: historyExpand(since),
  });
}
