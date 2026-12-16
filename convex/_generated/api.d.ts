/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as admin from "../admin.js";
import type * as ai from "../ai.js";
import type * as auth from "../auth.js";
import type * as crons from "../crons.js";
import type * as currency from "../currency.js";
import type * as exports from "../exports.js";
import type * as files from "../files.js";
import type * as fillUps from "../fillUps.js";
import type * as http from "../http.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_admin from "../lib/admin.js";
import type * as lib_aiCost from "../lib/aiCost.js";
import type * as lib_currencies from "../lib/currencies.js";
import type * as lib_fuelRead from "../lib/fuelRead.js";
import type * as lib_idempotency from "../lib/idempotency.js";
import type * as lib_mileage from "../lib/mileage.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_rateLimit from "../lib/rateLimit.js";
import type * as lib_restate from "../lib/restate.js";
import type * as lib_stations from "../lib/stations.js";
import type * as lib_upkeep from "../lib/upkeep.js";
import type * as lib_upkeepRead from "../lib/upkeepRead.js";
import type * as lib_vehicleRead from "../lib/vehicleRead.js";
import type * as lib_vehicles from "../lib/vehicles.js";
import type * as migrations from "../migrations.js";
import type * as places from "../places.js";
import type * as settings from "../settings.js";
import type * as stations from "../stations.js";
import type * as unMoney from "../unMoney.js";
import type * as upkeep from "../upkeep.js";
import type * as usage from "../usage.js";
import type * as users from "../users.js";
import type * as vehicles from "../vehicles.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  admin: typeof admin;
  ai: typeof ai;
  auth: typeof auth;
  crons: typeof crons;
  currency: typeof currency;
  exports: typeof exports;
  files: typeof files;
  fillUps: typeof fillUps;
  http: typeof http;
  "lib/access": typeof lib_access;
  "lib/admin": typeof lib_admin;
  "lib/aiCost": typeof lib_aiCost;
  "lib/currencies": typeof lib_currencies;
  "lib/fuelRead": typeof lib_fuelRead;
  "lib/idempotency": typeof lib_idempotency;
  "lib/mileage": typeof lib_mileage;
  "lib/money": typeof lib_money;
  "lib/rateLimit": typeof lib_rateLimit;
  "lib/restate": typeof lib_restate;
  "lib/stations": typeof lib_stations;
  "lib/upkeep": typeof lib_upkeep;
  "lib/upkeepRead": typeof lib_upkeepRead;
  "lib/vehicleRead": typeof lib_vehicleRead;
  "lib/vehicles": typeof lib_vehicles;
  migrations: typeof migrations;
  places: typeof places;
  settings: typeof settings;
  stations: typeof stations;
  unMoney: typeof unMoney;
  upkeep: typeof upkeep;
  usage: typeof usage;
  users: typeof users;
  vehicles: typeof vehicles;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
