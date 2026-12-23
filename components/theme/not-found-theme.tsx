"use client";

import { useLayoutEffect } from "react";
import { applyTheme } from "./use-theme";

/**
 * On the 404 page: puts the light theme back as soon as it mounts. A detail URL of the app with an unknown id passes
 * the path check, so the <head> script may have turned it dark; the NOT_FOUND_MARKER on the page makes applyTheme undo it.
 */
export function NotFoundTheme() {
  useLayoutEffect(applyTheme, []);
  return null;
}
