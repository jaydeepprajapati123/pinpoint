"use client";

// Loaded here because this provider wraps every page, so shared code is set up before anything uses it.
import "@/lib/platform";

export { AuthProvider, useAuth, type Account } from "@pinpoint/core/auth";
