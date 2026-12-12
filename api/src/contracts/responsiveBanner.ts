// Shared by the API, admin editor and storefront. Keep this module platform-neutral.
export const bannerDevices = ["desktop", "tablet", "mobile"] as const;
export type BannerDevice = typeof bannerDevices[number];
export const bannerSpec = {
  desktop: { width: 1920, height: 1000, minWidth: 1024 },
  tablet: { width: 1200, height: 1000, minWidth: 640 },
  mobile: { width: 1080, height: 750, minWidth: 0 },
} as const;
export const bannerMaxFileBytes = 12 * 1024 * 1024;
export const maxImagePixels = 24_000_000;
export const maxImageEdge = 8192;
export const bannerCacheSeconds = 60;
export const bannerPlacements = ["homepage", "promotional", "category", "video"] as const;

export interface BannerImage {
  url: string;
  width?: number;
  height?: number;
  size?: number;
  originalWidth?: number;
  originalHeight?: number;
  originalSize?: number;
  mimeType?: string;
}

export type BannerImages = Partial<Record<BannerDevice, BannerImage>>;
export type BannerPositions = Partial<Record<BannerDevice, string>>;
export interface BannerArtwork {
  image?: string;
  images?: BannerImages;
  objectPosition?: BannerPositions;
  altText?: string;
}

export function bannerRatio(device: BannerDevice) {
  const { width, height } = bannerSpec[device];
  return width / height;
}

export function normalizeBannerPosition(value: string) {
  const match = /^(\d{1,3}(?:\.\d{1,2})?)% (\d{1,3}(?:\.\d{1,2})?)%$/.exec(value);
  if (!match || Number(match[1]) > 100 || Number(match[2]) > 100) return null;
  return `${Number(match[1])}% ${Number(match[2])}%`;
}

function imageSource(value?: string) {
  const src = value?.trim();
  if (!src || /[\s,\\]/.test(src)) return undefined;
  if (src.startsWith("/") && !src.startsWith("//")) return src;
  try {
    const url = new URL(src);
    if (["https:", "http:", "blob:"].includes(url.protocol) && !url.username && !url.password) return src;
  } catch {
    return undefined;
  }
}

export function bannerSources(banner: BannerArtwork, device: BannerDevice) {
  const { desktop, tablet, mobile } = banner.images ?? {};
  const legacy = banner.image;
  const urls = {
    desktop: [desktop?.url, legacy, tablet?.url, mobile?.url],
    tablet: [tablet?.url, desktop?.url, legacy, mobile?.url],
    mobile: [mobile?.url, tablet?.url, desktop?.url, legacy],
  };
  return [...new Set(urls[device].map(imageSource).filter((url): url is string => Boolean(url)))];
}

export const heroCopy = {
  eyebrow: "Fashion jewellery",
  title: "A Touch of Royalty.",
  subtitle: "A Lifetime of Beauty.",
  description: "Explore earrings, necklaces and bangles for everyday wear, celebrations and gifting.",
  primary: "Shop Now",
  secondary: "Our Story",
};
