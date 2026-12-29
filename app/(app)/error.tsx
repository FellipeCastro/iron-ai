"use client";

import { ErrorPanel, type ErrorPageProps } from "@/components/app/error-panel";

/** Errors of the logged-in pages, inside the app layout (header and navigation stay). */
export default function AppError(props: ErrorPageProps) {
  return <ErrorPanel {...props} />;
}
