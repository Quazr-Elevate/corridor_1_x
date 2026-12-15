"use client";

import Link from "next/link";
import { motion, type MotionProps } from "framer-motion";
import { Button } from "@/components/ui/Button";

// Keep colour and opacity under CSS control. Motion continues from the
// current spring velocity when a second tap interrupts the release.
export const press = {
  whileTap: { scale: 0.976, transition: { type: "spring", stiffness: 1800, damping: 75 } },
  transition: { type: "spring", stiffness: 625, damping: 34 },
} satisfies MotionProps;

export const PressLink = motion.create(Link);
export const PressButton = motion.create(Button);
