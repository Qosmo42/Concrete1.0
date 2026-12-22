import { Battery, BookOpen, Box, Citrus, Coffee, Droplet, GlassWater, Package, Shirt, Trash2, Wine, type LucideIcon } from "lucide-react";
import type { Attribute } from "../../../shared/bintruth";
export type Item = { id: string; label: string; icon: LucideIcon; attributes: Attribute[] };
export const ITEMS: Item[] = [
  { id: "paper", label: "Paper", icon: BookOpen, attributes: ["soiled"] },
  { id: "cardboard", label: "Cardboard", icon: Box, attributes: ["soiled"] },
  { id: "carton_composite", label: "Beverage carton", icon: Coffee, attributes: ["has_cap_or_lid"] },
  { id: "glass", label: "Glass", icon: Wine, attributes: ["glass_color", "has_cap_or_lid", "soiled"] },
  { id: "metal_can", label: "Metal can", icon: Package, attributes: ["soiled", "has_cap_or_lid"] },
  { id: "plastic_bottle", label: "Plastic bottle", icon: Droplet, attributes: ["has_cap_or_lid"] },
  { id: "plastic_container", label: "Tray or tub", icon: Package, attributes: ["soiled", "has_cap_or_lid"] },
  { id: "plastic_film_bag", label: "Bag or film", icon: Trash2, attributes: ["soiled"] },
  { id: "food_waste", label: "Food scraps", icon: Citrus, attributes: [] },
  { id: "battery", label: "Battery", icon: Battery, attributes: [] },
  { id: "textile_shoes", label: "Clothes or shoes", icon: Shirt, attributes: [] },
  { id: "other_non_recyclable", label: "Other waste", icon: GlassWater, attributes: [] },
];
export const itemFor = (id: string) => ITEMS.find(item => item.id === id);
export const DEMOS = [
  { id: "pizza", label: "Greasy pizza box", src: "/demo/pizza.jpg" },
  { id: "carton", label: "Drink carton", src: "/demo/carton.jpg" },
  { id: "bottle", label: "Bottle with cap", src: "/demo/bottle.jpg" },
  { id: "yogurt", label: "Food-stained tub", src: "/demo/yogurt.jpg" },
  { id: "battery", label: "Old battery", src: "/demo/battery.jpg" },
  { id: "ambiguous", label: "Blurred photo", src: "/demo/ambiguous.jpg" },
];
