"use client";

import { useSyncExternalStore } from "react";
import { onSoundChange, soundReady } from "@/lib/sound";

/** الصوت مفتوح؟ يتغيّر لوحده لو المتصفح وقّفه (مكالمة، أو رجوع للصفحة على آيفون) */
export const useSoundReady = () => useSyncExternalStore(onSoundChange, soundReady, () => false);
