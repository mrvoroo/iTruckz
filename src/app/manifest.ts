import type { MetadataRoute } from "next";
import { appManifest } from "@/lib/manifest";

// على رابط العربة (karak.itruckz.com) الصفحة الرئيسية هي العربة نفسها
export default function manifest(): MetadataRoute.Manifest {
  return appManifest("/");
}
