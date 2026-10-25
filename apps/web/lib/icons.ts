import {
  Search, Users, AtSign, Mail, Globe, Image, MapPin, Satellite, Plane, Ship, Shield, Flame, Building2, Bitcoin,
  Archive, Send, Flag, BadgeCheck, Lock, Boxes, User, Phone, Network, Link, Video, Briefcase, Hash, type LucideIcon,
} from "lucide-react";
import type { Category, InputType } from "@osint/schema";

export const CATEGORY_ICON: Record<Category, LucideIcon> = {
  search: Search, social: Users, username: AtSign, "email-phone": Mail, "domain-ip": Globe, "image-video": Image,
  geolocation: MapPin, satellite: Satellite, aviation: Plane, maritime: Ship, military: Shield, conflict: Flame,
  companies: Building2, crypto: Bitcoin, archives: Archive, telegram: Send, iran: Flag, verification: BadgeCheck,
  opsec: Lock, frameworks: Boxes,
};

export const INPUT_ICON: Record<InputType, LucideIcon> = {
  username: AtSign, name: User, email: Mail, phone: Phone, domain: Globe, ip: Network, url: Link, image: Image,
  video: Video, coordinates: MapPin, aircraft: Plane, vessel: Ship, company: Briefcase, crypto: Bitcoin, keyword: Hash, telegram: Send,
};
