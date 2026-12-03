/** The body styles a vehicle can have: each has a 3D model (src/components/vehicle) and decides the vehicle's `kind`; `noun` names one nobody named (My cruiser). Shared by the app and the server. */
export const BODIES = {
  scooter: { label: "Scooter", noun: "scooter", wheels: 2, kind: "scooter" },
  commuter: { label: "Commuter", noun: "bike", wheels: 2, kind: "bike" },
  cruiser: { label: "Cruiser", noun: "cruiser", wheels: 2, kind: "bike" },
  sport: { label: "Sports", noun: "sports bike", wheels: 2, kind: "bike" },
  adventure: { label: "Adventure", noun: "adventure bike", wheels: 2, kind: "bike" },
  hatchback: { label: "Hatchback", noun: "hatchback", wheels: 4, kind: "car" },
  sedan: { label: "Sedan", noun: "sedan", wheels: 4, kind: "car" },
  suv: { label: "SUV", noun: "SUV", wheels: 4, kind: "car" },
} as const;
export type Body = keyof typeof BODIES;

/** A rider has a handful of vehicles; this is far more than anyone keeps. It bounds every read of an account's vehicles. */
export const MAX_VEHICLES = 50;

/** The shape to show a vehicle in: its own, or for one set up before shapes existed, the nearest to its kind. */
export const bodyOf = (v: { body?: Body; kind: string }): Body => v.body ?? (v.kind === "car" ? "hatchback" : v.kind === "scooter" ? "scooter" : "commuter");

/** What a vehicle wears before it has a colour: bare silver. */
export const PRIMER = "#b9bcc0";

/** The paints the form offers, with their names; any other colour is the rider's own. */
export const PAINTS = [
  ["#16171a", "Black"], ["#f3f2ee", "White"], ["#b9bcc0", "Silver"], ["#5d6268", "Grey"], ["#b3261e", "Red"], ["#7a1f2b", "Maroon"],
  ["#1f4e8c", "Blue"], ["#2c5a4a", "Green"], ["#e2a400", "Yellow"], ["#d4601a", "Orange"],
] as const;

/** The paint a new vehicle starts in, before its rider picks one: black. */
export const PAINT = PAINTS[0][0];

/** What a vehicle's seats are until its rider says otherwise: grey, which shows against the black a new vehicle starts in. */
export const SEAT = "#777a7e";
/** The seats the form offers, with their names; any other colour is the rider's own. */
export const SEATS = [[SEAT, "Grey"], ["#1d1c1b", "Black"], ["#5a3a22", "Brown"], ["#a8794a", "Tan"], ["#7a1f2b", "Maroon"], ["#b3261e", "Red"], ["#d9d2c2", "Cream"]] as const;

/** Whether an account has a vehicle to track: a live one that has been through the add-a-vehicle flow. Until it has, the app shows nothing but that flow. */
export const hasVehicle = (vehicles: { body?: Body; deletedAt?: number }[]) => vehicles.some((v) => !v.deletedAt && !!v.body);

/** A plate as it is kept: capitals, digits, single spaces and hyphens, 14 characters at most (MH 12 AB 1234 is 13). */
export const PLATE_MAX = 14;
/** A plate as it is compared: letters and digits only, the letters a reader swaps for digits made digits. */
export const plateKey = (plate: string) => plate.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/I/g, "1");
export const cleanPlate = (plate: string) => plate.toUpperCase().replace(/[^A-Z0-9 -]/g, "").replace(/\s+/g, " ").trim().slice(0, PLATE_MAX);

export const isHexColor = (s: string) => /^#[0-9a-f]{6}$/i.test(s);
