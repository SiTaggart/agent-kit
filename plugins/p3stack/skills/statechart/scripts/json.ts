export type Json =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json };

export type JsonObject = { readonly [key: string]: Json };

export function isJson(value: unknown): value is Json {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "number" ||
    typeof value === "string"
  ) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.every((entry) => isJson(entry));
  }

  if (typeof value === "object") {
    return Object.values(value).every((entry) => isJson(entry));
  }

  return false;
}

export function isString(value: Json): value is string {
  return typeof value === "string";
}

export function isNumber(value: Json): value is number {
  return typeof value === "number";
}

export function isBoolean(value: Json): value is boolean {
  return typeof value === "boolean";
}

export function isInteger(value: Json): value is number {
  return isNumber(value) && Number.isInteger(value);
}

export function isJsonObject(value: Json): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isJsonArray(value: Json): value is ReadonlyArray<Json> {
  return Array.isArray(value);
}

export function isStringArray(value: Json): value is Array<string> {
  return isJsonArray(value) && value.every(isString);
}
