import type { LookupType } from "./detect";
import { tx, type Text } from "./types";

// Client-safe list of sources per input type: the page renders one card per entry.
export interface SourceInfo { id: string; name: Text; what: Text; needsKey?: string }

// WhatsMyName categories split into cards so username results arrive in batches
export const WMN_GROUPS = [
  { id: "social", cats: ["social", "dating"], name: tx("Social networks", "شبکه‌های اجتماعی") },
  { id: "tech", cats: ["tech", "coding"], name: tx("Tech & coding", "فناوری و برنامه‌نویسی") },
  { id: "media", cats: ["gaming", "video", "music", "art", "images"], name: tx("Gaming, video, music & art", "بازی، ویدیو، موسیقی و هنر") },
  { id: "money", cats: ["finance", "business", "shopping", "hobby"], name: tx("Business, shopping & hobbies", "کسب‌وکار، خرید و سرگرمی") },
  { id: "other", cats: ["blog", "news", "political", "misc", "health"], name: tx("Blogs, news & other", "وبلاگ، خبر و سایر") },
];

// news, Telegram and Wikipedia: for topics, and for people and organisations too
const MENTIONS: SourceInfo[] = [
  { id: "topic.news", name: tx("News", "اخبار"), what: tx("Recent articles from Google News and Bing News.", "خبرهای اخیر از Google News و Bing News.") },
  { id: "topic.telegram", name: tx("Telegram channels", "کانال‌های تلگرام"), what: tx("Posts in the Telegram channels we follow (Vahid Online, Shin…).", "پست‌ها در کانال‌های تلگرامی که دنبال می‌کنیم (وحید آنلاین، شین…).") },
  { id: "topic.wiki", name: tx("Wikipedia", "ویکی‌پدیا"), what: tx("Encyclopedia articles in Persian and English.", "مقاله‌های دانشنامه به فارسی و انگلیسی.") },
];

export const CATALOG: Partial<Record<LookupType, SourceInfo[]>> = {
  topic: [
    ...MENTIONS,
    { id: "topic.events", name: tx("On our live map", "روی نقشهٔ زنده"), what: tx("Matching Iran events (30 days) and world conflict events (7 days).", "رویدادهای ایران (30 روز) و درگیری‌های جهان (7 روز) که منطبق‌اند.") },
  ],
  url: [
    { id: "url.page", name: tx("The page", "خود صفحه"), what: tx("We open it safely: title, author, dates, preview image and where it really leads.", "با امنیت بازش می‌کنیم: عنوان، نویسنده، تاریخ‌ها، تصویر پیش‌نمایش و مقصد واقعی.") },
    { id: "url.archive", name: tx("Saved copies", "نسخه‌های ذخیره‌شده"), what: tx("Earlier versions of this exact page in the Internet Archive — also if it was deleted.", "نسخه‌های قبلی همین صفحه در آرشیو اینترنت — حتی اگر حذف شده باشد.") },
  ],
  aircraft: [
    { id: "aircraft.info", name: tx("Aircraft", "هواپیما"), what: tx("Registration, type, country and — if it's flying — where it is now.", "ثبت، نوع، کشور و — اگر در پرواز است — الان کجاست.") },
    { id: "aircraft.photos", name: tx("Photos", "عکس‌ها"), what: tx("Photos of this exact airframe by aircraft spotters (Planespotters.net).", "عکس‌های همین هواپیما از عکاسان هوانوردی (Planespotters.net).") },
  ],
  ship: [
    { id: "ship.info", name: tx("Ship & sanctions", "کشتی و تحریم"), what: tx("Matching ships in our AIS data and on sanctions lists.", "کشتی‌های منطبق در دادهٔ AIS ما و در فهرست‌های تحریم.") },
  ],
  domain: [
    { id: "domain.rdap", name: tx("Registration", "اطلاعات ثبت"), what: tx("Who registered the domain, when, and where.", "چه کسی، کی و از کجا دامنه را ثبت کرده.") },
    { id: "domain.dns", name: tx("DNS records", "رکوردهای DNS"), what: tx("Which servers the domain points to for web and email.", "دامنه برای وب و ایمیل به کدام سرورها اشاره می‌کند.") },
    { id: "domain.site", name: tx("Homepage", "صفحه‌ی اصلی"), what: tx("We open the site safely and pull out tracking IDs, emails and social links.", "سایت را با امنیت باز می‌کنیم و شناسه‌های ردیابی، ایمیل‌ها و لینک‌های شبکه‌های اجتماعی را بیرون می‌کشیم.") },
    { id: "domain.certs", name: tx("Subdomains", "زیردامنه‌ها"), what: tx("Subdomains listed in public security certificates (Cert Spotter).", "زیردامنه‌های ثبت‌شده در گواهی‌های امنیتی عمومی (Cert Spotter).") },
    { id: "domain.archive", name: tx("Archive history", "تاریخچه‌ی آرشیو"), what: tx("When the Internet Archive first and last saved the site.", "آرشیو اینترنت اولین و آخرین بار کی سایت را ذخیره کرده.") },
  ],
  username: [
    { id: "username.profiles", name: tx("Profiles with details", "پروفایل‌ها با جزئیات"), what: tx("Name, bio, photo and links from GitHub, Bluesky, Mastodon and Telegram.", "نام، بیوگرافی، عکس و لینک‌ها از گیت‌هاب، بلواسکای، ماستودون و تلگرام.") },
    ...WMN_GROUPS.map((g) => ({ id: `username.wmn.${g.id}`, name: g.name,
      what: tx("Checks whether an account with this exact name exists (WhatsMyName data, CC BY-SA).", "بررسی می‌کند حسابی با همین نام وجود دارد یا نه (داده‌ی WhatsMyName، CC BY-SA).") })),
  ],
  email: [
    { id: "email.basic", name: tx("Address check", "بررسی آدرس"), what: tx("Whether the domain can receive mail, what kind of provider it is, and pivots.", "اینکه دامنه ایمیل دریافت می‌کند یا نه، نوع سرویس و مسیرهای ادامه‌ی بررسی.") },
    { id: "email.gravatar", name: tx("Gravatar profile", "پروفایل Gravatar"), what: tx("A public profile many sites create from your email: name, photo, linked accounts.", "پروفایل عمومی که خیلی از سایت‌ها از روی ایمیل می‌سازند: نام، عکس، حساب‌های مرتبط.") },
    { id: "email.breaches", needsKey: "HIBP_API_KEY", name: tx("Data breaches", "نشت داده‌ها"), what: tx("Known breaches containing this email (Have I Been Pwned).", "نشت‌های شناخته‌شده‌ای که این ایمیل در آن‌ها هست (Have I Been Pwned).") },
  ],
  phone: [
    { id: "phone.info", name: tx("Number details", "جزئیات شماره"), what: tx("Country, line type, valid formats and — for Iran — the operator range and city code.", "کشور، نوع خط، قالب‌های معتبر و — برای ایران — بازه‌ی اپراتور و کد شهر.") },
  ],
  crypto: [
    { id: "crypto.sanctions", name: tx("Sanctions check", "بررسی تحریم"), what: tx("Whether this exact address is on a government sanctions list (OpenSanctions).", "اینکه همین آدرس در فهرست تحریم دولت‌ها هست یا نه (OpenSanctions).") },
    { id: "crypto.wallet", name: tx("Wallet activity", "فعالیت کیف پول"), what: tx("Balance and recent transfers, read directly from the blockchain (Bitcoin, Ethereum, TRON/USDT).", "موجودی و انتقال‌های اخیر، مستقیم از بلاکچین (بیت‌کوین، اتریوم، ترون/تتر).") },
  ],
  name: [
    { id: "name.sanctions", name: tx("Sanctions & watch lists", "تحریم‌ها و فهرست‌های تحت نظر"), what: tx("Lists merged by OpenSanctions: OFAC, EU, UN, UK and more (data free for non-commercial use).", "منابع ادغام‌شده در OpenSanctions: OFAC، اتحادیه اروپا، سازمان ملل، بریتانیا و غیره (رایگان برای استفاده‌ی غیرتجاری).") },
    { id: "name.companies", name: tx("Company registry", "ثبت شرکت‌ها"), what: tx("Legal entities with a matching name in the global LEI registry (GLEIF).", "اشخاص حقوقی با نام مشابه در رجیستری جهانی LEI (GLEIF).") },
    ...MENTIONS,
  ],
  telegram: [
    { id: "telegram.channel", name: tx("Channel analysis", "تحلیل کانال"), what: tx("We read ~60 recent public posts: posting rate, reach, and which channels and sites it relies on.", "حدود 60 پست عمومی اخیر را می‌خوانیم: سرعت انتشار، بازدید، و کانال‌ها و سایت‌هایی که به آن‌ها تکیه دارد.") },
  ],
  place: [
    { id: "place.address", name: tx("Address", "آدرس"), what: tx("What is at this point, from OpenStreetMap.", "در این نقطه چه چیزی هست، از OpenStreetMap.") },
    { id: "place.satellite", name: tx("Satellite images", "تصاویر ماهواره‌ای"), what: tx("A detailed yearly image plus NASA's daily images for the last 5 days.", "یک تصویر سالانه‌ی دقیق و تصاویر روزانه‌ی ناسا برای 5 روز گذشته.") },
    { id: "place.weather", name: tx("Recent weather", "آب‌وهوای اخیر"), what: tx("Daily weather for the last 10 days (Open-Meteo) — to check photos and videos.", "آب‌وهوای روزانه‌ی 10 روز گذشته (Open-Meteo) — برای بررسی عکس‌ها و ویدیوها.") },
    { id: "place.sun", name: tx("Sun & shadows", "خورشید و سایه‌ها"), what: tx("Where the sun and shadows point at each hour today.", "خورشید و سایه‌ها در هر ساعت امروز به کدام سمت‌اند.") },
    { id: "place.events", name: tx("Nearby events", "رویدادهای نزدیک"), what: tx("Events from our Iran feed within 75 km in the last 30 days.", "رویدادهای فید ایران در شعاع 75 کیلومتر در 30 روز گذشته.") },
  ],
  ip: [
    { id: "ip.owner", name: tx("Owner", "مالک"), what: tx("The organisation the address is registered to (RDAP).", "سازمانی که آدرس به نامش ثبت شده (RDAP).") },
    { id: "ip.geo", name: tx("Location & network", "موقعیت و شبکه"), what: tx("Approximate city, provider and whether it is a VPN or data centre (ip-api).", "شهر تقریبی، ارائه‌دهنده و اینکه VPN یا دیتاسنتر است یا نه (ip-api).") },
    { id: "ip.ports", name: tx("Open services", "سرویس‌های باز"), what: tx("Ports and known vulnerabilities seen by internet scanners (Shodan InternetDB).", "پورت‌ها و آسیب‌پذیری‌هایی که اسکنرهای اینترنتی دیده‌اند (Shodan InternetDB).") },
    { id: "ip.rdns", name: tx("Reverse DNS", "DNS معکوس"), what: tx("The hostname the address reports for itself.", "نام میزبانی که آدرس برای خودش اعلام می‌کند.") },
  ],
};
