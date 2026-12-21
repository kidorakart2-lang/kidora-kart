import type { BannerArtwork, bannerPlacements } from "@banner";

export interface OrderAddress {
  fullName?: string;
  street?: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
  country?: string;
  phone?: string;
  email?: string;
}

export interface OrderPricing {
  subtotal?: number;
  discount?: { amount?: number };
  shipping?: number;
  total?: number;
  totalPaise?: number;
  dueNowPaise?: number;
  dueOnDeliveryPaise?: number;
}

export interface OrderItem {
  productId: string;
  name: string;
  images: string[];
  quantity: number;
  priceAtPurchase: number;
  subtotal?: number;
  isPersonalized: boolean;
  personalizedName?: string;
  colorId?: { name?: string; _id?: string };
  variantName?: string;
}

export interface OrderData {
  notes?: { internal?: string; customer?: string };
  _id?: number | string;
  orderId: string;
  status: string;
  createdAt: string;
  shippingAddress?: {
    fullName?: string;
    email?: string;
    phone?: string;
    address?: string;
    street?: string;
    area?: string;
    landmark?: string;
    instructions?: string;
    city?: string;
    state?: string;
    pincode?: string;
    country?: string;
  };
  items?: OrderItem[];
  pricing?: {
    total: number;
    subtotal?: number;
    shipping?: number;
    discount?: { amount?: number };
    tax?: number;
    totalPaise?: number;
    dueNowPaise?: number;
    dueOnDeliveryPaise?: number;
  };
  shipping?: {
    manual?: boolean;
    carrier?: string;
    estimatedDelivery?: string;
    trackingNumber?: string;
    trackingUrl?: string;
    shippedAt?: string;
    outForDeliveryAt?: string;
    deliveredAt?: string;
    shiprocketOrderId?: number;
    shiprocketShipmentId?: number;
    rtoRequested?: boolean;
    rtoOrderId?: number;
    rtoStatus?: string;
    fulfillmentCostPaise?: number;
  };
  payment?: {
    status?: string;
    method?: string;
    transactionId?: string;
    collectionMethod?: "online" | "cod";
    codCollectedAt?: string;
    codCollectionReference?: string;
    codRemittedAt?: string;
    codRemittanceReference?: string;
  };
  isGift?: boolean;
  giftMessage?: string;
  giftWrap?: boolean;
  statusHistory?: Array<{ id: string; status: string; timestamp: string }>;
  date?: string;
  orderDate?: string;
}

export interface ProductVariant {
  _id?: string;
  name: string;
  quantity: number;
  price: number;
  mrp?: number | null;
  image?: string;
}

export interface ProductColorGallery {
  colorId: string;
  images: string[];
}

export interface Product {
  _id: string;
  name: string;
  price: number;
  stock: number;
  discount_price: number;
  variants?: ProductVariant[];
  sku?: string;
  tags?: string[];
  videoUrl?: string;
  code: string;
  description: string;
  estimated_delivery_time: string;
  status: "active" | "inactive" | "draft";
  isNewArrival: boolean;
  isBestSeller: boolean;
  isPersonalized: boolean;
  isGift: boolean;
  giftImages: string[];
  order: number;
  image: string;
  images: string[];
  category: Array<{ _id: string } | string>;
  subCategory: Array<{ _id: string } | string>;
  colors: Array<{ _id: string } | string>;
  colorGalleries?: ProductColorGallery[];
  createdAt?: string;
  date?: string;
}

export interface Category {
  _id: string;
  name?: string;
  label?: string;
}

export interface SubCategory {
  _id: string;
  name: string;
  categoryId?: { _id: string; name: string };
  status: string;
  createdAt?: string;
}

export interface SubSubCategory {
  _id: string;
  name: string;
  subCategoryId?: { _id: string; name: string };
  status: string;
  createdAt?: string;
}

export interface MaterialItem {
  _id: string;
  name: string;
  order: number;
  status: boolean;
  description?: string;
  slug?: string;
  createdAt?: string;
}

export interface ColorItem {
  _id: string;
  name: string;
  code: string;
  order: number;
  status: boolean;
  createdAt?: string;
}

export interface Testimonial {
  _id?: string;
  title: string;
  description: string;
  rating: number;
  image?: string;
  status: boolean;
  address?: string;
  createdAt?: string;
}

export interface WhyChooseUsItem {
  _id?: string;
  icon: string;
  image?: string;
  title: string;
  description: string;
  status: boolean;
  createdAt?: string;
}

export interface Logo {
  _id: string;
  logo: string;
  status: boolean;
  isActive?: boolean;
  createdAt?: string;
}

export interface Banner extends BannerArtwork {
  _id: string;
  description: string;
  image: string;
  hideTextButton?: boolean;
  status: boolean;
  order?: number;
  __v?: number;
  deletedAt?: string | null;
  title?: string;
  subtitle?: string;
  ctaLabel?: string;
  placement?: typeof bannerPlacements[number];
  startsAt?: string | null;
  endsAt?: string | null;
  refreshRequired?: boolean;
  link?: {
    type: string;
    target?: string;
    externalUrl?: string;
    url?: string;
    label?: string;
  } | null;
  createdAt?: string;
}

export interface FAQ {
  _id: string;
  question: string;
  answer: string;
  order: number;
  status: boolean;
  createdAt?: string;
}


export interface ProductFAQSet {
  _id: string;
  products: { _id: string; name: string; slug: string }[] | string[];
  entries: { question: string; answer: string; order: number }[];
  status: boolean;
  createdAt?: string;
}

export interface LinkOption {
  _id: string;
  name: string;
  slug: string;
}

export interface Review {
  _id?: string;
  productId: { _id: string; name: string };
  userId: { _id: string; name: string; email?: string };
  rating: number;
  comment: string;
  status: boolean | string;
  deletedAt?: string | null;
  createdAt?: string;
}

export interface User {
  _id?: string;
  name: string;
  email: string;
  phone?: string;
  status: string;
  createdAt?: string;
}

export interface PageItem {
  _id?: string;
  name: string;
  slug: string;
  description?: string;
  status: string;
  createdAt?: string;
}

export interface PaginatedResponse<T> {
  _data: T[];
  _pagination?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export type BooleanKeys = "isNewArrival" | "isBestSeller" | "isPersonalized" | "isGift";

export interface ProductFormData {
  name: string;
  description: string;
  sku: string;
  tags: string[];
  videoUrl: string;
  code: string;
  price: string;
  discount_price: string;
  stock: string;
  estimated_delivery_time: string;
  status: "active" | "inactive" | "draft";
  isNewArrival: boolean;
  isBestSeller: boolean;
  isPersonalized: boolean;
  isGift: boolean;
  order: number;
  variants: ProductVariant[];
  colorGalleries: ProductColorGallery[];
  mainImage: File | null;
  additionalImages: (File | null)[];
  mainImagePreview: string;
  additionalImagePreviews: string[];
  giftImages: (File | null)[];
  giftImagePreviews: string[];
}

export interface OrderUser {
  name?: string;
  email?: string;
}

export interface OrderCancellation {
  refundStatus?: string;
  refundAmount?: number;
  refundId?: string;
  refundError?: string;
  cancelledAt?: string;
  refundedAt?: string;
}

export interface RefundOrder {
  _id: string;
  orderId: string;
  userId?: OrderUser;
  status: string;
  payment?: { status?: string };
  pricing?: { total?: number };
  issue?: string;
  suggestedStatus?: string;
  cancellation?: OrderCancellation;
}

export interface CategorizedOrders {
  pending: RefundOrder[];
  initiated: RefundOrder[];
  completed: RefundOrder[];
  failed: RefundOrder[];
  mismatched: RefundOrder[];
}

export interface OrdersSummary {
  pending?: number;
  initiated?: number;
  completed?: number;
  failed?: number;
  mismatched?: number;
}

export interface AiHistoryItem {
  _id: string;
  prompt: string;
  response: string;
  messages?: unknown[];
  createdAt: string;
}

export interface MismatchedOrder {
  orderId: string;
  razorpay: {
    paymentId: string;
    amount: string;
    status: string;
    createdAt: string;
  };
  user?: {
    name?: string;
    email?: string;
  };
}

export interface SyncResult {
  scanned: number;
  fixed: number;
  failed: number;
  skipped: number;
  errors: Array<{ orderId: string; error: string }>;
  details: Array<{
    orderId: string;
    status: "fixed" | "skipped" | "failed";
    note: string;
  }>;
}

export interface AuditEntry {
  _id: string;
  action: string;
  admin: { _id: string; email: string } | null;
  target: { _id: string; email: string } | null;
  details: string;
  ip: string;
  createdAt: string;
}

export interface AiResponseItem {
  _id: string;
  prompt: string;
  response: string;
  status: string;
  createdAt: string;
}

export interface EmailLogEntry {
  _id: string;
  to: string;
  subject: string;
  template?: string | null;
  provider?: string | null;
  status: "sent" | "failed";
  attempts: number;
  deliveryStatus?: string | null;
  createdAt: string;
}

export interface EmailLogDetails extends EmailLogEntry {
  fromEmail?: string | null;
  providerId?: string | null;
  source?: string | null;
  error?: string | null;
  lastAttemptAt?: string | null;
  sentAt?: string | null;
  deliveredAt?: string | null;
  lastEvent?: string | null;
  adminEmail?: string | null;
  html?: string;
}

export interface EmailMailboxStats {
  total: number;
  sent: number;
  failed: number;
  failedLast24h: number;
}

export interface EmailListResponse {
  items: EmailLogEntry[];
  total: number;
  page: number;
  limit: number;
  stats: EmailMailboxStats;
}

export interface EmailProviderStatus {
  configured: boolean;
  resendConfigured: boolean;
  gmailConfigured: boolean;
  fromEmail: string;
  orderFromEmail: string;
  accountsFromEmail: string;
  appName: string;
  supportEmail: string;
  templates: string[];
}

export interface EmailRecipient {
  _id: string;
  name?: string;
  email: string;
}

export interface EmailSendResult {
  results: { to: string; status: "sent" | "failed"; error?: string }[];
  sent: number;
  failed: number;
}

export interface DashboardStats {
  totalOrders: number;
  totalRevenue: number;
  totalProducts: number;
  totalUsers: number;
  recentOrders: OrderData[];
  revenueData: { month: string; revenue: number }[];
  orderStatusData: { name: string; value: number }[];
  productCategoryData: { name: string; value: number }[];
}

export interface WhatsAppMessageEntry {
  _id: string;
  phone: string;
  purpose?: string | null;
  template?: string | null;
  language?: string | null;
  status: "sent" | "delivered" | "read" | "failed";
  costInr: number;
  error?: string | null;
  messageId?: string | null;
  sentAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  createdAt: string;
}

export interface WhatsAppMessageStats {
  total: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  estimatedCostInr: number;
  costLast30dInr: number;
  costRate: number;
}

export interface WhatsAppMessageListResponse {
  items: WhatsAppMessageEntry[];
  total: number;
  page: number;
  limit: number;
  stats: WhatsAppMessageStats;
}
