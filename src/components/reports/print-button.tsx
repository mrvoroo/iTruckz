"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export const PrintButton = () => <Button size="xl" onClick={() => window.print()}><Printer aria-hidden /> اطبع أو احفظ PDF</Button>;
