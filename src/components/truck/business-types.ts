import { CakeSlice, Citrus, Coffee, CupSoda, IceCreamCone, Sandwich, Store, type LucideIcon } from "lucide-react";
import type { BusinessType } from "@/lib/validation";

/** أنواع العربات: التسجيل و«منيو جاهز» من نفس القائمة. slug = بداية الرابط المقترح */
export const TRUCK_TYPES: { value: BusinessType; label: string; icon: LucideIcon; slug: string }[] = [
  { value: "burger", label: "برجر", icon: Sandwich, slug: "burger" },
  { value: "tea_karak", label: "شاي وكرك", icon: CupSoda, slug: "karak" },
  { value: "coffee", label: "قهوة", icon: Coffee, slug: "coffee" },
  { value: "ice_cream", label: "آيس كريم", icon: IceCreamCone, slug: "icecream" },
  { value: "juice", label: "عصير", icon: Citrus, slug: "juice" },
  { value: "desserts", label: "حلا", icon: CakeSlice, slug: "sweets" },
  { value: "other", label: "غيره", icon: Store, slug: "truck" },
];
