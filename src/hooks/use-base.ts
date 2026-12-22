"use client";

import { usePathname } from "next/navigation";

/** بداية روابط العربة في المتصفح: /t/slug على رابط التجربة، وفاضية على دومين العربة نفسه (زي tenantBase على السيرفر) */
export const useBase = () => usePathname().match(/^\/t\/[^/]+/)?.[0] ?? "";
