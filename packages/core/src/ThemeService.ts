import { ThemeId } from '@familyvault/shared-types';

export type ThemeAnimationType =
  | 'SUN_SHIMMER'
  | 'RAIN_FALL'
  | 'CLOUD_DRIFT'
  | 'GOLDEN_HARVEST'
  | 'WINTER_MIST'
  | 'SPRING_PETALS'
  | 'STARRY_NIGHT';

export type ThemeDesignStyle =
  | 'solar_terracotta'
  | 'monsoon_droplet'
  | 'autumn_cloud'
  | 'nabanna_alpana'
  | 'winter_frost'
  | 'spring_floral'
  | 'clean_minimal'
  | 'midnight_glass'
  | 'cyber_amoled';

export interface SeasonMotif {
  id: ThemeId;
  nameEn: string;
  nameBn: string;
  bengaliMonths: string;
  tagline: string;
  taglineEn?: string;
  fruit: string;
  flower: string;
  crops: string;
  weather: string;
  animal: string;
  birds: string;
  decorations: string;
  emojis: string;
  bannerSnippet: string;
  description: string;
  animationType: ThemeAnimationType;
}

export const SEASON_MOTIFS: Record<ThemeId, SeasonMotif> = {
  [ThemeId.GRISHSHO]: {
    id: ThemeId.GRISHSHO,
    nameEn: 'Grishsho (Summer)',
    nameBn: 'গ্রীষ্মকাল',
    bengaliMonths: 'বৈশাখ - জ্যৈষ্ঠ',
    tagline: 'আম-কাঁঠালের মিষ্টি সুবাস ও কালবৈশাখীর গর্জন',
    taglineEn: 'Sweet mango harvest, radiant warmth & stormy winds',
    fruit: 'আম, লিচু, কাঁঠাল ও জামরুল',
    flower: 'রক্তিম কৃষ্ণচূড়া, রাধাচূড়া ও জারুল',
    crops: 'বোরো ধান ও তরমুজ ক্ষেত',
    weather: 'তপ্ত দুপুর, প্রখর রোদ্দুর ও কালবৈশাখী ঝড়',
    animal: 'চঞ্চল কাঠবিড়ালী ও রয়েল বেঙ্গল টাইগার',
    birds: 'সুমিষ্ট কোকিল ও শিকারি চিল',
    decorations: 'সূর্যকিরণ, আম্রপল্লব ও কৃষ্ণচূড়ার ডাল',
    emojis: '☀️ 🥭 🌺 🦅',
    bannerSnippet: 'গ্রীষ্ম • আম ও কৃষ্ণচূড়া • কালবৈশাখী • কোকিল',
    description: 'মধু মাসের রসালো ফল, লাল টুকটুকে কৃষ্ণচূড়ার ডাল এবং কালবৈশাখীর শীতল বারিধারা।',
    animationType: 'SUN_SHIMMER',
  },
  [ThemeId.BORSHA]: {
    id: ThemeId.BORSHA,
    nameEn: 'Borsha (Monsoon)',
    nameBn: 'বর্ষাকাল',
    bengaliMonths: 'আষাঢ় - শ্রাবণ',
    tagline: 'ঝুম বৃষ্টি, কদমের সুবাস আর রূপালী ইলিশের নদী',
    taglineEn: 'Rhythmic raindrops, Kadamba blooms & flowing rivers',
    fruit: 'কালোজাম, পেয়ারা, কামরাঙ্গা ও তালের শাঁস',
    flower: 'ভেজা কদম, কামিনী, বকুল ও কেতকী',
    crops: 'সবুজ আউশ ধান ও বিস্তীর্ণ পাটক্ষেত',
    weather: 'মেঘমেদুর আকাশ, রিমঝিম বর্ষণ ও উথাল-পাথাল নদী',
    animal: 'পদ্মা-মেঘনার রূপালী ইলিশ ও কোলাব্যাঙ',
    birds: 'পেখম তোলা ময়ূর ও মিষ্টি ডাহুক পাখি',
    decorations: 'বৃষ্টির বারিধারা, কদমের গুচ্ছ ও ময়ূরের পেখম',
    emojis: '🌧️ 🌸 🐟 🦚',
    bannerSnippet: 'বর্ষা • কদম ও পেয়ারা • রিমঝিম বৃষ্টি • রূপালী ইলিশ',
    description: 'মেঘলা আকাশ, টিনের চালে বৃষ্টির গান, শুভ্র কদম ফুল আর পদ্মা-মেঘনার রূপালী ইলিশ।',
    animationType: 'RAIN_FALL',
  },
  [ThemeId.SHOROT]: {
    id: ThemeId.SHOROT,
    nameEn: 'Shorot (Autumn)',
    nameBn: 'শরৎকাল',
    bengaliMonths: 'ভাদ্র - আশ্বিন',
    tagline: 'শুভ্র কাশফুল, শিউলির গন্ধ আর নীল আকাশে সাদা মেঘ',
    taglineEn: 'Pristine Kashful, dawn Shiuli & tranquil azure skies',
    fruit: 'রসালো জাম্বুরা, আমড়া ও কচি ডালিম',
    flower: 'নদীর তীরের কাশফুল ও ভোরের শিউলি ফুল',
    crops: 'নদীর চরের শুভ্র কাশবন ও রোপা আমন ধান',
    weather: 'স্বচ্ছ নীল আসমান ও পেঁজা তুলোর মতো সাদা মেঘ',
    animal: 'চঞ্চল খরগোশ ও সবুজ ঘাসের ফড়িং',
    birds: 'শুভ্র বক, নীলকণ্ঠ ও মাছরাঙা পাখি',
    decorations: 'কাশফুলের দোলা, শিউলি মালা ও পেঁজা মেঘের ভেলা',
    emojis: '🌾 🌼 ☁️ 🕊️',
    bannerSnippet: 'শরৎ • কাশফুল ও শিউলি • শুভ্র মেঘ • বকপাখি',
    description: 'নদীর ধারে ধবধবে কাশফুলের দোলা, ভোরের ঘাসে শিউলি ফুল আর সুনীল আকাশে ভেসে চলা সাদা মেঘ।',
    animationType: 'CLOUD_DRIFT',
  },
  [ThemeId.HEMONTO]: {
    id: ThemeId.HEMONTO,
    nameEn: 'Hemonto (Late Autumn)',
    nameBn: 'হেমন্তকাল',
    bengaliMonths: 'কার্তিক - অগ্রহায়ণ',
    tagline: 'নবান্নের আনন্দ, সোনালী পাকা ধান ও খেজুরের রস',
    taglineEn: 'Harvest celebration, golden ripe paddy & morning dew',
    fruit: 'মিষ্টি খেজুর রস, চালতা ও জলপাই',
    flower: 'হলুদ সরিষা ফুল, মল্লিকা ও গন্ধরাজ',
    crops: 'নবান্নের সোনালী পাকা ধান ও নতুন চালের পিঠাপুলি',
    weather: 'সোনালী রোদ্দুর, ভোরের মৃদু কুয়াশা ও শিশিরবিন্দু',
    animal: 'মেঠো চঞ্চল হরিণ ও কাঠবিড়ালী',
    birds: 'জাতীয় পাখি দোয়েল, মিষ্টি চড়ুই ও ফিঙে পাখি',
    decorations: 'পাকা ধানের শিষ, মাটির রসের হাঁড়ি ও সরিষা আল্পনা',
    emojis: '🍂 🍯 🌾 🐦',
    bannerSnippet: 'হেমন্ত • পাকা ধান ও খেজুর রস • সরিষা ফুল • দোয়েল',
    description: 'কৃষকের মুখে সোনালী ধানের হাসি, নবান্নের নতুন চালের পিঠাপুলি এবং মিষ্টি খেজুরের রস।',
    animationType: 'GOLDEN_HARVEST',
  },
  [ThemeId.SHEET]: {
    id: ThemeId.SHEET,
    nameEn: 'Sheet (Winter)',
    nameBn: 'শীতকাল',
    bengaliMonths: 'পৌষ - মাঘ',
    tagline: 'কুয়াশাঘেরা ভোর, গরম ভাপা পিঠা আর গাঁদা ফুলের মেলা',
    taglineEn: 'Misty winter dawn, warm Bhapa pitha & marigold blooms',
    fruit: 'রসালো কমলা, টক-মিষ্টি বরই ও কুল',
    flower: 'উজ্জ্বল হলুদ গাঁদা, ডালিয়া ও চন্দ্রমল্লিকা',
    crops: 'সরিষা ক্ষেত, শীতের শাকসবজি ও রবি শস্য',
    weather: 'ঘন কুয়াশা, শিশিরভেজা ঘাস ও শীতের মিষ্টি রোদ',
    animal: 'ঘন পশমের সাদা ভেড়া ও শীতের খরগোশ',
    birds: 'দূর দেশের পরিযায়ী অতিথি পাখি ও বুনো হাঁস',
    decorations: 'কুয়াশার চাদর, ধোঁয়া ওঠা ভাপা পিঠা ও গাঁদা মালা',
    emojis: '❄️ 🍊 🌻 🦆',
    bannerSnippet: 'শীত • কমলা ও গাঁদা ফুল • ভোরের কুয়াশা • অতিথি পাখি',
    description: 'শীতের মিষ্টি কুয়াশা, ভোরের ধোঁয়া ওঠা ভাপা ও চিতই পিঠা, রঙিন গাঁদা আর বিলের অতিথি পাখি।',
    animationType: 'WINTER_MIST',
  },
  [ThemeId.BOSHONTO]: {
    id: ThemeId.BOSHONTO,
    nameEn: 'Boshonto (Spring)',
    nameBn: 'বসন্তকাল',
    bengaliMonths: 'ফাল্গুন - চৈত্র',
    tagline: 'ঋতুরাজ বসন্ত, রক্তিম পলাশ-শিমুল ও দখিনা হাওয়া',
    taglineEn: 'Spring blossom, scarlet Palash flowers & gentle southern breeze',
    fruit: 'কচি সবুজ ডাব, রসালো তরমুজ ও বেলের শরবত',
    flower: 'রক্তলাল শিমুল, পলাশ ও মাধবীলতা',
    crops: 'সোনালী গমক্ষেত, ভুট্টার ক্ষেত ও কচি কিশলয়',
    weather: 'গাছে গাছে নতুন পাতা ও মিষ্টি দখিনা বাতাস',
    animal: 'রঙিন ডানার প্রজাপতি ও হরিণছানা',
    birds: 'বসন্তের কোকিলের কুহুতান ও শ্যামা পাখি',
    decorations: 'রক্তিম পলাশ কুঁড়ি, প্রজাপতির মেলা ও কচি পাতা',
    emojis: '🌸 🦋 🍃 🥥',
    bannerSnippet: 'বসন্ত • পলাশ ও শিমুল • কচি পাতা • রঙিন প্রজাপতি',
    description: 'গাছে গাছে কচি পাতার বাহার, রক্তিম পলাশ ও শিমুলের রূপ এবং দখিনা বাতাসে রঙিন প্রজাপতির ওড়াউড়ি।',
    animationType: 'SPRING_PETALS',
  },
  [ThemeId.LIGHT]: {
    id: ThemeId.LIGHT,
    nameEn: 'Pure Clean Light',
    nameBn: 'আধুনিক লাইট থিম',
    bengaliMonths: 'সর্বকাল',
    tagline: 'পরিষ্কার, স্নিগ্ধ ও উজ্জ্বল আধুনিক ইন্টারফেস',
    taglineEn: 'Crisp, minimal, high-clarity modern light theme',
    fruit: 'সবুজ আপেল ও লেবুপাতা',
    flower: 'শুভ্র রজনীগন্ধা ও বেলি',
    crops: 'সবুজ চা বাগান ও তাজা পাতা',
    weather: 'সকালের নির্মল মিষ্টি রোদ',
    animal: 'শান্ত মায়া হরিণ',
    birds: 'শান্ত শ্বেত কবুতর',
    decorations: 'মিনিমালিস্ট ফ্রেম ও রোদঝিলমিল আলো',
    emojis: '☀️ 🍏 🕊️ 🌿',
    bannerSnippet: 'লাইট • মিনিমালিস্ট • হাই ক্ল্যারিটি',
    description: 'চোখের জন্য শান্ত ও সুষম একটি পরিচ্ছন্ন আধুনিক ইন্টারফেস।',
    animationType: 'SUN_SHIMMER',
  },
  [ThemeId.DARK]: {
    id: ThemeId.DARK,
    nameEn: 'Deep Midnight Dark',
    nameBn: 'মিডনাইট ডার্ক থিম',
    bengaliMonths: 'সর্বকাল',
    tagline: 'গভীর রাতের মার্জিত ডার্ক ইন্টারফেস',
    taglineEn: 'Deep midnight dark elegance with eye-comfort contrast',
    fruit: 'কালো ডালিম ও আঙ্গুর',
    flower: 'সুগন্ধি হাসনাহেনা',
    crops: 'রাতের শান্ত ফসলের মাঠ',
    weather: 'তারকাখচিত নিঝুম রাতের আকাশ',
    animal: 'কালো চিতা ও মায়া হরিণ',
    birds: 'রাতজাগা পেঁচা ও নিশাচর পাখি',
    decorations: 'তারকা মণ্ডল, চাঁদের আলো ও নীল আভা',
    emojis: '🌙 🦉 ⭐ 🌌',
    bannerSnippet: 'ডার্ক • নিঝুম রাতের তারা • রাতজাগা পেঁচা',
    description: 'চোখের শতভাগ আরাম নিশ্চিত করার জন্য সুষম ডার্ক কন্ট্রাস্ট।',
    animationType: 'STARRY_NIGHT',
  },
  [ThemeId.AMOLED]: {
    id: ThemeId.AMOLED,
    nameEn: 'Pure Pitch Black AMOLED',
    nameBn: 'অ্যামোলেড ট্রু ব্ল্যাক',
    bengaliMonths: 'সর্বকাল',
    tagline: 'শতভাগ ব্যাটারি সাশ্রয়ী খাঁটি কালো ওলেড থিম',
    taglineEn: '0% pixel power consumption, authentic OLED pitch black',
    fruit: 'ডার্ক ব্ল্যাকবেরি',
    flower: 'কালো গোলাপ',
    crops: 'মহাজাগতিক নক্ষত্রমণ্ডল',
    weather: 'মহাজাগতিক শূন্যতা ও নিস্তব্ধতা',
    animal: 'কালো চিতা (ব্ল্যাক প্যান্থার)',
    birds: 'মহাজাগতিক ফিনিক্স পাখি',
    decorations: 'নিওন আভা, ট্রু ব্ল্যাক বর্ডার ও স্টারলাইট',
    emojis: '🖤 ⚡ 🐆 🌌',
    bannerSnippet: 'অ্যামোলেড • ০% ব্যাটারি লস • পিচ ব্ল্যাক',
    description: 'পিক্সেল অফ রেখে সর্বোচ্চ ব্যাটারি সেভ করার বিশেষ ট্রু ব্ল্যাক থিম।',
    animationType: 'STARRY_NIGHT',
  },
  [ThemeId.AUTO]: {
    id: ThemeId.AUTO,
    nameEn: 'System Adaptive',
    nameBn: 'সিস্টেম স্বয়ংক্রিয়',
    bengaliMonths: 'ডিভাইস অনুসারী',
    tagline: 'ডিভাইসের লাইট বা ডার্ক মোড অনুযায়ী স্বয়ংক্রিয় পরিবর্তন',
    taglineEn: 'Automatically adapts to your device system light or dark mode',
    fruit: 'প্রাকৃতিক সামঞ্জস্যপূর্ণ ফল',
    flower: 'দিন-রাত্রির মেলবন্ধন ফুল',
    crops: 'ঋতুভিত্তিক শস্য',
    weather: 'ভোর ও সন্ধ্যার আলোছায়া',
    animal: 'অভিযোজী ও সজাগ প্রাণী',
    birds: 'অভিযোজী পাখি',
    decorations: 'স্মার্ট অ্যাডাপটিভ ইন্টারফেস',
    emojis: '⚙️ 🌓 📱 ✨',
    bannerSnippet: 'স্বয়ংক্রিয় • সিস্টেম অ্যাডাপটিভ • স্মার্ট কন্ট্রাস্ট',
    description: 'আপনার ডিভাইসের সিস্টেম সেটিং অনুসারে ডে-মোড বা নাইট-মোডে স্বয়ংক্রিয়ভাবে খাপ খাইয়ে নেয়।',
    animationType: 'SUN_SHIMMER',
  },
};

export interface ThemeColors {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer?: string;
  onSecondaryContainer?: string;
  background: string;
  onBackground: string;
  surface: string;
  onSurface: string;
  surfaceVariant: string;
  onSurfaceVariant?: string;
  surfaceSubtle?: string;
  outline: string;
  outlineVariant?: string;
  error: string;
  onError?: string;
  isDark: boolean;
  cardRadius: number;
  cardElevation: number;
  cardBorderWidth: number;
  buttonRadius: number;
  bubbleRadius: number;
  seasonalSymbol: string;
  seasonalTagline: string;
  seasonalTaglineEn: string;
  seasonalFruitSymbol: string;
  seasonalFlowerSymbol: string;
  seasonalCropSymbol: string;
  seasonalWeatherSymbol: string;
  seasonalAnimalSymbol: string;
  seasonalBirdSymbol: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  animationType: ThemeAnimationType;
  // --- Enhanced Visual Design Tokens ---
  designStyle: ThemeDesignStyle;
  designName: string;
  designNameBn: string;
  designBadge: string;
  designBadgeBn: string;
  headerTrimStyle: string;
  wallpaperStyle: string;
  accentGradient: [string, string, string];
  cardShadowColor: string;
  bubbleShape: 'rounded' | 'droplet' | 'cloud' | 'alpana' | 'frost' | 'petal' | 'sharp';
}

export const THEME_PALETTES: Record<ThemeId, ThemeColors> = {
  [ThemeId.GRISHSHO]: {
    primary: '#C2410C',
    onPrimary: '#FFFFFF',
    primaryContainer: '#FFEDD5',
    onPrimaryContainer: '#7C2D12',
    secondary: '#D97706',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#FEF3C7',
    onSecondaryContainer: '#78350F',
    background: '#FFFBF5',
    onBackground: '#291507',
    surface: '#FFFFFF',
    onSurface: '#1C1917',
    surfaceVariant: '#FEEBD8',
    onSurfaceVariant: '#68351B',
    surfaceSubtle: '#FFF7ED',
    outline: '#FB923C',
    outlineVariant: '#FED7AA',
    error: '#DC2626',
    onError: '#FFFFFF',
    isDark: false,
    cardRadius: 14,
    cardElevation: 3,
    cardBorderWidth: 1.5,
    buttonRadius: 12,
    bubbleRadius: 14,
    seasonalSymbol: '☀️',
    seasonalTagline: 'আম-কাঁঠালের মিষ্টি সুবাস ও কালবৈশাখীর গর্জন',
    seasonalTaglineEn: 'Sweet mango harvest, radiant warmth & stormy winds',
    seasonalFruitSymbol: '🥭',
    seasonalFlowerSymbol: '🌺',
    seasonalCropSymbol: '🌾',
    seasonalWeatherSymbol: '☀️',
    seasonalAnimalSymbol: '🐿️',
    seasonalBirdSymbol: '🦅',
    badgeBg: '#FFEDD5',
    badgeBorder: '#FB923C',
    badgeText: '#9A3412',
    animationType: 'SUN_SHIMMER',
    designStyle: 'solar_terracotta',
    designName: 'Solar Warmth & Terracotta Art',
    designNameBn: 'সৌর দীপ্তি ও পোড়ামাটি নকশা',
    designBadge: 'Terracotta & Solar Art',
    designBadgeBn: 'পোড়ামাটি ও সূর্যদীপ্তি',
    headerTrimStyle: 'sunburst_rays',
    wallpaperStyle: 'sunburst',
    accentGradient: ['#C2410C', '#EA580C', '#F59E0B'],
    cardShadowColor: '#EA580C',
    bubbleShape: 'rounded',
  },
  [ThemeId.BORSHA]: {
    primary: '#0284C7',
    onPrimary: '#FFFFFF',
    primaryContainer: '#E0F2FE',
    onPrimaryContainer: '#075985',
    secondary: '#0D9488',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#CCFBF1',
    onSecondaryContainer: '#115E59',
    background: '#F0F9FF',
    onBackground: '#082F49',
    surface: '#FFFFFF',
    onSurface: '#0F172A',
    surfaceVariant: '#E0F2FE',
    onSurfaceVariant: '#0369A1',
    surfaceSubtle: '#F0FDFA',
    outline: '#38BDF8',
    outlineVariant: '#BAE6FD',
    error: '#DC2626',
    onError: '#FFFFFF',
    isDark: false,
    cardRadius: 22,
    cardElevation: 2,
    cardBorderWidth: 1.5,
    buttonRadius: 20,
    bubbleRadius: 20,
    seasonalSymbol: '🌧️',
    seasonalTagline: 'ঝুম বৃষ্টি, কদমের সুবাস আর রূপালী ইলিশের নদী',
    seasonalTaglineEn: 'Rhythmic raindrops, Kadamba blooms & flowing rivers',
    seasonalFruitSymbol: '🫐',
    seasonalFlowerSymbol: '🌸',
    seasonalCropSymbol: '🌾',
    seasonalWeatherSymbol: '🌧️',
    seasonalAnimalSymbol: '🐟',
    seasonalBirdSymbol: '🦚',
    badgeBg: '#E0F2FE',
    badgeBorder: '#38BDF8',
    badgeText: '#0369A1',
    animationType: 'RAIN_FALL',
    designStyle: 'monsoon_droplet',
    designName: 'Monsoon Water-Glass & Ripples',
    designNameBn: 'বর্ষার জলতরঙ্গ ও কাঁচের আবহ',
    designBadge: 'Water-Glass & Rain Waves',
    designBadgeBn: 'জলতরঙ্গ ও কাঁচের আবহ',
    headerTrimStyle: 'rain_ripples',
    wallpaperStyle: 'ripples',
    accentGradient: ['#0284C7', '#0EA5E9', '#06B6D4'],
    cardShadowColor: '#0284C7',
    bubbleShape: 'droplet',
  },
  [ThemeId.SHOROT]: {
    primary: '#0284C7',
    onPrimary: '#FFFFFF',
    primaryContainer: '#E0F2FE',
    onPrimaryContainer: '#0369A1',
    secondary: '#38BDF8',
    onSecondary: '#082F49',
    secondaryContainer: '#F0F9FF',
    onSecondaryContainer: '#0C4A6E',
    background: '#F8FAFC',
    onBackground: '#0F172A',
    surface: '#FFFFFF',
    onSurface: '#0F172A',
    surfaceVariant: '#F1F5F9',
    onSurfaceVariant: '#475569',
    surfaceSubtle: '#F0F9FF',
    outline: '#38BDF8',
    outlineVariant: '#BAE6FD',
    error: '#DC2626',
    onError: '#FFFFFF',
    isDark: false,
    cardRadius: 26,
    cardElevation: 2,
    cardBorderWidth: 1.5,
    buttonRadius: 22,
    bubbleRadius: 22,
    seasonalSymbol: '🌾',
    seasonalTagline: 'শুভ্র কাশফুল, শিউলির গন্ধ আর নীল আকাশে সাদা মেঘ',
    seasonalTaglineEn: 'Pristine Kashful, dawn Shiuli & tranquil azure skies',
    seasonalFruitSymbol: '🍈',
    seasonalFlowerSymbol: '🌼',
    seasonalCropSymbol: '🌾',
    seasonalWeatherSymbol: '☁️',
    seasonalAnimalSymbol: '🐇',
    seasonalBirdSymbol: '🕊️',
    badgeBg: '#E0F2FE',
    badgeBorder: '#7DD3FC',
    badgeText: '#0284C7',
    animationType: 'CLOUD_DRIFT',
    designStyle: 'autumn_cloud',
    designName: 'Tranquil Azure & Kashful Clouds',
    designNameBn: 'শরতের পেঁজা মেঘ ও নীল দিগন্ত',
    designBadge: 'Cloud Pillow & Azure Breeze',
    designBadgeBn: 'পেঁজা মেঘ ও নীল দিগন্ত',
    headerTrimStyle: 'cloud_scallop',
    wallpaperStyle: 'clouds',
    accentGradient: ['#0284C7', '#38BDF8', '#BAE6FD'],
    cardShadowColor: '#38BDF8',
    bubbleShape: 'cloud',
  },
  [ThemeId.HEMONTO]: {
    primary: '#B45309',
    onPrimary: '#FFFFFF',
    primaryContainer: '#FEF3C7',
    onPrimaryContainer: '#78350F',
    secondary: '#D97706',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#FDE68A',
    onSecondaryContainer: '#713F12',
    background: '#FFFDF0',
    onBackground: '#291604',
    surface: '#FFFFFF',
    onSurface: '#1C1917',
    surfaceVariant: '#FEF9C3',
    onSurfaceVariant: '#854D0E',
    surfaceSubtle: '#FFFBEB',
    outline: '#FBBF24',
    outlineVariant: '#FDE68A',
    error: '#DC2626',
    onError: '#FFFFFF',
    isDark: false,
    cardRadius: 16,
    cardElevation: 3,
    cardBorderWidth: 1.5,
    buttonRadius: 14,
    bubbleRadius: 16,
    seasonalSymbol: '🍂',
    seasonalTagline: 'নবান্নের আনন্দ, সোনালী পাকা ধান ও খেজুরের রস',
    seasonalTaglineEn: 'Harvest celebration, golden ripe paddy & morning dew',
    seasonalFruitSymbol: '🍯',
    seasonalFlowerSymbol: '🌻',
    seasonalCropSymbol: '🌾',
    seasonalWeatherSymbol: '🍂',
    seasonalAnimalSymbol: '🦌',
    seasonalBirdSymbol: '🐦',
    badgeBg: '#FEF3C7',
    badgeBorder: '#FBBF24',
    badgeText: '#92400E',
    animationType: 'GOLDEN_HARVEST',
    designStyle: 'nabanna_alpana',
    designName: 'Nabanna Folk Alpana & Golden Harvest',
    designNameBn: 'নবান্ন লোকজ আল্পনা ও সোনালী ধান',
    designBadge: 'Folk Alpana & Golden Grain',
    designBadgeBn: 'লোকজ আল্পনা ও সোনালী ধান',
    headerTrimStyle: 'alpana_braid',
    wallpaperStyle: 'alpana',
    accentGradient: ['#B45309', '#D97706', '#F59E0B'],
    cardShadowColor: '#D97706',
    bubbleShape: 'alpana',
  },
  [ThemeId.SHEET]: {
    primary: '#1E40AF',
    onPrimary: '#FFFFFF',
    primaryContainer: '#DBEAFE',
    onPrimaryContainer: '#1E3A8A',
    secondary: '#D97706',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#FEF3C7',
    onSecondaryContainer: '#78350F',
    background: '#F8FAFC',
    onBackground: '#0F172A',
    surface: '#FFFFFF',
    onSurface: '#0F172A',
    surfaceVariant: '#EFF6FF',
    onSurfaceVariant: '#1D4ED8',
    surfaceSubtle: '#F1F5F9',
    outline: '#93C5FD',
    outlineVariant: '#BFDBFE',
    error: '#DC2626',
    onError: '#FFFFFF',
    isDark: false,
    cardRadius: 12,
    cardElevation: 2,
    cardBorderWidth: 2.0,
    buttonRadius: 10,
    bubbleRadius: 14,
    seasonalSymbol: '❄️',
    seasonalTagline: 'কুয়াশাঘেরা ভোর, গরম ভাপা পিঠা আর গাঁদা ফুলের মেলা',
    seasonalTaglineEn: 'Misty winter dawn, warm Bhapa pitha & marigold blooms',
    seasonalFruitSymbol: '🍊',
    seasonalFlowerSymbol: '🌻',
    seasonalCropSymbol: '🌾',
    seasonalWeatherSymbol: '❄️',
    seasonalAnimalSymbol: '🐑',
    seasonalBirdSymbol: '🦆',
    badgeBg: '#DBEAFE',
    badgeBorder: '#93C5FD',
    badgeText: '#1E40AF',
    animationType: 'WINTER_MIST',
    designStyle: 'winter_frost',
    designName: 'Frosted Crystal & Crystalline Lattice',
    designNameBn: 'হিমশীতল কাঁচ ও স্ফটিক নকশা',
    designBadge: 'Frosted Crystal & Mist',
    designBadgeBn: 'হিমশীতল কাঁচ ও স্ফটিক',
    headerTrimStyle: 'frost_crystals',
    wallpaperStyle: 'frost',
    accentGradient: ['#1E40AF', '#3B82F6', '#93C5FD'],
    cardShadowColor: '#3B82F6',
    bubbleShape: 'frost',
  },
  [ThemeId.BOSHONTO]: {
    primary: '#E11D48',
    onPrimary: '#FFFFFF',
    primaryContainer: '#FFE4E6',
    onPrimaryContainer: '#9F1239',
    secondary: '#10B981',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#D1FAE5',
    onSecondaryContainer: '#065F46',
    background: '#FFF1F2',
    onBackground: '#380410',
    surface: '#FFFFFF',
    onSurface: '#1E293B',
    surfaceVariant: '#FFE4E6',
    onSurfaceVariant: '#BE123C',
    surfaceSubtle: '#FFF5F5',
    outline: '#FB7185',
    outlineVariant: '#FECDD3',
    error: '#DC2626',
    onError: '#FFFFFF',
    isDark: false,
    cardRadius: 24,
    cardElevation: 3,
    cardBorderWidth: 1.5,
    buttonRadius: 22,
    bubbleRadius: 22,
    seasonalSymbol: '🌸',
    seasonalTagline: 'ঋতুরাজ বসন্ত, রক্তিম পলাশ-শিমুল ও দখিনা হাওয়া',
    seasonalTaglineEn: 'Spring blossom, scarlet Palash flowers & gentle southern breeze',
    seasonalFruitSymbol: '🥥',
    seasonalFlowerSymbol: '🌸',
    seasonalCropSymbol: '🍃',
    seasonalWeatherSymbol: '🌺',
    seasonalAnimalSymbol: '🦋',
    seasonalBirdSymbol: '🦜',
    badgeBg: '#FFE4E6',
    badgeBorder: '#FB7185',
    badgeText: '#BE123C',
    animationType: 'SPRING_PETALS',
    designStyle: 'spring_floral',
    designName: 'Floral Garland & Petal Curves',
    designNameBn: 'পুষ্পলতা ও পাপড়ি রূপ',
    designBadge: 'Floral Garland & Petal Curves',
    designBadgeBn: 'পুষ্পলতা ও পাপড়ি রূপ',
    headerTrimStyle: 'floral_garland',
    wallpaperStyle: 'floral',
    accentGradient: ['#E11D48', '#F43F5E', '#FB7185'],
    cardShadowColor: '#FB7185',
    bubbleShape: 'petal',
  },
  [ThemeId.LIGHT]: {
    primary: '#2563EB',
    onPrimary: '#FFFFFF',
    primaryContainer: '#DBEAFE',
    onPrimaryContainer: '#1E40AF',
    secondary: '#475569',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#F1F5F9',
    onSecondaryContainer: '#334155',
    background: '#F8FAFC',
    onBackground: '#0F172A',
    surface: '#FFFFFF',
    onSurface: '#0F172A',
    surfaceVariant: '#F1F5F9',
    onSurfaceVariant: '#64748B',
    surfaceSubtle: '#FAFAFA',
    outline: '#CBD5E1',
    outlineVariant: '#E2E8F0',
    error: '#DC2626',
    onError: '#FFFFFF',
    isDark: false,
    cardRadius: 10,
    cardElevation: 2,
    cardBorderWidth: 1.0,
    buttonRadius: 10,
    bubbleRadius: 14,
    seasonalSymbol: '☀️',
    seasonalTagline: 'পরিচ্ছন্ন, স্নিগ্ধ ও উজ্জ্বল আধুনিক ইন্টারফেস',
    seasonalTaglineEn: 'Crisp, minimal, high-clarity modern light theme',
    seasonalFruitSymbol: '🍏',
    seasonalFlowerSymbol: '💮',
    seasonalCropSymbol: '🌿',
    seasonalWeatherSymbol: '☀️',
    seasonalAnimalSymbol: '🦌',
    seasonalBirdSymbol: '🕊️',
    badgeBg: '#DBEAFE',
    badgeBorder: '#93C5FD',
    badgeText: '#1D4ED8',
    animationType: 'SUN_SHIMMER',
    designStyle: 'clean_minimal',
    designName: 'Swiss Architectural Minimalist',
    designNameBn: 'সুইস আর্কিটেকচারাল মিনিমালিজম',
    designBadge: 'Architectural Minimalist',
    designBadgeBn: 'সুইস মিনিমালিস্ট',
    headerTrimStyle: 'minimal_hairline',
    wallpaperStyle: 'grid',
    accentGradient: ['#2563EB', '#3B82F6', '#60A5FA'],
    cardShadowColor: '#CBD5E1',
    bubbleShape: 'rounded',
  },
  [ThemeId.DARK]: {
    primary: '#60A5FA',
    onPrimary: '#0F172A',
    primaryContainer: '#1E3A8A',
    onPrimaryContainer: '#BFDBFE',
    secondary: '#94A3B8',
    onSecondary: '#0F172A',
    secondaryContainer: '#334155',
    onSecondaryContainer: '#F1F5F9',
    background: '#0F172A',
    onBackground: '#F8FAFC',
    surface: '#1E293B',
    onSurface: '#F8FAFC',
    surfaceVariant: '#334155',
    onSurfaceVariant: '#94A3B8',
    surfaceSubtle: '#172554',
    outline: '#475569',
    outlineVariant: '#334155',
    error: '#EF4444',
    onError: '#FFFFFF',
    isDark: true,
    cardRadius: 14,
    cardElevation: 3,
    cardBorderWidth: 1.0,
    buttonRadius: 12,
    bubbleRadius: 14,
    seasonalSymbol: '🌙',
    seasonalTagline: 'গভীর রাতের মার্জিত ডার্ক ইন্টারফেস',
    seasonalTaglineEn: 'Deep midnight dark elegance with eye-comfort contrast',
    seasonalFruitSymbol: '🍇',
    seasonalFlowerSymbol: '🌌',
    seasonalCropSymbol: '🌾',
    seasonalWeatherSymbol: '🌙',
    seasonalAnimalSymbol: '🐆',
    seasonalBirdSymbol: '🦉',
    badgeBg: '#1E3A8A',
    badgeBorder: '#3B82F6',
    badgeText: '#93C5FD',
    animationType: 'STARRY_NIGHT',
    designStyle: 'midnight_glass',
    designName: 'Celestial Midnight & Nebula',
    designNameBn: 'নভোমণ্ডলীয় মিডনাইট ও স্টারলাইট',
    designBadge: 'Celestial Midnight Glass',
    designBadgeBn: 'নভোমণ্ডলীয় মিডনাইট',
    headerTrimStyle: 'star_constellation',
    wallpaperStyle: 'constellation',
    accentGradient: ['#60A5FA', '#3B82F6', '#1E3A8A'],
    cardShadowColor: '#3B82F6',
    bubbleShape: 'rounded',
  },
  [ThemeId.AMOLED]: {
    primary: '#38BDF8',
    onPrimary: '#000000',
    primaryContainer: '#032C4D',
    onPrimaryContainer: '#BAE6FD',
    secondary: '#A3E635',
    onSecondary: '#000000',
    secondaryContainer: '#1A2E05',
    onSecondaryContainer: '#D9F99D',
    background: '#000000',
    onBackground: '#FFFFFF',
    surface: '#0A0A0A',
    onSurface: '#FFFFFF',
    surfaceVariant: '#171717',
    onSurfaceVariant: '#A3A3A3',
    surfaceSubtle: '#121212',
    outline: '#262626',
    outlineVariant: '#1F1F1F',
    error: '#F87171',
    onError: '#000000',
    isDark: true,
    cardRadius: 4,
    cardElevation: 0,
    cardBorderWidth: 2.0,
    buttonRadius: 4,
    bubbleRadius: 8,
    seasonalSymbol: '🖤',
    seasonalTagline: 'শতভাগ ব্যাটারি সাশ্রয়ী খাঁটি কালো ওলেড থিম',
    seasonalTaglineEn: '0% pixel power consumption, authentic OLED pitch black',
    seasonalFruitSymbol: '🖤',
    seasonalFlowerSymbol: '🌹',
    seasonalCropSymbol: '⚡',
    seasonalWeatherSymbol: '🌌',
    seasonalAnimalSymbol: '🐆',
    seasonalBirdSymbol: '🦅',
    badgeBg: '#0F172A',
    badgeBorder: '#38BDF8',
    badgeText: '#38BDF8',
    animationType: 'STARRY_NIGHT',
    designStyle: 'cyber_amoled',
    designName: 'Cyberpunk Neon & True OLED',
    designNameBn: 'সাইবারপাঙ্ক নিওন ও ট্রু ওলেড',
    designBadge: 'Cyberpunk True OLED',
    designBadgeBn: 'সাইবারপাঙ্ক ট্রু ওলেড',
    headerTrimStyle: 'neon_keyline',
    wallpaperStyle: 'circuit',
    accentGradient: ['#38BDF8', '#0EA5E9', '#0284C7'],
    cardShadowColor: '#38BDF8',
    bubbleShape: 'sharp',
  },
  [ThemeId.AUTO]: {
    primary: '#2563EB',
    onPrimary: '#FFFFFF',
    primaryContainer: '#DBEAFE',
    onPrimaryContainer: '#1E40AF',
    secondary: '#475569',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#F1F5F9',
    onSecondaryContainer: '#334155',
    background: '#F8FAFC',
    onBackground: '#0F172A',
    surface: '#FFFFFF',
    onSurface: '#0F172A',
    surfaceVariant: '#F1F5F9',
    onSurfaceVariant: '#64748B',
    surfaceSubtle: '#FAFAFA',
    outline: '#CBD5E1',
    outlineVariant: '#E2E8F0',
    error: '#DC2626',
    onError: '#FFFFFF',
    isDark: false,
    cardRadius: 10,
    cardElevation: 2,
    cardBorderWidth: 1.0,
    buttonRadius: 10,
    bubbleRadius: 14,
    seasonalSymbol: '⚙️',
    seasonalTagline: 'ডিভাইসের লাইট বা ডার্ক মোড অনুযায়ী স্বয়ংক্রিয় পরিবর্তন',
    seasonalTaglineEn: 'Automatically adapts to your device system light or dark mode',
    seasonalFruitSymbol: '⚙️',
    seasonalFlowerSymbol: '✨',
    seasonalCropSymbol: '📱',
    seasonalWeatherSymbol: '🌓',
    seasonalAnimalSymbol: '🐆',
    seasonalBirdSymbol: '🕊️',
    badgeBg: '#DBEAFE',
    badgeBorder: '#93C5FD',
    badgeText: '#1D4ED8',
    animationType: 'SUN_SHIMMER',
    designStyle: 'clean_minimal',
    designName: 'System Adaptive Design',
    designNameBn: 'সিস্টেম স্বয়ংক্রিয় নকশা',
    designBadge: 'System Adaptive',
    designBadgeBn: 'সিস্টেম স্বয়ংক্রিয়',
    headerTrimStyle: 'minimal_hairline',
    wallpaperStyle: 'grid',
    accentGradient: ['#2563EB', '#3B82F6', '#60A5FA'],
    cardShadowColor: '#CBD5E1',
    bubbleShape: 'rounded',
  },
};

interface ISimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): ISimpleStorage {
  try {
    const RN = typeof require !== 'undefined' ? require('react-native') : null;
    const nat =
      RN?.NativeModules?.NativeStorageModule ||
      (typeof globalThis !== 'undefined' ? (globalThis as any)?.NativeModules?.NativeStorageModule : null);
    if (nat && typeof nat.getItem === 'function') {
      return {
        getItem: (k: string) => {
          try {
            const v = nat.getItem(k);
            return v !== null && v !== undefined ? String(v) : null;
          } catch {
            return null;
          }
        },
        setItem: (k: string, v: string) => {
          try {
            nat.setItem(k, v);
          } catch {}
        },
      };
    }
  } catch {}

  try {
    if (typeof localStorage !== 'undefined' && typeof (localStorage as any).getItem === 'function') {
      return localStorage;
    }
  } catch {}

  const mem = new Map<string, string>();
  return {
    getItem: (k: string) => mem.get(k) || null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
}

export class ThemeService {
  private currentThemeId: ThemeId = ThemeId.SHOROT;
  private changeListeners: Array<(themeId: ThemeId) => void> = [];

  constructor(private readonly storage: ISimpleStorage = getDefaultStorage()) {
    try {
      const saved = this.storage.getItem('fv_active_theme');
      if (saved && (THEME_PALETTES[saved as ThemeId] || saved === ThemeId.AUTO)) {
        this.currentThemeId = saved as ThemeId;
      }
    } catch {}

    try {
      const RN = typeof require !== 'undefined' ? require('react-native') : null;
      if (RN?.Appearance?.addChangeListener) {
        RN.Appearance.addChangeListener(() => {
          if (this.currentThemeId === ThemeId.AUTO) {
            for (const listener of this.changeListeners) {
              try {
                listener(ThemeId.AUTO);
              } catch {}
            }
          }
        });
      }
    } catch {}
  }

  addChangeListener(listener: (themeId: ThemeId) => void): () => void {
    this.changeListeners.push(listener);
    return () => {
      this.removeChangeListener(listener);
    };
  }

  removeChangeListener(listener: (themeId: ThemeId) => void): void {
    this.changeListeners = this.changeListeners.filter(l => l !== listener);
  }

  getThemeId(): ThemeId {
    return this.currentThemeId;
  }

  getColors(): ThemeColors {
    if (this.currentThemeId === ThemeId.AUTO) {
      try {
        const RN = typeof require !== 'undefined' ? require('react-native') : null;
        const colorScheme = RN?.Appearance?.getColorScheme?.();
        if (colorScheme === 'dark') {
          return THEME_PALETTES[ThemeId.DARK];
        }
      } catch {}
      return THEME_PALETTES[ThemeId.LIGHT];
    }
    return THEME_PALETTES[this.currentThemeId] || THEME_PALETTES[ThemeId.SHOROT];
  }

  getMotif(themeId?: ThemeId): SeasonMotif {
    const target = themeId || this.currentThemeId;
    return SEASON_MOTIFS[target] || SEASON_MOTIFS[ThemeId.SHOROT];
  }

  setTheme(themeId: ThemeId): void {
    this.currentThemeId = themeId;
    try {
      this.storage.setItem('fv_active_theme', themeId);
    } catch {}
    for (const listener of this.changeListeners) {
      try {
        listener(themeId);
      } catch {}
    }
  }
}
