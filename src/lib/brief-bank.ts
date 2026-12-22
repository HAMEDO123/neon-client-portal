// The questions of the client style brief (lib/brief.ts), asked for on
// 2026-12-07: a link sent to a client before design starts, so the studio knows
// which way the client leans — style, colours, materials, furniture — from
// pictures they pick rather than words they struggle to find.
//
// The questions change with the kind of place. Every picture lives in
// public/brief/<question>-<option>.jpg; `q` is the Pinterest search it was
// picked from (scripts/brief-images), kept so a picture can be found again.

export const SPACE_TYPES = ["apartment", "villa", "restaurant", "cafe", "office", "clinic", "shop", "guestroom"] as const;
export type SpaceType = (typeof SPACE_TYPES)[number];

export const SPACE_LABELS: Record<SpaceType, { en: string; ar: string }> = {
  apartment: { en: "Apartment", ar: "شقة" },
  villa: { en: "Villa", ar: "فيلا" },
  restaurant: { en: "Restaurant", ar: "مطعم" },
  cafe: { en: "Café", ar: "كافيه" },
  office: { en: "Office", ar: "مكتب" },
  clinic: { en: "Clinic", ar: "عيادة" },
  shop: { en: "Shop / showroom", ar: "محل / معرض" },
  guestroom: { en: "Guest room only", ar: "غرفة ضيوف بس" },
};

const HOME: SpaceType[] = ["apartment", "villa"];
// One guest bedroom on its own (2026-12-22): the home style, materials, bed,
// wardrobe and curtains — none of the other rooms.
const GUEST: SpaceType[] = [...HOME, "guestroom"];
const FOOD: SpaceType[] = ["restaurant", "cafe"];
const WORK: SpaceType[] = ["office", "clinic", "shop"];
const ALL: SpaceType[] = [...SPACE_TYPES];

export type BriefOption = {
  id: string;
  en: string;
  ar: string;
  /** Pinterest search the picture came from; an option without one is a word, not a picture. */
  q?: string;
  /** Colour palettes are drawn, not photographed. */
  swatch?: string[];
};

export type BriefQuestion = {
  id: string;
  section: SectionId;
  kind: "pick" | "pair" | "swatch" | "chips" | "text";
  en: string;
  ar: string;
  hintEn?: string;
  hintAr?: string;
  /** How many may be chosen; 1 is a single choice. */
  max?: number;
  for: SpaceType[];
  /** Shown only when another answer holds one of these option ids. */
  showIf?: { question: string; any: string[] };
  /** The client may add pictures of their own here as well (lib/brief.ts PHOTOS_KEY). */
  photos?: boolean;
  options: BriefOption[];
};

export const SECTIONS = [
  { id: "about", en: "About you", ar: "عنك وعن المكان" },
  { id: "style", en: "Your style", ar: "ذوقك" },
  { id: "materials", en: "Colours & materials", ar: "الألوان والمواد" },
  { id: "furniture", en: "Furniture & details", ar: "العفش والتفاصيل" },
  { id: "space", en: "The space", ar: "تفاصيل المكان" },
  { id: "final", en: "Last touches", ar: "آخر شي" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

const o = (id: string, en: string, ar: string, q?: string): BriefOption => ({ id, en, ar, q });
const sw = (id: string, en: string, ar: string, swatch: string[]): BriefOption => ({ id, en, ar, swatch });

export const QUESTIONS: BriefQuestion[] = [
  // ── About ────────────────────────────────────────────────────────────────
  {
    id: "who", section: "about", kind: "chips", max: 6, for: HOME,
    en: "Who lives here?", ar: "مين رح يسكن بالبيت؟",
    options: [
      o("single", "Just me", "أنا لحالي"),
      o("couple", "A couple", "زوجين"),
      o("kids", "Family with young kids", "عيلة مع أطفال صغار"),
      o("teens", "Family with teenagers", "عيلة مع شباب وصبايا"),
      o("elderly", "Parents / elderly", "كبار بالسن"),
      o("pets", "Pets", "حيوانات أليفة"),
    ],
  },
  {
    id: "rooms", section: "about", kind: "chips", max: 12, for: HOME,
    en: "Which spaces are we designing?", ar: "شو الأماكن اللي بدنا نصممها؟",
    options: [
      o("living", "Family living", "قعدة العيلة"),
      o("salon", "Guest salon", "صالون الضيوف"),
      o("majlis", "Majlis", "مجلس"),
      o("dining", "Dining", "سفرة"),
      o("kitchen", "Kitchen", "مطبخ"),
      o("master", "Master bedroom", "غرفة النوم الرئيسية"),
      o("kidsroom", "Kids' rooms", "غرف الأولاد"),
      o("guestroom", "Guest bedroom", "غرفة ضيوف"),
      o("study", "Home office", "مكتب"),
      o("baths", "Bathrooms", "حمامات"),
      o("laundry", "Laundry", "غرفة غسيل"),
      o("outdoor", "Balcony / garden", "برندة / حديقة"),
    ],
  },
  {
    id: "guests", section: "about", kind: "chips", max: 1, for: GUEST,
    en: "How often do you host guests?", ar: "قديش بتستقبل ضيوف؟",
    options: [
      o("rare", "Rarely", "قليل"),
      o("some", "Now and then", "أحيانًا"),
      o("often", "Often, big gatherings", "كثير وعزايم كبيرة"),
    ],
  },
  {
    id: "concept", section: "about", kind: "chips", max: 1, for: FOOD,
    en: "What kind of place is it?", ar: "شو نوع المكان؟",
    options: [
      o("fine", "Fine dining", "مطعم فاخر"),
      o("casual", "Casual dining", "مطعم عائلي"),
      o("fast", "Fast casual / take-away", "وجبات سريعة / سفري"),
      o("specialty", "Specialty coffee", "قهوة مختصة"),
      o("dessert", "Bakery / desserts", "مخبز / حلويات"),
      o("lounge", "Lounge", "لاونج"),
    ],
  },
  {
    id: "seats", section: "about", kind: "chips", max: 1, for: FOOD,
    en: "How many seats?", ar: "قديش عدد الكراسي تقريبًا؟",
    options: [
      o("s30", "Under 30", "أقل من 30"),
      o("s60", "30 – 60", "30 – 60"),
      o("s120", "60 – 120", "60 – 120"),
      o("s200", "More than 120", "أكثر من 120"),
    ],
  },
  {
    id: "team", section: "about", kind: "chips", max: 1, for: ["office"],
    en: "How many people work here?", ar: "قديش عدد الموظفين؟",
    options: [
      o("t5", "1 – 5", "1 – 5"),
      o("t15", "6 – 15", "6 – 15"),
      o("t40", "16 – 40", "16 – 40"),
      o("t99", "More than 40", "أكثر من 40"),
    ],
  },
  {
    id: "specialty", section: "about", kind: "chips", max: 1, for: ["clinic"],
    en: "What kind of clinic?", ar: "شو نوع العيادة؟",
    options: [
      o("dental", "Dental", "أسنان"),
      o("derma", "Dermatology / beauty", "جلدية وتجميل"),
      o("general", "General / family", "عامة"),
      o("physio", "Physiotherapy", "علاج طبيعي"),
      o("other", "Other", "غير هيك"),
    ],
  },
  {
    id: "goods", section: "about", kind: "chips", max: 1, for: ["shop"],
    en: "What do you sell?", ar: "شو بتبيع؟",
    options: [
      o("fashion", "Fashion", "ملابس"),
      o("home", "Furniture / home", "أثاث وديكور"),
      o("beauty", "Beauty / perfume", "تجميل وعطور"),
      o("jewel", "Jewellery / watches", "مجوهرات وساعات"),
      o("tech", "Electronics", "إلكترونيات"),
      o("other", "Other", "غير هيك"),
    ],
  },

  // ── Style ────────────────────────────────────────────────────────────────
  {
    id: "style", section: "style", kind: "pick", max: 3, for: GUEST,
    en: "Which of these feel like you?", ar: "أي ستايل بتحس إنه بشبهك؟",
    hintEn: "Pick up to 3 — trust your first reaction.", hintAr: "اختار لحد 3 — خليك مع أول إحساس.",
    options: [
      o("modern", "Modern", "مودرن", "modern luxury living room interior"),
      o("contemporary", "Contemporary", "معاصر", "contemporary living room interior neutral"),
      o("minimal", "Minimal", "بسيط (مينيمال)", "minimalist living room interior white"),
      o("japandi", "Japandi", "جاباندي", "japandi living room interior"),
      o("scandi", "Scandinavian", "سكاندنافي", "scandinavian living room interior bright"),
      o("neoclassic", "Neoclassic", "نيوكلاسيك", "neoclassic living room interior mouldings"),
      o("classic", "Classic", "كلاسيك", "classic luxury living room interior french"),
      o("industrial", "Industrial", "إندستريال", "industrial loft living room interior"),
      o("boho", "Boho", "بوهو", "boho living room interior"),
      o("midcentury", "Mid-century", "ميد سنتشري", "mid century modern living room interior"),
      o("arabic", "Modern Arabic", "عربي معاصر", "modern arabic living room interior arches"),
      o("glam", "Luxury glam", "فخم (جلام)", "luxury glam living room interior gold marble"),
      o("med", "Mediterranean", "متوسطي", "mediterranean living room interior arches plaster"),
      o("rustic", "Rustic / warm", "ريفي دافئ", "rustic modern living room interior stone wood"),
    ],
  },
  {
    id: "foodstyle", section: "style", kind: "pick", max: 3, for: FOOD,
    en: "Which of these feel like your place?", ar: "أي جو بتحس إنه بشبه مكانك؟",
    hintEn: "Pick up to 3.", hintAr: "اختار لحد 3.",
    options: [
      o("industrial", "Industrial", "إندستريال", "industrial restaurant interior design"),
      o("natural", "Warm wood & natural", "خشب ودافي", "warm wood natural restaurant interior"),
      o("minimal", "Modern minimal", "مودرن بسيط", "minimalist modern cafe interior"),
      o("dark", "Dark & luxurious", "فخم وغامق", "dark luxury restaurant interior moody"),
      o("heritage", "Oriental heritage", "تراثي شرقي", "modern oriental arabic restaurant interior"),
      o("tropical", "Green & tropical", "أخضر ونباتات", "tropical greenery restaurant interior plants"),
      o("retro", "Retro / vintage", "ريترو", "retro vintage cafe interior"),
      o("med", "Mediterranean", "متوسطي", "mediterranean restaurant interior white arches"),
      o("playful", "Bright & playful", "ملوّن ومرح", "colorful playful cafe interior design"),
    ],
  },
  {
    id: "workstyle", section: "style", kind: "pick", max: 3, for: WORK,
    en: "Which of these feel like your place?", ar: "أي جو بتحس إنه بشبه مكانك؟",
    hintEn: "Pick up to 3.", hintAr: "اختار لحد 3.",
    options: [
      o("corporate", "Corporate & clean", "رسمي ومرتب", "corporate office interior design clean"),
      o("warm", "Warm modern", "مودرن دافئ", "warm modern office interior wood"),
      o("creative", "Creative & colourful", "إبداعي وملوّن", "creative colorful office interior"),
      o("luxury", "Luxury", "فخم", "luxury office interior marble"),
      o("industrial", "Industrial", "إندستريال", "industrial office interior exposed ceiling"),
      o("green", "Green & natural", "أخضر وطبيعي", "biophilic office interior plants"),
      o("white", "Bright minimal", "أبيض بسيط", "minimal white clinic interior design"),
    ],
  },
  {
    id: "warmcool", section: "style", kind: "pair", max: 1, for: ALL,
    en: "Warm or cool?", ar: "دافي ولا بارد؟",
    options: [
      o("warm", "Warm", "دافي", "warm beige interior cozy living room"),
      o("cool", "Cool", "بارد", "cool grey interior living room modern"),
    ],
  },
  {
    id: "lightdark", section: "style", kind: "pair", max: 1, for: ALL,
    en: "Light or dark?", ar: "فاتح ولا غامق؟",
    options: [
      o("light", "Light & airy", "فاتح ومريح", "bright white airy living room interior"),
      o("dark", "Dark & moody", "غامق ودرامي", "dark moody living room interior"),
    ],
  },
  {
    id: "calmrich", section: "style", kind: "pair", max: 1, for: ALL,
    en: "Calm or rich?", ar: "هادي ولا مليان تفاصيل؟",
    options: [
      o("calm", "Calm & simple", "هادي وبسيط", "calm minimal serene interior"),
      o("rich", "Rich & layered", "مليان تفاصيل", "maximalist layered interior eclectic"),
    ],
  },
  {
    id: "lines", section: "style", kind: "pair", max: 1, for: ALL,
    en: "Curves or straight lines?", ar: "منحنيات ولا خطوط مستقيمة؟",
    options: [
      o("curves", "Soft curves", "منحنيات ناعمة", "curved furniture interior arches soft"),
      o("straight", "Straight lines", "خطوط مستقيمة", "rectilinear minimalist living room straight lines sofa"),
    ],
  },

  // ── Colours & materials ──────────────────────────────────────────────────
  {
    id: "palette", section: "materials", kind: "swatch", max: 2, for: ALL,
    en: "Which colours do you love?", ar: "أي ألوان بتحبها؟",
    hintEn: "Pick up to 2.", hintAr: "اختار لحد 2.",
    options: [
      sw("neutral", "Warm neutrals", "بيج ودافي", ["#efe6da", "#d9c7b0", "#b89f84", "#7d6a58"]),
      sw("whitewood", "White & wood", "أبيض وخشب", ["#f7f5f0", "#e8e1d4", "#c49a6c", "#8a5f3b"]),
      sw("greige", "Greige & black", "رمادي وأسود", ["#ece9e4", "#c9c3ba", "#8d877f", "#222222"]),
      sw("earth", "Earthy terracotta", "ترابي وطوبي", ["#f1e4d3", "#d39b74", "#b0613f", "#6b3a26"]),
      sw("sage", "Sage & olive", "أخضر زيتي", ["#eef0e6", "#c5cdb1", "#8d9a72", "#4f5b3c"]),
      sw("blue", "Blue & navy", "أزرق وكحلي", ["#eef2f5", "#b7c7d6", "#5b7a99", "#1f3550"]),
      sw("moody", "Dark & moody", "غامق ودرامي", ["#5a5047", "#3b3530", "#2a2a2c", "#151516"]),
      sw("pastel", "Soft pastels", "باستيل ناعم", ["#f6e9e6", "#e9d3dc", "#d6e3dc", "#e9e3c9"]),
      sw("bold", "Bold & colourful", "ألوان جريئة", ["#e2b23a", "#d0542f", "#2f6f8f", "#2e7d5b"]),
      sw("blackgold", "Black & gold", "أسود وذهبي", ["#f3efe6", "#c9a45c", "#8a6d32", "#121212"]),
    ],
  },
  {
    // More shades, light to dark, and room for two (2026-12-09): a client often
    // wants one wood for the floor and another for the joinery.
    id: "wood", section: "materials", kind: "pick", max: 2, for: ALL,
    en: "Which wood tones?", ar: "أي درجات خشب؟",
    options: [
      o("whitewash", "White-washed", "خشب مبيّض", "whitewashed oak wood paneling interior"),
      o("oak", "Light oak", "سنديان فاتح", "light oak wood wall paneling interior"),
      o("natural", "Natural oak", "سنديان طبيعي", "natural oak veneer cabinetry interior"),
      o("honey", "Honey / teak", "عسلي / تيك", "teak wood paneling interior warm honey"),
      o("walnut", "Walnut", "جوز", "walnut wood wall paneling interior"),
      o("dark", "Dark / wenge", "غامق / وينجي", "dark wenge wood paneling interior"),
      o("grey", "Grey wood", "خشب رمادي", "grey washed wood paneling interior"),
    ],
  },
  {
    id: "floor", section: "materials", kind: "pick", max: 2, for: ALL,
    en: "What floor do you picture?", ar: "شو نوع الأرضية اللي بتتخيلها؟",
    options: [
      o("porcelain", "Large porcelain", "بورسلان كبير", "large format porcelain tile floor living room"),
      o("marble", "Marble", "رخام", "marble floor interior luxury"),
      o("parquet", "Wood / parquet", "باركيه", "wood parquet floor interior"),
      o("herringbone", "Herringbone", "باركيه هيرينغبون", "herringbone wood floor interior"),
      o("microcement", "Microcement", "مايكروسمنت", "microcement floor interior"),
      o("terrazzo", "Terrazzo", "تيرازو", "terrazzo floor interior"),
    ],
  },
  {
    id: "walls", section: "materials", kind: "pick", max: 3, for: ALL,
    en: "Walls — what catches your eye?", ar: "الجدران — شو بيلفت نظرك؟",
    options: [
      o("paint", "Clean paint", "دهان سادة", "plain painted wall minimal interior"),
      o("slats", "Wood slats", "شرائح خشب", "wood slat wall interior"),
      o("fluted", "Fluted panels", "بانلز مضلعة", "fluted wall panel interior"),
      o("stone", "Stone / marble cladding", "حجر أو رخام", "marble wall cladding interior"),
      o("mouldings", "Classic mouldings", "كرانيش كلاسيك", "wall moulding panels classic interior"),
      o("limewash", "Limewash / microcement", "ليم ووش", "limewash wall interior texture"),
      o("wallpaper", "Wallpaper", "ورق جدران", "wallpaper accent wall interior elegant"),
    ],
  },
  {
    id: "ceiling", section: "materials", kind: "pick", max: 2, for: ALL,
    en: "And the ceiling?", ar: "والسقف؟",
    options: [
      o("flat", "Flat with hidden light", "سادة مع إضاءة مخفية", "flat ceiling linear light magnetic track interior"),
      o("cove", "Gypsum with cove light", "جبس مع إضاءة جانبية", "gypsum false ceiling cove lighting living room"),
      o("wood", "Wood slats", "خشب", "wood slat ceiling interior"),
      o("exposed", "Exposed / industrial", "مكشوف إندستريال", "exposed ceiling industrial interior"),
      o("coffered", "Classic coffered", "كلاسيك بالكرانيش", "coffered ceiling classic interior"),
    ],
  },
  {
    id: "metal", section: "materials", kind: "pick", max: 2, for: ALL,
    en: "Metal finishes?", ar: "لون المعادن؟",
    options: [
      o("brass", "Brass / gold", "ذهبي", "brass details interior design"),
      o("black", "Matte black", "أسود مطفي", "matte black metal details interior"),
      o("chrome", "Chrome / silver", "فضي", "polished nickel hardware details interior"),
      o("bronze", "Bronze / copper", "برونزي", "antique bronze hardware details interior"),
    ],
  },
  {
    id: "fabric", section: "materials", kind: "pick", max: 3, for: ALL,
    en: "Fabrics you'd love to touch?", ar: "أي أقمشة بتحبها؟",
    options: [
      o("velvet", "Velvet", "مخمل", "velvet sofa interior"),
      o("linen", "Linen / cotton", "كتان", "linen sofa interior natural"),
      o("leather", "Leather", "جلد", "leather sofa interior"),
      o("boucle", "Bouclé", "بوكليه", "boucle chair interior"),
      o("pattern", "Patterns", "نقشات", "patterned upholstery interior"),
    ],
  },
  {
    id: "mood", section: "materials", kind: "pick", max: 1, for: ALL,
    en: "Lighting mood?", ar: "جو الإضاءة؟",
    options: [
      o("cosy", "Warm & cosy", "دافي ومريح", "warm cozy lighting interior evening"),
      o("bright", "Bright & clear", "قوي وواضح", "bright recessed lighting living room evening"),
      o("dramatic", "Dramatic accents", "درامي بإبراز", "dramatic accent lighting interior"),
      o("daylight", "Daylight first", "ضو طبيعي", "sunlight shadows through window interior"),
    ],
  },
  {
    id: "fixtures", section: "materials", kind: "pick", max: 3, for: ALL,
    en: "Light fittings you like?", ar: "أي نوع إنارة بتحب؟",
    options: [
      o("chandelier", "Statement chandelier", "ثريا مميزة", "statement chandelier modern interior"),
      o("pendants", "Pendants", "معلقات", "pendant lights interior"),
      o("linear", "Hidden linear LED", "إضاءة خطية مخفية", "hidden linear led lighting interior"),
      o("lamps", "Floor & table lamps", "أباجورات", "floor lamp table lamp living room"),
      o("spots", "Track spots", "سبوتات", "track spot lighting interior"),
    ],
  },

  // ── Furniture & details (home) ───────────────────────────────────────────
  {
    id: "sofa", section: "furniture", kind: "pick", max: 2, for: HOME,
    en: "Your kind of sofa?", ar: "شو شكل الكنب اللي بتحبه؟",
    options: [
      o("lshape", "L-shape", "زاوية L", "l shaped sectional sofa living room"),
      o("straight", "Straight sofa", "كنباية مستقيمة", "modern three seater sofa living room"),
      o("curved", "Curved", "منحنية", "curved sofa living room"),
      o("modular", "Low modular", "مودولار واطي", "low modular sofa living room"),
      o("classic", "Classic", "كلاسيك", "classic chesterfield sofa living room"),
    ],
  },
  {
    id: "coffee", section: "furniture", kind: "pick", max: 2, for: HOME,
    en: "Coffee table?", ar: "طاولة الوسط؟",
    options: [
      o("marble", "Marble", "رخام", "marble coffee table living room"),
      o("wood", "Wood", "خشب", "wooden coffee table living room"),
      o("glass", "Glass", "زجاج", "glass coffee table living room"),
      o("nesting", "Nesting set", "طاولات متداخلة", "nesting coffee tables living room"),
      o("stone", "Sculptural stone", "حجر منحوت", "sculptural stone coffee table travertine"),
    ],
  },
  {
    id: "tv", section: "furniture", kind: "pick", max: 1, for: HOME,
    en: "The TV wall?", ar: "جدار التلفزيون؟",
    options: [
      o("marble", "Marble slab", "لوح رخام", "marble tv wall living room"),
      o("wood", "Wood panel", "بانل خشب", "wood panel tv wall living room"),
      o("builtin", "Built-in shelves", "مكتبة ورفوف", "built in shelves tv wall living room"),
      o("floating", "Simple floating unit", "وحدة معلقة بسيطة", "floating tv unit minimal living room"),
    ],
  },
  {
    id: "dining", section: "furniture", kind: "pick", max: 2, for: HOME,
    en: "Dining table?", ar: "طاولة السفرة؟",
    options: [
      o("round", "Round", "مدورة", "round dining table interior"),
      o("wood", "Long wood", "خشب طويلة", "rectangular wood dining table interior"),
      o("marble", "Marble", "رخام", "marble dining table interior"),
      o("oval", "Oval", "بيضاوية", "oval dining table interior"),
    ],
  },
  {
    id: "chairs", section: "furniture", kind: "pick", max: 2, for: HOME,
    en: "Dining chairs?", ar: "كراسي السفرة؟",
    options: [
      o("upholstered", "Upholstered", "منجدة", "upholstered dining chairs"),
      o("wood", "Wood", "خشب", "wooden dining chairs"),
      o("cane", "Cane / rattan", "قش وراتان", "cane rattan dining chairs"),
      o("metal", "Metal frame", "إطار معدن", "metal frame dining chairs modern"),
    ],
  },
  {
    id: "bed", section: "furniture", kind: "pick", max: 2, for: GUEST,
    en: "Bedroom — which bed?", ar: "غرفة النوم — أي تخت؟",
    options: [
      o("tall", "Tall upholstered headboard", "راسية منجدة عالية", "tall upholstered headboard bedroom"),
      o("panel", "Wood wall headboard", "جدار خشب ورا التخت", "wood panel wall headboard bedroom"),
      o("tufted", "Tufted classic", "كلاسيك كابتونيه", "tufted classic bed bedroom"),
      o("low", "Low platform", "تخت واطي", "low platform bed minimal bedroom"),
      o("canopy", "Canopy", "تخت بأعمدة", "canopy bed bedroom modern"),
    ],
  },
  {
    id: "wardrobe", section: "furniture", kind: "pick", max: 1, for: GUEST,
    en: "Wardrobe?", ar: "الخزانة؟",
    options: [
      o("handleless", "Flat, no handles", "سادة بدون مسكات", "handleless floor to ceiling wardrobe modern bedroom"),
      o("glass", "Glass with light", "زجاج مع إضاءة", "glass door wardrobe led lighting bedroom"),
      o("classic", "Classic panels", "كلاسيك", "classic moulding wardrobe bedroom"),
      o("walkin", "Walk-in closet", "غرفة ملابس", "modern walk in closet dressing room"),
    ],
  },
  {
    id: "curtains", section: "furniture", kind: "pick", max: 2, for: ALL,
    en: "Curtains & blinds?", ar: "البرادي؟",
    options: [
      o("sheer", "Sheer linen", "شيفون خفيف", "sheer linen curtains living room"),
      o("drapes", "Full drapes", "برادي ثقيلة", "floor to ceiling drapes living room"),
      o("roman", "Roman blinds", "رول روماني", "roman blinds interior"),
      o("wood", "Wood / venetian", "خشبية", "wooden venetian blinds interior"),
      o("motor", "Motorised", "كهربائية", "motorized curtains modern living room"),
    ],
  },
  {
    id: "kitchen", section: "furniture", kind: "pick", max: 1, for: HOME,
    showIf: { question: "rooms", any: ["kitchen"] },
    en: "Kitchen layout?", ar: "شكل المطبخ؟",
    options: [
      o("l", "L-shape", "زاوية L", "l shaped kitchen modern"),
      o("u", "U-shape", "حرف U", "u shaped kitchen modern"),
      o("island", "With island", "مع جزيرة", "kitchen with island modern"),
      o("galley", "Parallel", "متوازي", "galley kitchen modern"),
      o("open", "Open to living", "مفتوح على الصالة", "open kitchen living room"),
    ],
  },
  {
    id: "kitchenstyle", section: "furniture", kind: "pick", max: 2, for: HOME,
    showIf: { question: "rooms", any: ["kitchen"] },
    en: "Kitchen look?", ar: "ستايل المطبخ؟",
    options: [
      o("matte", "Handleless matte", "مطفي بدون مسكات", "handleless matte kitchen"),
      o("wood", "Warm wood", "خشب دافي", "warm wood kitchen cabinets"),
      o("shaker", "Shaker classic", "كلاسيك شيكر", "shaker kitchen classic"),
      o("gloss", "High gloss", "لامع", "high gloss kitchen modern"),
      o("twotone", "Two-tone", "لونين", "two tone kitchen cabinets"),
    ],
  },
  {
    id: "counter", section: "furniture", kind: "pick", max: 1, for: HOME,
    showIf: { question: "rooms", any: ["kitchen"] },
    en: "Countertop?", ar: "سطح المطبخ؟",
    options: [
      o("whitemarble", "White marble", "رخام أبيض", "white marble kitchen countertop"),
      o("darkstone", "Dark stone", "حجر غامق", "dark stone kitchen countertop"),
      o("quartz", "Plain quartz", "كوارتز سادة", "plain white quartz countertop kitchen"),
      o("wood", "Wood", "خشب", "wood kitchen countertop"),
    ],
  },
  {
    id: "bath", section: "furniture", kind: "pick", max: 2, for: HOME,
    en: "Bathrooms?", ar: "الحمامات؟",
    options: [
      o("spa", "Spa & natural", "سبا وطبيعي", "spa bathroom natural wood stone"),
      o("marble", "Marble luxury", "رخام فخم", "luxury marble bathroom"),
      o("dark", "Dark modern", "مودرن غامق", "dark modern bathroom"),
      o("white", "Bright white", "أبيض ومنور", "bright white bathroom minimal"),
      o("terrazzo", "Terrazzo & colour", "تيرازو وألوان", "terrazzo bathroom colorful"),
    ],
  },
  {
    id: "kidsroom", section: "furniture", kind: "pick", max: 2, for: HOME,
    showIf: { question: "who", any: ["kids", "teens"] },
    en: "Kids' rooms?", ar: "غرف الأولاد؟",
    options: [
      o("playful", "Playful & colourful", "ملوّنة ومرحة", "playful colorful kids room"),
      o("calm", "Calm & neutral", "هادية", "calm neutral kids room"),
      o("themed", "Themed", "بفكرة (ثيم)", "themed kids bedroom"),
      o("teen", "Teen modern", "شبابية مودرن", "modern teen bedroom"),
    ],
  },

  // ── Villa ────────────────────────────────────────────────────────────────
  {
    id: "majlis", section: "space", kind: "pick", max: 2, for: ["villa"],
    en: "The majlis / reception?", ar: "المجلس أو الاستقبال؟",
    options: [
      o("arabic", "Arabic floor seating", "جلسة عربية", "modern arabic majlis floor seating"),
      o("salon", "Formal salon", "صالون رسمي", "formal classic salon living room luxury"),
      o("lounge", "Modern lounge", "قعدة مودرن", "modern majlis lounge interior"),
      o("mix", "Mix of both", "مزيج", "contemporary majlis design sofas"),
    ],
  },
  {
    id: "facade", section: "space", kind: "pick", max: 2, for: ["villa"],
    en: "From the outside?", ar: "الواجهة من برّا؟",
    options: [
      o("modern", "Modern box", "مودرن", "modern villa facade"),
      o("neoclassic", "Neoclassic stone", "نيوكلاسيك حجر", "neoclassic villa facade stone"),
      o("med", "Mediterranean", "متوسطي", "mediterranean villa exterior"),
      o("woodstone", "Stone & wood", "حجر وخشب", "contemporary villa facade stone wood"),
    ],
  },
  {
    id: "outdoor", section: "space", kind: "pick", max: 4, for: ["villa"],
    en: "Outside, you'd love…", ar: "برّا بتحب يكون في…",
    options: [
      o("lawn", "Garden lawn", "حديقة عشب", "villa garden lawn landscape"),
      o("pool", "Pool", "مسبح", "villa pool landscape modern"),
      o("pergola", "Pergola seating", "برجولا وقعدة", "pergola outdoor seating"),
      o("bbq", "Outdoor kitchen / BBQ", "مطبخ خارجي وشوي", "outdoor kitchen bbq area"),
      o("firepit", "Fire pit", "موقد نار", "fire pit outdoor seating"),
    ],
  },
  {
    id: "stairs", section: "space", kind: "pick", max: 1, for: ["villa"],
    en: "The staircase?", ar: "الدرج؟",
    options: [
      o("floating", "Floating wood", "خشب معلق", "floating wood staircase"),
      o("glass", "Glass rail", "درابزين زجاج", "glass railing staircase modern"),
      o("marble", "Marble classic", "رخام كلاسيك", "marble staircase classic villa"),
      o("sculpt", "Sculptural", "منحني مميز", "curved sculptural staircase"),
    ],
  },

  // ── Restaurant & café ────────────────────────────────────────────────────
  {
    id: "seating", section: "space", kind: "pick", max: 4, for: FOOD,
    en: "Seating you want?", ar: "شو أنواع القعدات؟",
    options: [
      o("booths", "Booths", "بوثات", "restaurant booth seating"),
      o("banquette", "Banquette along the wall", "كنبة على طول الجدار", "restaurant banquette seating wall"),
      o("tables", "Tables for 2 and 4", "طاولات 2 و4", "restaurant tables chairs interior"),
      o("bar", "Bar counter", "بار مع كراسي عالية", "restaurant bar counter stools"),
      o("communal", "Communal table", "طاولة مشتركة كبيرة", "communal table cafe"),
      o("lounge", "Lounge sofas", "كنب لاونج", "lounge sofa seating cafe"),
      o("terrace", "Outdoor terrace", "تراس خارجي", "restaurant outdoor terrace seating"),
    ],
  },
  {
    id: "bar", section: "space", kind: "pick", max: 2, for: FOOD,
    en: "The counter?", ar: "الكاونتر؟",
    options: [
      o("marble", "Marble", "رخام", "marble cafe counter"),
      o("wood", "Wood", "خشب", "wooden cafe counter"),
      o("fluted", "Fluted", "مضلع", "fluted counter cafe"),
      o("tiles", "Tiles", "بلاط", "tiled bar counter cafe"),
      o("concrete", "Concrete", "باطون", "concrete counter cafe"),
    ],
  },
  {
    id: "kitchenview", section: "space", kind: "chips", max: 1, for: FOOD,
    en: "Should guests see the kitchen?", ar: "بدك المطبخ يبين للزباين؟",
    options: [
      o("open", "Open kitchen", "مفتوح"),
      o("window", "A window onto it", "شباك عليه"),
      o("closed", "Closed", "مسكّر"),
    ],
  },
  {
    id: "foodextras", section: "space", kind: "chips", max: 8, for: FOOD,
    en: "Anything else the place needs?", ar: "شو كمان لازم يكون بالمكان؟",
    options: [
      o("photo", "A photo spot", "زاوية تصوير"),
      o("private", "Private room", "غرفة خاصة"),
      o("kids", "Kids area", "منطقة أطفال"),
      o("outdoor", "Outdoor seating", "قعدة خارجية"),
      o("takeaway", "Take-away window", "شباك سفري"),
      o("shisha", "Shisha area", "منطقة أرجيلة"),
      o("screens", "Screens for matches", "شاشات للمباريات"),
      o("stage", "Live music corner", "زاوية موسيقى"),
    ],
  },

  // ── Office, clinic, shop ─────────────────────────────────────────────────
  {
    id: "layout", section: "space", kind: "pick", max: 1, for: ["office"],
    en: "How do people work?", ar: "كيف الموظفين بيشتغلوا؟",
    options: [
      o("open", "Open plan", "مساحة مفتوحة", "open plan office interior"),
      o("private", "Private offices", "مكاتب خاصة", "private office room glass partition"),
      o("mix", "A mix", "مزيج", "office interior glass meeting rooms open workspace"),
      o("lounge", "Flexible / lounge", "مرن ولاونج", "flexible office lounge workspace"),
    ],
  },
  {
    id: "reception", section: "space", kind: "pick", max: 2, for: WORK,
    en: "The reception?", ar: "الاستقبال؟",
    options: [
      o("marble", "Marble & luxury", "رخام وفخم", "luxury marble reception desk"),
      o("wood", "Warm wood", "خشب دافي", "wood reception desk interior"),
      o("white", "Minimal white", "أبيض بسيط", "minimal white reception desk"),
      o("brand", "Bold brand colours", "بألوان البراند", "colorful branded reception interior"),
    ],
  },
  {
    id: "clinicfeel", section: "space", kind: "pick", max: 1, for: ["clinic"],
    en: "How should patients feel?", ar: "كيف بدك المريض يحس؟",
    options: [
      o("spa", "Calm, like a spa", "هادي زي السبا", "spa like clinic interior calm"),
      o("clinical", "Clean & clinical", "نظيف وطبي", "modern clean clinic interior white"),
      o("home", "Warm, like home", "دافي زي البيت", "warm homey clinic waiting room"),
      o("luxury", "Luxury", "فخم", "luxury clinic interior design"),
    ],
  },
  {
    id: "display", section: "space", kind: "pick", max: 2, for: ["shop"],
    en: "How are products shown?", ar: "كيف بدك تعرض المنتجات؟",
    options: [
      o("shelves", "Wall shelving", "رفوف على الجدار", "retail wall shelving display store"),
      o("islands", "Central tables", "طاولات بالنص", "retail display table island store"),
      o("glass", "Glass showcases", "فترينات زجاج", "glass showcase retail store"),
      o("gallery", "Gallery-like minimal", "بسيط زي المعرض", "minimal gallery retail store interior"),
    ],
  },
  {
    id: "workextras", section: "space", kind: "chips", max: 8, for: WORK,
    en: "What else do you need?", ar: "شو كمان بتحتاج؟",
    options: [
      o("meeting", "Meeting room", "غرفة اجتماعات"),
      o("waiting", "Waiting area", "منطقة انتظار"),
      o("pantry", "Pantry / kitchen", "مطبخ صغير"),
      o("break", "Break lounge", "استراحة موظفين"),
      o("booths", "Phone booths", "كبائن تلفون"),
      o("storage", "Storage", "تخزين"),
      o("manager", "Manager's office", "مكتب مدير"),
      o("signage", "Logo wall", "جدار شعار"),
    ],
  },

  // ── Last touches ─────────────────────────────────────────────────────────
  {
    id: "priorities", section: "final", kind: "chips", max: 3, for: ALL,
    en: "What matters most to you?", ar: "شو أهم إشي عندك؟",
    hintEn: "Pick up to 3.", hintAr: "اختار لحد 3.",
    options: [
      o("looks", "How it looks", "الشكل"),
      o("comfort", "Comfort", "الراحة"),
      o("storage", "Lots of storage", "تخزين كثير"),
      o("clean", "Easy to clean", "سهل التنظيف"),
      o("durable", "Durable (kids, pets, traffic)", "يتحمل"),
      o("smart", "Smart home / tech", "سمارت هوم"),
      o("budget", "Staying on budget", "الالتزام بالميزانية"),
    ],
  },
  {
    id: "budget", section: "final", kind: "chips", max: 1, for: ALL,
    en: "Which level of finishing?", ar: "أي مستوى تشطيب وعفش؟",
    options: [
      o("eco", "Economic", "اقتصادي"),
      o("mid", "Mid-range", "متوسط"),
      o("high", "High-end", "عالي"),
      o("lux", "Luxury", "فاخر"),
    ],
  },
  {
    id: "timeline", section: "final", kind: "chips", max: 1, for: ALL,
    en: "When do you want to move in / open?", ar: "إمتى بدك تسكن أو تفتح؟",
    options: [
      o("asap", "As soon as possible", "بأسرع وقت"),
      o("m3", "Within 3 months", "خلال 3 شهور"),
      o("m6", "3 – 6 months", "3 – 6 شهور"),
      o("flex", "Flexible", "مش مستعجل"),
    ],
  },
  {
    id: "dislikes", section: "final", kind: "text", for: ALL,
    en: "Anything you really don't like?", ar: "في إشي ما بتحبه أبدًا؟",
    hintEn: "A colour, a material, a style…", hintAr: "لون، مادة، ستايل…",
    options: [],
  },
  {
    id: "inspiration", section: "final", kind: "text", for: ALL, photos: true,
    en: "Got a Pinterest board or photos you like?", ar: "عندك بورد بينتريست أو صور عاجبتك؟",
    hintEn: "Paste the links, or upload the pictures themselves.", hintAr: "حط الروابط، أو ارفع الصور نفسها.",
    options: [],
  },
  {
    id: "notes", section: "final", kind: "text", for: ALL,
    en: "Anything else we should know?", ar: "في إشي ثاني لازم نعرفه؟",
    options: [],
  },
];

/** The picture of an option, or null for a word or a swatch. */
export function optionImage(question: BriefQuestion, option: BriefOption) {
  return option.q ? `/brief/${question.id}-${option.id}.jpg` : null;
}

/**
 * A guest room in a home that is already furnished (2026-12-22): every choice
 * can also be "the same as what I have", so the room matches the rest of the
 * house. Only on the guest-room brief, and never on a written answer.
 */
export const KEEP_OPTION: BriefOption = { id: "keep", en: "Same as what I have — no change", ar: "زي الموجود عندي — ما بدي أغيّر" };
const NO_KEEP = new Set(["guests"]);

export function offersKeep(question: BriefQuestion, type: SpaceType) {
  return type === "guestroom" && question.kind !== "text" && !NO_KEEP.has(question.id);
}

/** The options a client of this kind of place is offered on a question. */
export function optionsFor(question: BriefQuestion, type: SpaceType): BriefOption[] {
  return offersKeep(question, type) ? [...question.options, KEEP_OPTION] : question.options;
}

export function isSpaceType(value: string): value is SpaceType {
  return (SPACE_TYPES as readonly string[]).includes(value);
}
