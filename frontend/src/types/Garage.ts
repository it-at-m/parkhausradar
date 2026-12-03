export type Coordinates = [longitude: number, latitude: number];

export interface Measurement {
  value: number;
  measuredAt: Date;
}

/** Parking fees in euros, maintained by hand, so they may be outdated */
export interface Prices {
  hourlyRate: number | null;
  dailyMaximum: number | null;
  /** Day the prices were checked on, at midnight UTC */
  asOf: Date;
}

export interface Garage {
  pNumber: string;
  name: string;
  address: string | null;
  operatorUrl: string | null;
  location: Coordinates;
  entrances: Coordinates[];
  /** null if the counting system has not reported a value yet */
  freeSpaces: Measurement | null;
  /** null if the counting system has not reported a value yet */
  capacity: Measurement | null;
  /** null if no prices are maintained for the garage */
  prices: Prices | null;
}
