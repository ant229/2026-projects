import type { components } from "./contract";

type Schemas = components["schemas"];

export type Answered = Schemas["AnsweredResponse"];
export type Unsupported = Schemas["UnsupportedResponse"];
export type Info = Schemas["InfoResponse"];
export type SwimResult = Schemas["SwimResult"];
export type Sort = Schemas["SearchFilters"]["sort"];
export type ErrorResponse = Schemas["ErrorResponse"];

/** "unreachable" is the page's own: no usable reply arrived at all. */
export type ErrorCode = Schemas["ErrorBody"]["code"] | "unreachable";
