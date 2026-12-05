import {
  Activity, Apple, Backpack, Baby, BadgeIndianRupee, Banknote, Bath, Beer, Bike, BookOpen, Bone, Brain, Brush,
  Building2, Bus, CakeSlice, Car, CarTaxiFront, Carrot, Cat, ChartLine, CircleParking, Clapperboard, Coffee, Coins,
  CreditCard, Dog, Drama, Droplets, Dumbbell, Film, Fish, Flame, Flower2, Footprints, Fuel, Gamepad2, Gem, Gift,
  Glasses, Globe, GraduationCap, HandCoins, Headphones, Heart, HeartHandshake, HeartPulse, Hospital, Hotel, House,
  KeyRound, Landmark, Laptop, Library, Lightbulb, Luggage, MapPin, Milk, Mountain, Music, NotebookPen, Package,
  Paintbrush, PartyPopper, PawPrint, PenTool, PiggyBank, Pill, Pizza, Plane, Popcorn, Receipt, Repeat, Sandwich,
  School, Scissors, Shield, Ship, Shirt, ShoppingBag, ShoppingBasket, ShoppingCart, ShowerHead, Smartphone, Smile,
  Sofa, Sparkles, SprayCan, Stethoscope, Syringe, Tag, Tent, Ticket, TrainFront, TreePalm, TrendingUp, Truck, Tv,
  Users, Utensils, Wallet, Watch, Wifi, Wine, Wrench, Zap, type LucideIcon,
} from "lucide-react";

/** Curated v2 category icons, grouped for the picker. The key is what the API stores,
 *  so never rename a key once shipped (add a new one instead). */
export interface IconGroup { label: string; icons: [key: string, icon: LucideIcon][] }

export const ICON_GROUPS: IconGroup[] = [
  { label: "Home & bills", icons: [["house", House], ["building", Building2], ["electricity", Lightbulb], ["power", Zap], ["water", Droplets], ["gas", Flame], ["wifi", Wifi], ["phone", Smartphone], ["tv", Tv], ["repairs", Wrench], ["furniture", Sofa], ["rent-key", KeyRound]] },
  { label: "Groceries & food", icons: [["cart", ShoppingCart], ["basket", ShoppingBasket], ["fruit", Apple], ["veggies", Carrot], ["milk", Milk], ["coffee", Coffee], ["dining", Utensils], ["pizza", Pizza], ["snacks", Sandwich], ["beer", Beer], ["wine", Wine], ["dessert", CakeSlice]] },
  { label: "Fuel & transport", icons: [["fuel", Fuel], ["car", Car], ["bike", Bike], ["bus", Bus], ["train", TrainFront], ["flight", Plane], ["taxi", CarTaxiFront], ["parking", CircleParking], ["truck", Truck]] },
  { label: "Family & kids", icons: [["baby", Baby], ["family", Users], ["love", Heart], ["care", HeartHandshake], ["gift", Gift], ["party", PartyPopper], ["school", School], ["school-bag", Backpack]] },
  { label: "Health", icons: [["health", HeartPulse], ["medicine", Pill], ["doctor", Stethoscope], ["hospital", Hospital], ["gym", Dumbbell], ["fitness", Activity], ["vaccine", Syringe], ["wellbeing", Smile]] },
  { label: "Shopping", icons: [["shopping", ShoppingBag], ["clothes", Shirt], ["shoes", Footprints], ["glasses", Glasses], ["watch", Watch], ["jewellery", Gem], ["parcel", Package], ["gadgets", Laptop]] },
  { label: "Fun", icons: [["movies", Film], ["games", Gamepad2], ["music", Music], ["tickets", Ticket], ["popcorn", Popcorn], ["headphones", Headphones], ["streaming", Clapperboard], ["shows", Drama]] },
  { label: "Travel", icons: [["luggage", Luggage], ["trip", MapPin], ["beach", TreePalm], ["camping", Tent], ["hotel", Hotel], ["mountains", Mountain], ["cruise", Ship], ["world", Globe]] },
  { label: "Education", icons: [["graduation", GraduationCap], ["books", BookOpen], ["library", Library], ["course", PenTool], ["learning", Brain], ["notes", NotebookPen]] },
  { label: "Savings & investments", icons: [["savings", PiggyBank], ["bank", Landmark], ["growth", TrendingUp], ["coins", Coins], ["wallet", Wallet], ["rupee", BadgeIndianRupee], ["cash", Banknote], ["insurance", Shield], ["stocks", ChartLine]] },
  { label: "Pets", icons: [["paw", PawPrint], ["dog", Dog], ["cat", Cat], ["fish", Fish], ["pet-food", Bone]] },
  { label: "Personal care", icons: [["haircut", Scissors], ["beauty", Sparkles], ["bath", Bath], ["shower", ShowerHead], ["cleaning", SprayCan], ["grooming", Brush], ["art", Paintbrush], ["flowers", Flower2]] },
  { label: "Other", icons: [["tag", Tag], ["bills", Receipt], ["card", CreditCard], ["loan", HandCoins], ["subscription", Repeat]] },
];

const BY_KEY: Record<string, LucideIcon> = Object.fromEntries(ICON_GROUPS.flatMap((g) => g.icons));

/** Icon for a stored key; unknown keys fall back to a tag so the UI never breaks. */
export const iconFor = (key: string): LucideIcon => BY_KEY[key] ?? Tag;
