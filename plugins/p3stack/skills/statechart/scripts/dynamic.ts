export type ViewResult =
  | null
  | boolean
  | number
  | string
  | bigint
  | symbol
  | undefined
  | ViewFunction
  | ReadonlyArray<ViewResult>
  | { readonly [key: string]: ViewResult };

export interface ViewFunction {
  <A>(first: A): ViewResult;
  <A, B>(first: A, second: B): ViewResult;
  <A, B, C>(first: A, second: B, third: C): ViewResult;
}

export type ViewRecord = { readonly [key: string]: ViewResult };

export function isViewResult(value: unknown): value is ViewResult {
  return isViewResultSeen(value, new WeakSet());
}

function isViewResultSeen(value: unknown, seen: WeakSet<object>): value is ViewResult {
  if (
    value === null ||
    value === undefined ||
    typeof value === "boolean" ||
    typeof value === "number" ||
    typeof value === "string" ||
    typeof value === "bigint" ||
    typeof value === "symbol" ||
    typeof value === "function"
  ) {
    return true;
  }

  if (typeof value !== "object") {
    return false;
  }

  if (seen.has(value)) {
    return true;
  }

  seen.add(value);

  if (Array.isArray(value)) {
    return value.every((entry) => isViewResultSeen(entry, seen));
  }

  return Object.values(value).every((entry) => isViewResultSeen(entry, seen));
}

export function isViewRecord(value: ViewResult): value is ViewRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isPlainRecord(value: ViewResult): value is ViewRecord {
  if (!isViewRecord(value)) {
    return false;
  }

  const proto = Object.getPrototypeOf(value);

  return proto === Object.prototype || proto === null;
}

export function isViewString(value: ViewResult): value is string {
  return typeof value === "string";
}

export function isViewFunction(value: ViewResult): value is ViewFunction {
  return typeof value === "function";
}

export function isViewSymbol(value: ViewResult): value is symbol {
  return typeof value === "symbol";
}

export function isViewBoolean(value: ViewResult): value is boolean {
  return typeof value === "boolean";
}

export function viewRecord(value: ViewResult): ViewRecord {
  if (!isViewRecord(value)) {
    throw new Error("The view module must be an object.");
  }

  return value;
}
