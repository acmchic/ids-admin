import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/router";
import { useTranslation } from "next-i18next";
import Image from "next/dist/client/image";
import { BiSolidTShirt } from "react-icons/bi";
import { BiError } from "react-icons/bi";
import { toast } from "react-toastify";
import axios from "axios";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { useFailedOrders } from "../../hooks/useFailedOrders";

import { Table } from "@components/ui/table";
import Pagination from "@components/ui/pagination";
import ActionButtons from "@components/common/action-buttons";
import TitleWithSort from "@components/ui/title-with-sort";
import Link from "@components/ui/link";
import Button from "@components/ui/button";

import { useIsRTL } from "@utils/locals";
import { UsState } from "../../utils/us-states";
import { AlertTriangle, Eye, Loader2, Search, ShoppingBag, UploadCloud } from "lucide-react";
import { API_CONFIG, getApiUrl, ORDERS_URL } from "../../config/api";
import CreateIssueModal from "./create-issue-modal";
import ArtworkBuyersModal, { ArtworkBuyersTarget } from "./artwork-buyers-modal";
import { artworkKey, getArtworkRef } from "../../utils/orders/artwork-key";
import { getAuthCredentials } from "@utils/auth-utils";
import { determineAutoFulfillSelections } from "../../utils/orders/auto-fulfill-selection";

import {
  OrderPaginator,
  OrderStatus,
  SortOrder,
  UserAddress1,
} from "@ts-types/generated";

const ISSUE_API_BASE = (process.env.NEXT_PUBLIC_REST_API_ENDPOINT || "/api").replace(/\/+$/, "")

const logFulfilledOrders = async (orders: any[], statusCode: number) => {
  try {
    const now = new Date();
    const yyyyMM = now.toISOString().slice(0, 7); // e.g., "2025-06"
    const dd = now.toISOString().slice(8, 10); // e.g., "09"

    const ffName = statusCode === 68 ? "merchize" : statusCode === 9 ? "burger" : statusCode === 69 ? "mango" : "gearment";
    const logFileName = `/logs/${yyyyMM}/${dd}/${ffName}.log`;

    const logLines = orders.map(order => {
      const customerName = order.shipping_address?.shipping_name || "Unknown";
      return `${customerName}`;
    });

    await fetch('/api/log-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: logFileName, lines: logLines })
    });
  } catch (err) {
    console.error("Log error:", err);
  }
};

const logFulfilledOrdersError = async (orders: any[], statusCode: number, errorMessage: string) => {
  try {
    const now = new Date();
    const yyyyMM = now.toISOString().slice(0, 7);
    const dd = now.toISOString().slice(8, 10);

    const ffName = statusCode === 68 ? "merchize" : statusCode === 9 ? "burger" : statusCode === 69 ? "mango" : "gearment";
    const logFileName = `/logs/${yyyyMM}/${dd}/${ffName}.error.log`;

    const logLines = orders.map(order => {
      const customerName = order.shipping_address?.shipping_name || "Unknown";
      return `❌ ${customerName} | Order ID: ${order.id} | Error: ${errorMessage}`;
    });

    await fetch('/api/log-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: logFileName, lines: logLines })
    });
  } catch (err) {
    console.error("Log write error:", err);
  }
};

const getFulfillmentErrorMessage = (error: any): string => {
  return (
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    "Fulfillment failed. Please check logs."
  );
};


type IProps = {
  orders: OrderPaginator | null | undefined;
  onPagination: (current: number) => void;
  onSort: (current: any) => void;
  onOrder: (current: string) => void;
};

const nameToSlug = (name: string) =>
  name.replace(/T-Shirt/gi, "t-shirt")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .trim();

const colorToSlug = (color?: string): string | undefined => {
  if (!color) return undefined;
  const slug = color
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || undefined;
};

const normalizeProductSlugForUrl = (slug?: string): string => {
  if (!slug) return "";
  return slug.replace(/^customize-customize-/, "customize-");
};

const convertToAtworkUrl = (imgUrl: string, colorSlug?: string): string => {
  if (!imgUrl) return imgUrl;

  if (imgUrl.includes("/images/") && colorSlug) {
    const [prefix, path] = imgUrl.split("/images/");
    if (path) {
      return `${prefix}/media/3600/atwork/${colorSlug}/${path}`;
    }
  }

  if (imgUrl.includes("/media/")) {
    return imgUrl.replace(/\/media\/(\d+)\/[^/]+\//, "/media/$1/atwork/");
  }

  return imgUrl;
};

const parseVariation = (variation: any) => {
  if (!variation) return null;
  if (typeof variation === "string") {
    try {
      return JSON.parse(variation);
    } catch (error) {
      return null;
    }
  }
  return variation;
};

const parseImageData = (imgData: any) => {
  if (!imgData) return null;
  if (typeof imgData === "string") {
    try {
      return JSON.parse(imgData);
    } catch (error) {
      return null;
    }
  }
  return imgData;
};

const normalizeCustomizeImagePath = (imagePath?: string): string => {
  if (!imagePath) return "";

  try {
    const url = new URL(imagePath);
    const marker = "/uploads/customize/";
    const markerIndex = url.pathname.indexOf(marker);
    if (markerIndex !== -1) {
      return decodeURIComponent(url.pathname.slice(markerIndex + marker.length)).replace(/^\/+/, "");
    }
  } catch {
    // Not a full URL, continue with path normalization.
  }

  return imagePath
    .replace(/^https?:\/\/[^/]+\/uploads\/customize\//, "")
    .replace(/^\/?uploads\/customize\//, "")
    .replace(/^customize\//, "")
    .replace(/^\/+/, "");
};

const buildCustomizeImageUrlFromPath = (imagePath?: string): string | null => {
  const normalizedPath = normalizeCustomizeImagePath(imagePath);
  return normalizedPath ? `${process.env.NEXT_PUBLIC_CUSTOMIZE_API || "https://customize.idreamshirt.com"}/uploads/customize/${normalizedPath}` : null;
};

const isCustomizeImageUrl = (imageUrl?: string): boolean => {
  if (!imageUrl) return false;

  const normalizedUrl = imageUrl.toLowerCase();
  return normalizedUrl.includes("customize.idreamshirt.com")
    || normalizedUrl.includes("/uploads/customize/");
};

const isUploadedCustomizeImageUrl = (imageUrl?: string): boolean =>
  Boolean(imageUrl && imageUrl.toLowerCase().includes("/uploads/customize/"));

const appendImageCacheBuster = (imageUrl: string, cacheBuster?: number): string => {
  if (!imageUrl || !cacheBuster) return imageUrl;

  return `${imageUrl}${imageUrl.includes("?") ? "&" : "?"}v=${cacheBuster}`;
};

const buildCustomizeImageUrl = (product: any): string | null => {
  if (isUploadedCustomizeImageUrl(product?.customize_artwork_url)) {
    return product.customize_artwork_url;
  }

  const productImageUrl = product?.pivot?.img_url || product?.img_url;
  if (isUploadedCustomizeImageUrl(productImageUrl)) {
    return productImageUrl;
  }

  const images = parseImageData(product?.image);
  const imagePath = images?.[0]?.original
    || images?.original
    || images?.url
    || images?.path
    || product?.design_url
    || product?.pivot?.design_url;
  const imagePathLooksCustomize = String(imagePath || "").toLowerCase().includes("customize");
  const productIsMarkedCustomize = product?.is_customize === 1
    || product?.is_customize === true
    || Boolean(product?.customize_product_id || product?.pivot?.customize_product_id)
    || Boolean(product?.customize_slug || product?.pivot?.customize_slug)
    || String(product?.slug || "").startsWith("customize-");

  if (!imagePathLooksCustomize && !productIsMarkedCustomize) {
    return null;
  }

  return buildCustomizeImageUrlFromPath(imagePath);
};

const buildRegularProductImageUrls = (product: any): { display: string; link: string } => {
  const baseUrl = product?.img_url || product?.pivot?.img_url || "";
  if (!baseUrl) return { display: "", link: "" };

  const variation = parseVariation(product?.pivot?.variation || product?.variation);
  const colorSlug = colorToSlug(variation?.color);

  return {
    display: convertToAtworkUrl(baseUrl, colorSlug),
    link: baseUrl,
  };
};

const getFolderPath = (url?: string): string => {
  if (!url) return "CUSTOMIZE";
  if (url.includes("/images/")) {
    return url.split("/images/")[1]?.split("/").slice(0, 2).join("/") || "N/A";
  }
  if (url.includes("/media/")) {
    const parts = url.split("/media/")[1]?.split("/") || [];
    return parts.slice(3, 5).join("/") || "N/A";
  }
  return "N/A";
};

const getImagePathForUpload = (url: string): string => {
  const parts = url.split("/");
  const imagesIndex = parts.indexOf("images");
  if (imagesIndex !== -1) {
    return parts.slice(imagesIndex + 1, -1).join("/");
  }

  const mediaIndex = parts.indexOf("media");
  if (mediaIndex !== -1) {
    return parts.slice(mediaIndex + 4, -1).join("/");
  }

  return "custom";
};

const getUploadTargetFromUrl = (url: string): { imagePath: string; fileName: string; storage: "images" | "customize" } => {
  const normalizedCustomizePath = normalizeCustomizeImagePath(url);

  if (url.includes("/uploads/customize/") || normalizedCustomizePath !== url) {
    const parts = normalizedCustomizePath.split("/").filter(Boolean);
    const fileName = parts.pop() || "unknown";
    return {
      imagePath: parts.join("/"),
      fileName,
      storage: "customize",
    };
  }

  return {
    imagePath: getImagePathForUpload(url),
    fileName: url.split("/").pop() || "unknown",
    storage: "images",
  };
};

// Function to get original artwork URL from pivot.img_url
const getOriginalArtworkUrl = (pivotImgUrl: string): string => {
  // pivotImgUrl is usually the original artwork URL like:
  // https://api.idreamshirt.com/images/ids/gmc/the-kakashi-andamp;amp;amp;-pakkun-show_bb5.png
  // Just return it directly
  return pivotImgUrl;
};

const applyUpcasedColor = (color?: string) => color?.toUpperCase();

const formatCurrency = (value: number) => value?.toFixed(2);

const countByStatus = (orders: any[] | undefined, statusId: number) =>
  orders?.filter((order) => Number(order.status?.id) === statusId).length ?? 0;

const countInStatuses = (orders: any[] | undefined, ids: number[]) =>
  orders?.filter((order) => ids.includes(Number(order.status?.id))).length ?? 0;

const buildProductImageUrls = (product: any, apiUrl: string) => {
  const customizeUrl = buildCustomizeImageUrl(product);
  if (customizeUrl) {
    return {
      display: customizeUrl,
      link: customizeUrl,
      isCustomize: true,
    };
  }

  const regular = buildRegularProductImageUrls(product);
  return {
    display: regular.display,
    link: regular.link,
    isCustomize: false,
  };
};

const hasOrderError = (order: any, failedOrders: any[]) =>
  order?.status?.id === 78 || failedOrders.some((failed) => failed.order_id === order.order_num);

const formatIssueNoteTags = (notes?: string | null) => {
  if (!notes) return [];
  return notes.split("|").map((note) => note.trim()).filter(Boolean);
};

const getPresetLabel = (value: string) =>
  NEW_ISSUE_PRESETS.find((preset) => preset.value === value)?.label || value;

const composeNewIssueNote = (selectedTags: string[], otherNote: string) => {
  const formatted: string[] = [];

  selectedTags.forEach((tag) => {
    if (tag === "other") {
      return;
    }
    formatted.push(getPresetLabel(tag));
  });

  if (selectedTags.includes("other")) {
    const trimmed = otherNote.trim();
    if (!trimmed) {
      throw new Error("Vui lòng nhập ghi chú cho mục Other");
    }
    formatted.push(trimmed);
  }

  return formatted.join(" | ");
};

const getDefaultNewIssueTags = (notes?: string | null) => {
  if (!notes) {
    return { selections: [] as string[], otherNote: "" };
  }

  const parts = notes.split("|").map((part) => part.trim()).filter(Boolean);

  const selections: string[] = [];
  let otherNote = "";

  parts.forEach((part) => {
    const preset = NEW_ISSUE_PRESETS.find((item) => item.label === part);
    if (preset) {
      if (preset.value === "other") {
        selections.push("other");
      } else {
        selections.push(preset.value);
      }
    } else {
      otherNote = otherNote ? `${otherNote} ${part}` : part;
    }
  });

  if (otherNote && !selections.includes("other")) {
    selections.push("other");
  }

  return { selections, otherNote };
};


const OrderList = ({ orders, onPagination, onSort, onOrder }: IProps) => {
  const { data, paginatorInfo } = orders ?? {};
  const { t } = useTranslation();
  const router = useRouter();
  const { alignLeft } = useIsRTL();
  
  // Hook to get failed orders - no auto refresh
  // Note: Only call this hook once at the top level
  const { failedOrders = [], loading: failedOrdersLoading = false } = useFailedOrders(0);

  // Function to check if order is in failed orders list
  const isFailedOrder = (orderNum: string) => {
    return failedOrders.some(failedOrder => failedOrder.order_id === orderNum);
  };

  // Function to check if order has customize artwork
  const isCustomizeOrder = (record: any) => {
    if (!record.products || !Array.isArray(record.products)) return false
  
    return record.products.some((product: any) => {
      if (product.is_customize && product.image) {
        try {
          const images = JSON.parse(product.image)
          if (images.length && images[0].original) {
            return images[0].original.toLowerCase().includes("customize")
          }
        } catch {
          return false
        }
        return false
      } else {
        const imgUrl = product.pivot?.img_url || product.img_url || ""
        return imgUrl.toLowerCase().includes("customize")
      }
    })
  }
  
  // Function to check if order has open ticket
  const hasOpenTicket = (orderId: string | number) => {
    return allIssues.some((issue: any) => 
      String(issue.order_id) === String(orderId) && issue.status === 'open'
    );
  }
  
  
  const [loadingRows, setLoadingRows] = useState<Record<string, boolean>>({});
  const [selectedOrders, setSelectedOrders] = useState<Record<string, number>>({});
  const [premiumTshirtCodes, setPremiumTshirtCodes] = useState<Record<string, '3001' | '1717'>>({});
  const [sortingObj, setSortingObj] = useState<{ sort: SortOrder; column: string | null }>({ sort: SortOrder.Desc, column: null });
  const [uploadingImages, setUploadingImages] = useState<Record<string, boolean>>({});
  const [imageCacheBusters, setImageCacheBusters] = useState<Record<string, number>>({});
  // A new page load must also use a new URL so stale CDN/browser entries are
  // not reused after the underlying artwork file has been overwritten.
  const [pageImageCacheBuster] = useState(() => Date.now());
  const [selectionSummary, setSelectionSummary] = useState<string>("");
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  
  // Create Issue Modal state
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [selectedOrderForIssue, setSelectedOrderForIssue] = useState<any>(null);
  
  // Issue stats state
  const [issueStats, setIssueStats] = useState<{ openCount: number; orderIds: string[] }>({ openCount: 0, orderIds: [] });
  const [showOpenIssues, setShowOpenIssues] = useState(false);
  const [allIssues, setAllIssues] = useState<any[]>([]);
  
  // State for fulfill progress
  const [fulfillProgress, setFulfillProgress] = useState<{
    isProcessing: boolean;
    currentOrder: string;
    completed: number;
    total: number;
  }>({
    isProcessing: false,
    currentOrder: '',
    completed: 0,
    total: 0
  });

  const loadIssueStats = useCallback(async () => {
    try {
      if (!ISSUE_API_BASE) return;
      const response = await fetch(`${ISSUE_API_BASE}/issues/stats`);
      const result = await response.json();
      if (response.ok && result.success) {
        setIssueStats({
          openCount: result.openCount,
          orderIds: result.orderIds,
        });
      }
    } catch (error) {
      console.error('Failed to load issue stats:', error);
    }
  }, []);

  const loadAllIssues = useCallback(async () => {
    try {
      // Load all open issues with type "new"
      if (!ISSUE_API_BASE) return;
      const response = await fetch(`${ISSUE_API_BASE}/issues/open`);
      const result = await response.json();
      if (response.ok && result.success) {
        setAllIssues(result.issues || []);
      }
    } catch (error) {
      console.error('Failed to load all issues:', error);
    }
  }, []);

  // Load issue stats and all issues
  useEffect(() => {
    loadIssueStats();
    loadAllIssues();
  }, [loadIssueStats, loadAllIssues]);

  const handleToggleOpenIssues = () => {
    setShowOpenIssues(!showOpenIssues);
  };

  // How many paid orders each artwork on this page has sold: one grouped
  // request per page instead of one per row.
  const [artworkSales, setArtworkSales] = useState<Record<string, number>>({});
  const [artworkSalesLoading, setArtworkSalesLoading] = useState(false);
  const [buyersTarget, setBuyersTarget] = useState<ArtworkBuyersTarget | null>(null);

  useEffect(() => {
    const productIds = new Set<string>();
    const imgUrls = new Set<string>();
    (data || []).forEach((order: any) =>
      (order.products || []).forEach((product: any) => {
        const ref = getArtworkRef(product);
        if (ref?.productId) productIds.add(ref.productId);
        else if (ref?.imgUrl) imgUrls.add(ref.imgUrl);
      })
    );
    if (!productIds.size && !imgUrls.size) {
      setArtworkSales({});
      return;
    }

    let cancelled = false;
    setArtworkSalesLoading(true);
    axios
      .post(
        "/api/orders/artwork-sales",
        { product_ids: Array.from(productIds), img_urls: Array.from(imgUrls) },
        { headers: { Authorization: `Bearer ${getAuthCredentials().token}` } }
      )
      .then(({ data: result }) => {
        if (!cancelled) setArtworkSales(result?.counts || {});
      })
      .catch((error) => console.error("Failed to load artwork sales:", error))
      .finally(() => {
        if (!cancelled) setArtworkSalesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [data]);

  const renderArtworkSales = (product: any, imageUrl: string, code: string) => {
    const ref = getArtworkRef(product);
    if (!ref) return null;
    const count = artworkSales[artworkKey(ref)];

    return (
      <div className="mt-1 flex items-center justify-center gap-1">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
            count && count > 1 ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"
          }`}
          title="Số đơn đã bán (đã thanh toán)"
        >
          <ShoppingBag className="h-3 w-3" />
          {count === undefined ? (artworkSalesLoading ? "…" : 0) : count} đơn
        </span>
        <button
          type="button"
          onClick={() => setBuyersTarget({ ref, name: product.name, code, imageUrl })}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-gray-300 text-xs text-gray-700 hover:bg-gray-100"
          title="Xem khách hàng đã mua artwork này"
        >
          <Eye className="h-3 w-3" />
          View
        </button>
      </div>
    );
  };

  // Filter displayed orders based on showOpenIssues - wrapped in useMemo
  const displayedOrders = useMemo(() => {
    if (showOpenIssues && issueStats.orderIds.length > 0) {
      return data?.filter(order => issueStats.orderIds.includes(String(order.id)));
    }
    return data;
  }, [showOpenIssues, issueStats.orderIds, data]);

  // Function to select all G orders with status = 1 (skip orders with open tickets)
  const handleSelectAllG = () => {
    const ordersWithStatus1 = data?.filter(order => {
      return Number(order.status?.id) === 1 && !hasOpenTicket(order.id);
    }) || [];
    
    const skippedCount = data?.filter(order => 
      Number(order.status?.id) === 1 && hasOpenTicket(order.id)
    ).length || 0;
    
    const newSelections: Record<string, number> = {};
    ordersWithStatus1.forEach(order => {
      newSelections[order.id] = 2; // G status
    });
    setSelectedOrders(newSelections);
    setSelectionSummary("");
    
    console.log(`✅ All G: Selected ${ordersWithStatus1.length} orders with status = 1`);
    if (skippedCount > 0) {
      toast.info(`Đã bỏ qua ${skippedCount} đơn có ticket đang open`);
    }
  };

  // Function to select all B orders with status = 1 (skip orders with open tickets)
  const handleSelectAllB = () => {
    const ordersWithStatus1 = data?.filter(order => {
      return Number(order.status?.id) === 1 && !hasOpenTicket(order.id);
    }) || [];
    
    const skippedCount = data?.filter(order => 
      Number(order.status?.id) === 1 && hasOpenTicket(order.id)
    ).length || 0;
    
    const newSelections: Record<string, number> = {};
    ordersWithStatus1.forEach(order => {
      newSelections[order.id] = 9; // B status
    });
    setSelectedOrders(newSelections);
    setSelectionSummary("");
    
    console.log(`✅ All B: Selected ${ordersWithStatus1.length} orders with status = 1`);
    if (skippedCount > 0) {
      toast.info(`Đã bỏ qua ${skippedCount} đơn có ticket đang open`);
    }
  };

  // Function to select all M orders with status = 1 or 78 (skip orders with open tickets)
  const handleSelectAllM = () => {
    const ordersWithStatus = data?.filter(order => {
      const statusId = Number(order.status?.id);
      return (statusId === 1 || statusId === 78) && !hasOpenTicket(order.id);
    }) || [];
    
    const skippedCount = data?.filter(order => {
      const statusId = Number(order.status?.id);
      return (statusId === 1 || statusId === 78) && hasOpenTicket(order.id);
    }).length || 0;
    
    const newSelections: Record<string, number> = {};
    ordersWithStatus.forEach(order => {
      newSelections[order.id] = 69; // M status
    });
    setSelectedOrders(newSelections);
    setSelectionSummary("");
    
    console.log(`✅ All M: Selected ${ordersWithStatus.length} orders with status = 1 or 78`);
    if (skippedCount > 0) {
      toast.info(`Đã bỏ qua ${skippedCount} đơn có ticket đang open`);
    }
  };

  const handleSelectAuto = () => {
    const eligibleOrders = data?.filter(order => {
      const statusId = Number(order.status?.id);
      return (statusId === 1 || statusId === 78) && !hasOpenTicket(order.id);
    }) || [];
    
    const skippedCount = data?.filter(order => {
      const statusId = Number(order.status?.id);
      return (statusId === 1 || statusId === 78) && hasOpenTicket(order.id);
    }).length || 0;
    
    if (eligibleOrders.length === 0) {
      toast.info("Không có đơn nào ở trạng thái 1 hoặc 78 để chọn.");
      if (skippedCount > 0) {
        toast.info(`Đã bỏ qua ${skippedCount} đơn có ticket đang open`);
      }
      return;
    }

    const suggestions = determineAutoFulfillSelections(eligibleOrders, {
      burgerStatusId: 9,
      mangoStatusId: 69,
    });

    const normalized: Record<string, number> = {};
    let burgerCount = 0;
    let mangoCount = 0;

    eligibleOrders.forEach(order => {
      const statusId = suggestions[order.id] ?? 69;
      normalized[order.id] = statusId;
      if (statusId === 9) burgerCount += 1;
      if (statusId === 69) mangoCount += 1;
    });

    setSelectedOrders(normalized);
    setSelectionSummary(`Đã chọn ${eligibleOrders.length} đơn: Burger ${burgerCount}, Mango ${mangoCount}`);
    if (skippedCount > 0) {
      toast.info(`Đã bỏ qua ${skippedCount} đơn có ticket đang open`);
    }
  };

  const onHeaderClick = (column: string | null) => ({
    onClick: () => {
      onSort((cur: SortOrder) => (cur === SortOrder.Desc ? SortOrder.Asc : SortOrder.Desc));
      onOrder(column!);
      setSortingObj({
        sort: sortingObj.sort === SortOrder.Desc ? SortOrder.Asc : SortOrder.Desc,
        column,
      });
    },
  });

  const handleUnifiedFulfill = async () => {
    const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));
    
    // Delay between requests to avoid overwhelming the fulfillment servers
    // 200ms = 5 requests/second, safe for most APIs
    // Can be reduced to 100ms if servers can handle higher load
    const FULFILL_DELAY = 200; // milliseconds

    try {
      const grouped: Record<number, any[]> = {};
      let skippedOrders: any[] = [];
      
      data?.forEach(order => {
        const status = selectedOrders[order.id];
        if (status) {
          // Skip orders with open tickets
          if (hasOpenTicket(order.id)) {
            skippedOrders.push(order);
            return;
          }
          
          if (!grouped[status]) grouped[status] = [];
          grouped[status].push(order);
        }
      });

      // Show warning if some orders were skipped
      if (skippedOrders.length > 0) {
        const skippedNames = skippedOrders.map(o => 
          o.shipping_address?.shipping_name || o.order_num || o.id
        ).join(', ');
        toast.warning(`⚠️ Đã bỏ qua ${skippedOrders.length} đơn có ticket đang open: ${skippedNames}`, {
          autoClose: 5000
        });
      }

      // Calculate total orders (excluding skipped)
      const totalOrders = Object.values(grouped).flat().length;
      
      // Initialize progress
      setFulfillProgress({
        isProcessing: true,
        currentOrder: '',
        completed: 0,
        total: totalOrders
      });

      let completedCount = 0;
      let failedCount = 0;

      for (const status of Object.keys(grouped)) {
        const ordersForStatus = grouped[+status];

        for (const order of ordersForStatus) {
          // Update current order being processed
          const customerName = order.shipping_address?.shipping_name || 'Unknown';
          setFulfillProgress(prev => ({
            ...prev,
            currentOrder: `${customerName} (${order.order_num || order.id})`,
            completed: completedCount
          }));

          try {
            await axios.put(`${ORDERS_URL}/orders/${order.id}`, {
              status: +status,
              premium_tshirt_code: premiumTshirtCodes[String(order.id)] || '3001',
            });
            await logFulfilledOrders([order], +status);
          } catch (err: any) {
            console.error(`❌ Failed to fulfill order ${order.id}`, err);

            failedCount++;
            const errMsg = getFulfillmentErrorMessage(err);
            toast.error(errMsg, { autoClose: 7000 });

            await logFulfilledOrdersError([order], +status, errMsg);
          }

          completedCount++;
          setFulfillProgress(prev => ({
            ...prev,
            completed: completedCount
          }));

          await sleep(FULFILL_DELAY);
        }
      }

      // Show completion
      setFulfillProgress(prev => ({
        ...prev,
        currentOrder: 'DONE ✅',
        completed: totalOrders
      }));

      if (failedCount > 0) {
        toast.error(`❌ ${failedCount}/${totalOrders} fulfillments failed. Please check error logs.`);
      } else {
        toast.success(`✅ DONE! All ${totalOrders} orders fulfilled.`);
      }
      setSelectedOrders({});
      setSelectionSummary("");
      
      // Hide progress after 2 seconds
      setTimeout(() => {
        setFulfillProgress({
          isProcessing: false,
          currentOrder: '',
          completed: 0,
          total: 0
        });
      }, 2000);

    } catch (e) {
      console.error(e);
      toast.error("Some fulfillments failed.");
      setFulfillProgress({
        isProcessing: false,
        currentOrder: '',
        completed: 0,
        total: 0
      });
    }
  };

  // Function to decode HTML entities in filename
  const decodeHtmlEntities = (str: string): string => {
    const textarea = document.createElement('textarea');
    textarea.innerHTML = str;
    return textarea.value;
  };

  const handleImageUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
    productId: string,
    imagePath: string,
    fileName: string,
    storage: "images" | "customize" = "images"
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast.error('Vui lòng chọn file ảnh');
      return;
    }

    // Validate file size (max 25MB)
    if (file.size > 25 * 1024 * 1024) {
      toast.error('Kích thước file phải nhỏ hơn 25MB');
      return;
    }

    const uploadKey = `${productId}-image`;
    setUploadingImages(prev => ({ ...prev, [uploadKey]: true }));

    // Decode HTML entities in fileName (fix &amp;amp;amp; issue)
    const decodedFileName = decodeHtmlEntities(fileName);

    // Fallback timeout to reset button state if upload hangs
    const fallbackTimeout = setTimeout(() => {
      setUploadingImages(prev => ({ ...prev, [uploadKey]: false }));
      if (fileInputRefs.current[uploadKey]) {
        fileInputRefs.current[uploadKey]!.value = '';
      }
      toast.error('Upload timeout. Vui lòng thử lại.');
    }, 130000);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('path', imagePath);
      formData.append('fileName', decodedFileName);
      formData.append('storage', storage);
      formData.append('forceReplace', '1');

      const response = await fetch('/api/upload-image', {
        method: 'POST',
        body: formData,
      });

      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        const text = await response.text();
        console.error('Non-JSON response:', text);
        throw new Error(`Server returned non-JSON response: ${response.status} ${response.statusText}`);
      }

      const result = await response.json();

      if (response.ok) {
        // The remote file is overwritten at the same URL. Change the URL
        // query string so Next/Image and the CDN cannot reuse the old image.
        setImageCacheBusters(prev => ({ ...prev, [productId]: Date.now() }));
        toast.success('Upload thành công! Đã thay thế ảnh artwork.');
      } else {
        console.error('❌ Upload failed:', result);
        toast.error(`Upload thất bại: ${result.error || result.details || 'Lỗi không xác định'}`);
      }
    } catch (error) {
      console.error('Upload error:', error);
      if (error instanceof TypeError && error.message.includes('fetch')) {
        toast.error('Lỗi mạng. Vui lòng kiểm tra kết nối và thử lại.');
      } else {
        toast.error('Upload thất bại. Vui lòng thử lại.');
      }
    } finally {
      clearTimeout(fallbackTimeout);
      setUploadingImages(prev => ({ ...prev, [uploadKey]: false }));
      if (fileInputRefs.current[uploadKey]) {
        fileInputRefs.current[uploadKey]!.value = '';
      }
    }
  };

  const getProductUploadKey = (product: any): string => {
    const productIdentifier = product.order_product_id || product.id || product.product_id;
    return `${product.order_id || "order"}-${productIdentifier}`;
  };

  const renderProductImageUploadButton = (product: any, sourceUrl: string) => {
    if (!sourceUrl) return null;

    const uploadTarget = getUploadTargetFromUrl(sourceUrl);
    const productKey = getProductUploadKey(product);
    const uploadKey = `${productKey}-image`;
    const isUploading = Boolean(uploadingImages[uploadKey]);

    const handleClickUpload = () => {
      if (isUploading) return;

      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.onchange = (event) => {
        void handleImageUpload(
          event as any,
          productKey,
          uploadTarget.imagePath,
          uploadTarget.fileName,
          uploadTarget.storage
        );
        input.remove();
      };
      document.body.appendChild(input);
      input.click();
    };

    return (
      <Button
        onClick={handleClickUpload}
        disabled={isUploading}
        variant="outline"
        size="small"
        title="Replace this product image"
      >
        {isUploading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <UploadCloud className="h-4 w-4" />
        )}
      </Button>
    );
  };


  const columns = [
    {
      title: "Fulfill",
      dataIndex: "id",
      key: "select",
      align: "center",
      width: 150,
      render: (_: any, row: any) => {
        const hasClassicTee = row.products?.some((product: any) => {
          const variant = (typeof product.pivot?.variation === 'string') 
            ? JSON.parse(product.pivot.variation) 
            : (product.pivot?.variation || null);
          const variantName = nameToSlug(variant?.name || "");
          return variantName.includes("classic-t-shirt");
        });

        const orderHasOpenTicket = hasOpenTicket(row.id);

        return (
          <div className="flex flex-col justify-center gap-2">
            {/* Row 1: Fulfill buttons */}
            <div className="flex flex-row justify-center gap-2">
              {/* G Button */}
              <button
                onClick={() => {
                  if (orderHasOpenTicket) {
                    toast.error("⚠️ Cần resolved ticket trước khi fulfill");
                    return;
                  }
                  setSelectedOrders(prev => ({ ...prev, [row.id]: 2 }));
                }}
                disabled={orderHasOpenTicket}
                className={`px-3 py-2 rounded-md border text-white text-sm ${
                  orderHasOpenTicket
                    ? 'bg-gray-400 cursor-not-allowed opacity-50'
                    : 'bg-blue-500 hover:bg-blue-600'
                } ${selectedOrders[row.id] === 2 ? 'ring-2 ring-offset-1 ring-blue-300' : ''}`}
                title={orderHasOpenTicket ? "Order có ticket đang open" : ""}
              >
                G
              </button>
              
              {/* B Button */}
              <button
                onClick={() => {
                  if (orderHasOpenTicket) {
                    toast.error("⚠️ Cần resolved ticket trước khi fulfill");
                    return;
                  }
                  setSelectedOrders(prev => ({ ...prev, [row.id]: 9 }));
                }}
                disabled={orderHasOpenTicket}
                className={`px-3 py-2 rounded-md border text-white text-sm ${
                  orderHasOpenTicket
                    ? 'bg-gray-400 cursor-not-allowed opacity-50'
                    : 'bg-red-500 hover:bg-red-600'
                } ${selectedOrders[row.id] === 9 ? 'ring-2 ring-offset-1 ring-red-300' : ''}`}
                title={orderHasOpenTicket ? "Order có ticket đang open" : ""}
              >
                B
              </button>
              
              {/* M Button */}
              <button
                onClick={() => {
                  if (orderHasOpenTicket) {
                    toast.error("⚠️ Cần resolved ticket trước khi fulfill");
                    return;
                  }
                  setSelectedOrders(prev => ({ ...prev, [row.id]: 69 }));
                }}
                disabled={orderHasOpenTicket}
                className={`px-3 py-2 rounded-md border text-white text-sm ${
                  orderHasOpenTicket
                    ? 'bg-gray-400 cursor-not-allowed opacity-50'
                    : 'bg-green-500 hover:bg-green-600'
                } ${selectedOrders[row.id] === 69 ? 'ring-2 ring-offset-1 ring-green-300' : ''}`}
                title={orderHasOpenTicket ? "Order có ticket đang open" : ""}
              >
                M
              </button>
              
              {/* Clear button */}
              {selectedOrders[row.id] && (
                <button
                  onClick={() => {
                    setSelectedOrders(prev => {
                      const newSelections = { ...prev };
                      delete newSelections[row.id];
                      return newSelections;
                    });
                  }}
                  className="px-2 py-2 rounded-md border text-white bg-gray-500 hover:bg-gray-600 text-sm"
                  title="Clear selection for this order"
                >
                  ✕
                </button>
              )}
            </div>
            
            {/* Row 2: Ticket Button + Open Issue Notes */}
            <div className="flex flex-col items-center mt-5">
              <button
                onClick={() => {
                  setSelectedOrderForIssue(row);
                  setIsIssueModalOpen(true);
                }}
                className="px-2 py-1 rounded-md border text-white bg-purple-500 hover:bg-purple-600 text-xs inline-flex items-center gap-1"
                title="Ticket"
              >
                <BiError /> Ticket
              </button>
              
              {(() => {
                // Find any open issue for this order that has notes
                const openIssue = allIssues.find((issue: any) => {
                  const match = String(issue.order_id) === String(row.id) && 
                    issue.status === 'open' &&
                    issue.notes;
                  
                  if (String(issue.order_id) === String(row.id)) {
                    console.log(`🔍 Checking order ${row.id}:`, {
                      issue_order_id: issue.order_id,
                      row_id: row.id,
                      status: issue.status,
                      notes: issue.notes,
                      match
                    });
                  }
                  
                  return match;
                });
                
                if (openIssue) {
                  const noteText = openIssue.notes;
                  const displayText = noteText.length > 30 ? `${noteText.substring(0, 30)}...` : noteText;
                  
                  return (
                    <div 
                      className="mt-1  text-red-600  max-w-full px-2 pt-4 text-center" 
                      title={noteText}
                    >
                      {displayText}
                    </div>
                  );
                }
                return null;
              })()}
            </div>
          </div>
        );
      },
    }
    ,

    {
      title: "Customer",
      dataIndex: "shipping_address",
      key: "shipping_info",
      align: alignLeft,
      width: 150,
      render: (shipping_address: UserAddress1, record: any) => {
        const name = shipping_address.shipping_name || "";
        const street = shipping_address.shipping_address1 || "";
        const city = shipping_address.shipping_city || "";
        const provinceCode = shipping_address.shipping_province_code || "";
        const zipcode = shipping_address.shipping_zipcode || "";
        const shippingMethod = shipping_address.shipping_method || "standard";

        const stateNames = UsState();
        const stateFullName = stateNames[provinceCode as keyof typeof stateNames] || provinceCode;

        // Validate zipcode

        const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${street}, ${city}, ${zipcode}, ${stateFullName} (US)`
        )}`;

        const handleCopy = () => {
          navigator.clipboard.writeText(name);
          toast.success("COPIED");
        };

        const orderCount = record.order_count || 1;
        const isFailed = isFailedOrder(record.order_num);
        
        // Type assertion for shipping_address fields
        const shippingAddr = shipping_address as any;

        const handleCopyOrderNum = () => {
          if (record.order_num) {
            navigator.clipboard.writeText(record.order_num);
            toast.success("COPIED ORDER NUMBER");
          }
        };

        return (
          <div className="text-sm text-blue-600 flex flex-col gap-8">
            <div>
              {/* Order Number - click to copy */}
              {record.order_num && (
                <p
                  className="cursor-pointer hover:underline text-indigo-600 font-semibold"
                  onClick={handleCopyOrderNum}
                  title="Click to copy order number"
                >
                  #{record.order_num}
                </p>
              )}
              
              {/* Detail link - click to open page */}
              {record.order_num && (
                <a
                  href={`${API_CONFIG.SITE_URL}/orders/${record.order_num}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-green-600 hover:underline cursor-pointer block mb-2"
                  title="View order details"
                >
                  Detail
                </a>
              )}
              
              <div className="flex items-center gap-2">
                <p
                  className="cursor-pointer hover:underline text-blue-500"
                  onClick={handleCopy}
                  title="Click to copy"
                >
                  {name}
                </p>
                {isFailed && (
                  <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800 animate-pulse">
                    ❌ FULFILL FAILED
                  </span>
                )}
              </div>

              {shippingMethod === "express" && (
                <p className="text-xs text-red-600 pt-6 font-semibold uppercase">Express Shipping</p>
              )}
              {shippingAddr.design_note && (
                <p className="text-xs text-red-600 pt-2 font-semibold break-words">
                  📝 NOTES: {shippingAddr.design_note.slice(0, 30)}{shippingAddr.design_note.length > 30 ? '...' : ''}
                </p>
              )}
            </div>

          </div>
        );
      },
    },


    {
      title: "Name",
      dataIndex: "products",
      key: "products",
      align: "center",
      width: 200,
      render: (products: any[]) => (
        <div className="flex flex-col gap-2">
          {products.map((product, index) => {
            const variant = (typeof product.pivot?.variation === 'string')
              ? JSON.parse(product.pivot.variation)
              : (product.pivot?.variation || null);

            const variantName = nameToSlug(variant?.name ?? "");
            const color = variant?.color ?? "";
            const size = variant?.size ?? "";
            const side = variant?.side ?? "";
            const customizeSlug = product.customize_slug || product.pivot?.customize_slug;
            const imageIsCustomize = isCustomizeImageUrl(product.pivot?.img_url || product.img_url);
            const isCustomizeProduct = product.is_customize === 1
              || product.is_customize === true
              || Boolean(product.customize_product_id || product.pivot?.customize_product_id)
              || Boolean(customizeSlug)
              || imageIsCustomize
              || String(product.slug || "").startsWith("customize-");

            return (
              <div key={`${product.id}-${index}`} className="mb-2 text-center">
                {/* Icon Search Google Images ở trên cùng */}
                <div className="flex justify-center mb-1">
                  <button
                    onClick={() => {
                      const searchQuery = `${product.name || variant?.name || ''} T-shirt`;
                      const googleImagesUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}&tbm=isch`;
                      window.open(googleImagesUrl, '_blank');
                    }}
                    className="p-1 hover:bg-gray-100 rounded-full transition-colors"
                    title="Search on Google Images"
                  >
                    <Search className="w-4 h-4 text-gray-600 hover:text-blue-600" />
                  </button>
                </div>

                {/* Hiển thị impress & click */}
                <p className="text-xs text-gray-700">
                  Imp: {product.impressions ?? 0} | Click: {product.clicks ?? 0}
                </p>

                {/* Tên sản phẩm (có link) */}
                <p
                  className="mt-1 text-sm cursor-pointer text-blue-500 hover:underline"
                  onClick={() => {
                    const rawSlug = customizeSlug || product.slug || "";
                    const productSlug = normalizeProductSlugForUrl(
                      isCustomizeProduct && !rawSlug.startsWith("customize-")
                        ? `customize-${rawSlug}`
                        : rawSlug
                    );
                    if (productSlug) {
                      window.open(
                        `${API_CONFIG.SITE_URL}/products/${productSlug}/${variantName}-${nameToSlug(color)}-size_${size}`,
                        "_blank"
                      );
                    }
                  }}
                >
                  {product.name && product.name.length > 20
                    ? `${product.name.slice(0, 20)}...`
                    : product.name || 'Unknown Product'}
                </p>

                {/* Hiển thị Color - Size - Side trên 1 dòng */}
                {(side || size || color) && (
                  <p className="text-xs text-gray-600 pt-2 font-medium">
                    {[color, size?.toUpperCase(), side].filter(Boolean).join(' - ')}
                  </p>
                )}

                {/* "2 side" line: the back uses a separate design file */}
                {variant?.two_side && variant?.back_design && (
                  <a
                    href={variant.back_design}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex flex-col items-center text-xs font-semibold text-red-600 hover:underline"
                    title="Design mặt sau riêng"
                  >
                    <img
                      src={variant.back_design}
                      alt="Back design"
                      className="w-14 h-14 object-contain bg-gray-100 rounded border border-red-300"
                    />
                    2 design: mặt sau riêng
                  </a>
                )}
              </div>
            );
          })}
        </div>
      ),
    }
    ,
    {
      title: "Image",
      dataIndex: "products",
      key: "products",
      align: "center",
      width: 200,
      render: (products: any[]) => (
        <div className="flex flex-col">
          {products.map((product, index) => {
            const imgUrl = product.pivot?.img_url || "";
            const match = imgUrl.split("/media/")[1]?.split("/")[0] || "";
            const upscaylImage = product.pivot?.upscayl_image || null;

            return (
              <div key={`${product.id}-${index}`} className="mb-2 text-center relative">
                {/* Product ID Text - Click to copy */}
                <div className="mb-1">
                  <span 
                    onClick={() => {
                      navigator.clipboard.writeText(String(product.id));
                      toast.success(`Copied ID: ${product.id}`);
                    }}
                    className="text-sm font-bold text-gray-700 cursor-pointer hover:text-blue-600 transition-colors"
                    title="Click to copy ID"
                  >
                    {product.id}
                  </span>
                </div>
                
                <Image
                  src={imgUrl}
                  alt={product.name || 'Product'}
                  width={100}
                  height={100}
                  className="rounded-md"
                  loading="lazy"
                  placeholder="blur"
                  blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAoDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAhEAACAQMDBQAAAAAAAAAAAAABAgMABAUGIWGRkqGx0f/EABUBAQEAAAAAAAAAAAAAAAAAAAMF/8QAGhEAAgIDAAAAAAAAAAAAAAAAAAECEgMRkf/aAAwDAQACEQMRAD8AltJagyeH0AthI5xdrLcNM91BF5pX2HaH9bcfaSXWGaRmknyJckliyjqTzSlT54b6bk+h0R//2Q=="
                />
                {match && (
                  <p className="pt-1">{match}</p>
                )}
                {/* Upscayl Image Icon */}
                {upscaylImage && (
                  <div className="pt-1 flex justify-center">
                    <a
                      href={upscaylImage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center w-6 h-6 bg-green-500 hover:bg-green-600 rounded-full text-white cursor-pointer transition-colors"
                      title="Click to view upscayl image"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                        />
                      </svg>
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ),
    },
    
   {
  title: "ATWORK",
  dataIndex: "products",
  key: "products",
  align: "center",
  width: 300,
  render: (products: any[]) => {
    /** ===============================
     *  🔧 Helper functions (Memoized)
     *  =============================== */
    const buildRegularImageUrls = (product: any): { display: string; link: string } => {
      const baseUrl = product.img_url || product.pivot?.img_url || "";
      if (!baseUrl) return { display: "", link: "" };

      const variation = parseVariation(product.pivot?.variation || product.variation);
      const colorSlug = colorToSlug(variation?.color);

      const displayUrl = convertToAtworkUrl(baseUrl, colorSlug);

      return {
        display: displayUrl,
        link: baseUrl,
      };
    };

    const getFolderPath = (url?: string): string => {
      if (!url) return "CUSTOMIZE";
      if (url.includes("/images/")) return url.split("/images/")[1]?.split("/").slice(0, 2).join("/") || "N/A";
      if (url.includes("/media/")) {
        const parts = url.split("/media/")[1]?.split("/") || [];
        return parts.slice(3, 5).join("/") || "N/A";
      }
      return "N/A";
    };

    /** ===============================
     *  🧩 Render each product (memoized)
     *  =============================== */
    return (
      <div className="flex flex-col">
        {products.map((product, index) => {
          let displayImgUrl = "";
          let linkUrl = "";
          let isCustomize = false;
          const isCustomizeProduct = product.is_customize === 1
            || product.is_customize === true
            || Boolean(product.customize_product_id)
            || Boolean(product.customize_slug)
            || isCustomizeImageUrl(product.pivot?.img_url || product.img_url)
            || String(product.slug || "").startsWith("customize-");

          if (isCustomizeProduct) {
            const url = buildCustomizeImageUrl(product);
            if (url) {
              displayImgUrl = url;
              linkUrl = url;
              isCustomize = true;
            }
          }

          if (!displayImgUrl && !isCustomizeProduct) {
            const { display, link } = buildRegularImageUrls(product);
            displayImgUrl = display;
            linkUrl = link;
          }

          const folderPath = getFolderPath(displayImgUrl);
          const hasCustomizeArtwork = isCustomize || isCustomizeProduct;
          const productKey = getProductUploadKey(product);
          const cacheBuster = imageCacheBusters[productKey] || pageImageCacheBuster;
          const displayImageSrc = appendImageCacheBuster(displayImgUrl, cacheBuster);
          const imageLinkUrl = appendImageCacheBuster(linkUrl, cacheBuster);

          if (!displayImgUrl) {
            return (
              <div key={`${product.id}-${index}`} className="mb-2 text-center">
                <div className="w-[130px] h-[150px] bg-gray-200 rounded-md flex items-center justify-center text-gray-500 text-xs">
                  No Image
                </div>
              </div>
            );
          }

          return (
            <div
              key={`${product.id}-${index}`}
              className={`mb-2 text-center p-2 rounded ${
                hasCustomizeArtwork ? "bg-yellow-100 border-2 border-yellow-400" : ""
              }`}
            >
              {hasCustomizeArtwork && (
                <div className="mb-1">
                  <span className="inline-block px-3 py-1 bg-yellow-500 text-white text-xs font-bold rounded shadow-md">
                    CUSTOMIZE
                  </span>
                </div>
              )}

              <div className="inline-block transition-transform transform relative">
                {/* 🧠 Next/Image tự cache theo src → không gọi lại server khi src không đổi */}
                <a href={imageLinkUrl} target="_blank" rel="noopener noreferrer">
                  <Image
                    src={displayImageSrc}
                    alt={product.name || "Product image"}
                    width={130}
                    height={150}
                    className="rounded-md object-cover"
                    loading="lazy"
                    priority={false}
                  />
                </a>
              </div>

              {/* 🔗 Image path */}
              <a
                href={imageLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`block mt-1 text-xs font-mono ${
                  folderPath.toLowerCase().includes("customize")
                    ? "text-green-500 font-bold animate-pulse"
                    : "text-gray-600"
                } hover:underline cursor-pointer`}
              >
                {folderPath.toUpperCase()}
              </a>

              {renderArtworkSales(product, displayImageSrc, folderPath.toUpperCase())}

              <div className="mt-1 flex justify-center">
                {renderProductImageUploadButton(product, linkUrl || displayImgUrl)}
              </div>
            </div>
          );
        })}
      </div>
    );
  },
}

,
    {
      title: (
        <TitleWithSort
          title={t("table:table-item-total")}
          ascending={sortingObj.sort === SortOrder.Asc && sortingObj.column === "total"}
          isActive={sortingObj.column === "total"}
        />
      ),
      className: "cursor-pointer",
      dataIndex: "total",
      key: "total",
      align: "center",
      width: 120,
      onHeaderCell: () => onHeaderClick("total"),
      render: (total: number, record: any) => {
        const discount = record.discount || 0;

        return (
          <div className="flex flex-col items-center gap-2">
            <span>
              {total.toFixed(2)}
              {discount > 0 && (
                <span className="text-red-500"> ({discount.toFixed(2)})</span>
              )}
            </span>
          </div>
        );
      },
    },

    {
      title: (
        <TitleWithSort
          title={t("table:table-item-order-date")}
          ascending={
            sortingObj.sort === SortOrder.Asc &&
            sortingObj.column === "created_at"
          }
          isActive={sortingObj.column === "created_at"}
        />
      ),
      className: "cursor-pointer",
      dataIndex: "created_at",
      key: "created_at",
      align: "left",
      onHeaderCell: () => onHeaderClick("created_at"),
      render: (date: string, record: any) => {
        dayjs.extend(relativeTime);
        dayjs.extend(utc);
        dayjs.extend(timezone);
        const orderCount = record.order_count || 1;
        const isRepeatCustomer = orderCount > 1;
        return (
          <div className="flex flex-col items-center gap-5">
            {isRepeatCustomer && (
              <span className="whitespace-nowrap font-semibold"  style={{ color: "red" }}>
                Đã mua {orderCount} lần
              </span>
            )}
            <span className="whitespace-nowrap">
              {dayjs.utc(date).tz(dayjs.tz.guess()).fromNow()}
            </span>
            
          </div>
        );
      },
    },
    {
      title: (
        <TitleWithSort
          title={t("table:table-item-status")}
          ascending={
            sortingObj.sort === SortOrder.Asc && sortingObj.column === "status"
          }
          isActive={sortingObj.column === "status"}
        />
      ),
      className: "cursor-pointer",
      dataIndex: "status",
      key: "status",
      align: alignLeft,
      onHeaderCell: () => onHeaderClick("status"),
      render: (status: OrderStatus) => {
        let additionalText = "";
        const statusId = Number(status?.id);

        if (statusId === 2) additionalText = "(Mango)";
        else if (statusId === 9) additionalText = "(Burgerprint)";
        else if (statusId === 8) additionalText = "(Printway)";
        else if (statusId === 68) additionalText = "(Merchize)";
        else if (statusId === 69) additionalText = "(MangoPrint)";

        if (statusId === 77) {
          return (
            <span className="text-red-600 font-semibold flex items-center gap-1">
              <AlertTriangle size={16} className="text-red-500" />
              Error
            </span>
          );
        }

        if (statusId === 78) {
          return (
            <span className="text-red-600 font-semibold flex items-center gap-1">
              <AlertTriangle size={16} className="text-red-500" />
              Fulfill Failed
            </span>
          );
        }

        return (
          <span
            className="whitespace-nowrap font-semibold"
            style={{ color: status?.color }}
          >
            {status?.name} {additionalText}
          </span>
        );
      },
    },

    {
      title: "Transactions",
      dataIndex: "tracking_number",
      key: "tracking",
      align: "center",
      width: 150,
      render: (_: any, row: any) => {
        const trackingNumber = row.tracking_number || "No Tracking";
        const trackingUrl = row.tracking_url || "";

        return (
          <div className="flex flex-col items-center text-sm text-blue-600">
            <p>{trackingNumber}</p>
            {trackingUrl && (
              <a
                href={trackingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline text-xs text-blue-500 mt-1"
              >
                View Tracking
              </a>
            )}
          </div>
        );
      },
    },


    {
      title: t("table:table-item-actions"),
      dataIndex: "id",
      key: "actions",
      align: "center",
      width: 150,
      render: (id: string, _: string, row: any) => {
        if (!id) return null;

        const orderHasOpenTicket = hasOpenTicket(id);
        const premiumTshirtCode = premiumTshirtCodes[String(id)] || '3001';

        const handleFulfill = async () => {
          if (orderHasOpenTicket) {
            toast.error("⚠️ Cần resolved ticket trước khi fulfill");
            return;
          }

          setLoadingRows((prev) => ({ ...prev, [id]: true }));

          try {
            await axios.put(`${ORDERS_URL}/orders/${id}`, {
              status: 2,
              premium_tshirt_code: premiumTshirtCode,
            });
            toast.success("Order fulfilled successfully!");
          } catch (error) {
            toast.error(getFulfillmentErrorMessage(error));
          } finally {
            setLoadingRows((prev) => ({ ...prev, [id]: false }));
          }
        };

        const handleBurger = async () => {
          if (orderHasOpenTicket) {
            toast.error("⚠️ Cần resolved ticket trước khi fulfill");
            return;
          }

          setLoadingRows((prev) => ({ ...prev, [`burger-${id}`]: true }));

          try {
            await axios.put(`${ORDERS_URL}/orders/${id}`, {
              status: 9,
              premium_tshirt_code: premiumTshirtCode,
            });
            toast.success("Burger order fulfilled successfully!");
          } catch (error) {
            toast.error(getFulfillmentErrorMessage(error));
          } finally {
            setLoadingRows((prev) => ({ ...prev, [`burger-${id}`]: false }));
          }
        };
        const handleMerchize = async () => {
          if (orderHasOpenTicket) {
            toast.error("⚠️ Cần resolved ticket trước khi fulfill");
            return;
          }

          setLoadingRows((prev) => ({ ...prev, [`merchize-${id}`]: true }));

          try {
            await axios.put(`${ORDERS_URL}/orders/${id}`, {
              status: 68,
              premium_tshirt_code: premiumTshirtCode,
            });
            toast.success("Merchize order fulfilled successfully!");
          } catch (error) {
            toast.error(getFulfillmentErrorMessage(error));
          } finally {
            setLoadingRows((prev) => ({ ...prev, [`merchize-${id}`]: false }));
          }
        };

        const handleMangoPrint = async () => {
          if (orderHasOpenTicket) {
            toast.error("⚠️ Cần resolved ticket trước khi fulfill");
            return;
          }

          setLoadingRows((prev) => ({ ...prev, [`mango-${id}`]: true }));

          try {
            const response = await axios.put(`${ORDERS_URL}/orders/${id}`, {
              status: 69,
              premium_tshirt_code: premiumTshirtCode,
            });
            if (response.data?.status === 78 || response.data?.status?.id === 78) {
              toast.error("MangoPrint fulfill failed. Please check logs.");
            } else {
              toast.success("MangoPrint order fulfilled successfully!");
            }
          } catch (error) {
            toast.error(getFulfillmentErrorMessage(error));
          } finally {
            setLoadingRows((prev) => ({ ...prev, [`mango-${id}`]: false }));
          }
        };

        return (
          <>
            <ActionButtons id={id} detailsUrl={`${router.asPath}/${id}`} />
            <div className="flex flex-col items-center gap-2">
              <label className="flex items-center">
                <select
                  value={premiumTshirtCode}
                  onChange={(event) => {
                    const value = event.target.value === '1717' ? '1717' : '3001';
                    setPremiumTshirtCodes((previous) => ({
                      ...previous,
                      [String(id)]: value,
                    }));
                  }}
                  className="rounded border border-gray-300 bg-white px-1 py-0.5 text-sm"
                  title="Chọn mã áo Premium T-Shirt khi fulfill"
                >
                  <option value="3001">3001</option>
                  <option value="1717">1717</option>
                </select>
              </label>

              {/* CUSTOMIZE Badge */}
              {isCustomizeOrder(row) && (
                <div className="mb-2">
                  <span className="inline-block bg-pink-500 text-white text-xs font-bold px-3 py-1 rounded animate-pulse">
                    CUSTOMIZE
                  </span>
                </div>
              )}
              
              {/* FULFILL FAILED Badge */}
              {row.status?.id === 78 && (
                <div className="mb-2">
                  <span className="inline-block bg-red-600 text-white text-xs font-bold px-3 py-1 rounded animate-pulse">
                    FULFILL FAILED
                  </span>
                </div>
              )}

              {/* MangoPrint Button */}
              <button
                onClick={handleMangoPrint}
                aria-busy={!!loadingRows[`mango-${id}`]}
                disabled={loadingRows[`mango-${id}`] || orderHasOpenTicket}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-white font-semibold transition ${
                  orderHasOpenTicket
                    ? 'bg-gray-400 cursor-not-allowed opacity-50'
                    : 'bg-green-600 hover:bg-green-700'
                }`}
                title={orderHasOpenTicket ? "Order có ticket đang open" : ""}
              >
                {loadingRows[`mango-${id}`] ? (
                  <span className="flex h-7 w-5 items-center justify-center">
                    <span className="flex h-7 w-5 items-center justify-center">
                    <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                  </span>
                  </span>
                ) : (
                  <span className="flex h-7 w-5 items-center justify-center text-lg">🥭</span>
                )}
                <span className="text-white font-semibold">Mango</span>
              </button>
              
              {/* Burger Button */}
              <button
                onClick={handleBurger}
                aria-busy={!!loadingRows[`burger-${id}`]}
                disabled={loadingRows[`burger-${id}`] || orderHasOpenTicket}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-white transition ${
                  orderHasOpenTicket
                    ? 'bg-gray-400 cursor-not-allowed opacity-50'
                    : 'bg-red-500 hover:bg-red-600'
                }`}
                title={orderHasOpenTicket ? "Order có ticket đang open" : ""}
              >
                {loadingRows[`burger-${id}`] ? (
                  <span className="flex h-7 w-5 items-center justify-center">
                    <span className="flex h-7 w-5 items-center justify-center">
                    <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                  </span>
                  </span>
                ) : (
                  <span className="flex h-7 w-5 items-center justify-center text-lg">🍔</span>
                )}
                Burger
              </button>

              {/* Merchize Button */}
              <button
                onClick={handleMerchize}
                aria-busy={!!loadingRows[`merchize-${id}`]}
                disabled={loadingRows[`merchize-${id}`] || orderHasOpenTicket}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-white transition ${
                  orderHasOpenTicket
                    ? 'bg-gray-400 cursor-not-allowed opacity-50'
                    : 'bg-green-500 hover:bg-green-600'
                }`}
                title={orderHasOpenTicket ? "Order có ticket đang open" : ""}
              >
                {loadingRows[`merchize-${id}`] ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  ''
                )}
                Merchize
              </button>
              
              {/* Fulfill Button */}
              <button
                onClick={handleFulfill}
                aria-busy={!!loadingRows[id]}
                disabled={loadingRows[id] || orderHasOpenTicket}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-white transition ${
                  orderHasOpenTicket
                    ? 'bg-gray-400 cursor-not-allowed opacity-50'
                    : 'bg-blue-500 hover:bg-blue-600'
                }`}
                title={orderHasOpenTicket ? "Order có ticket đang open" : ""}
              >
                {loadingRows[id] ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <BiSolidTShirt />
                )}
                Fulfill
              </button>
            </div>
          </>
        );
      },
    }

  ];

  return (
    <>
      {/* Failed Orders Alert Banner */}
      {failedOrders.length > 0 && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
              </div>
              <div className="ml-3">
                <h3 className="text-sm font-medium text-red-800">
                  ❌ {failedOrders.length} Order{failedOrders.length > 1 ? 's' : ''} Fulfill Failed
                </h3>
                <div className="mt-2 text-sm text-red-700">
                  <p>Customers: {failedOrders.map(order => `${order.customer_name} (${order.order_id})`).join(', ')}</p>
                </div>
              </div>
            </div>
            <div className="text-xs text-red-600 flex items-center gap-2">
              <span>{failedOrdersLoading ? 'Refreshing...' : 'Manual refresh only'}</span>
            </div>
          </div>
        </div>
      )}

      {/* Issue Stats Card */}
      <div className="mb-4">
        <div 
          onClick={handleToggleOpenIssues}
          className={`inline-flex items-center gap-3 px-4 py-3 rounded-lg cursor-pointer transition-all ${
            showOpenIssues 
              ? 'bg-red-100 border-2 border-red-500 shadow-md' 
              : 'bg-orange-50 border border-orange-200 hover:bg-orange-100'
          }`}
        >
          <div className="flex items-center justify-center w-10 h-10 bg-orange-500 rounded-full">
            <span className="text-white font-bold text-lg">⚠️</span>
          </div>
          <div>
            <p className="text-sm text-gray-600 font-medium">Open Issues</p>
            <p className="text-2xl font-bold text-orange-600">{issueStats.openCount}</p>
          </div>
          {showOpenIssues && (
            <div className="ml-2 px-2 py-1 bg-red-500 text-white text-xs rounded font-semibold">
              FILTERING
            </div>
          )}
        </div>
      </div>

      {/* Selection Controls */}
      <div className="mb-4 flex flex-wrap gap-4 items-center">
        <div className="flex gap-8">
          <button
            onClick={handleSelectAllG}
            className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            All G 
          </button>
          <button
            onClick={handleSelectAllB}
            className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 flex items-center gap-2"
          >
            <span className="flex h-7 w-5 items-center justify-center text-lg">🍔</span>
            All B 
          </button>
          <button
            onClick={handleSelectAllM}
            className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 font-semibold flex items-center gap-2"
          >
            <span className="flex h-7 w-5 items-center justify-center text-lg">🥭</span>
            All M 
          </button>
          <button
            onClick={handleSelectAuto}
            className="px-4 py-2 bg-indigo-500 text-white rounded hover:bg-indigo-600 font-semibold shadow"
          >
            All
          </button>
          <button
            onClick={() => {
              setSelectedOrders({});
              setSelectionSummary("");
            }}
            className="px-4 py-2 bg-gray-500 text-white rounded hover:bg-gray-600"
          >
            Clear All
          </button>
        </div>
        
        {Object.keys(selectedOrders).length > 0 && (
          <div className="flex items-center gap-4">
            <button
              className="px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={handleUnifiedFulfill}
              disabled={fulfillProgress.isProcessing}
            >
              {fulfillProgress.isProcessing ? (
                <span className="flex items-center gap-2">
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  Processing...
                </span>
              ) : (
                `Fulfill Selected (${Object.keys(selectedOrders).length})`
              )}
            </button>
            {selectionSummary && (
              <span className="text-sm text-gray-600">
                {selectionSummary}
              </span>
            )}
            
            {/* Progress indicator */}
            {fulfillProgress.isProcessing && (
              <div className="flex items-center gap-3 text-sm">
                <div className="bg-blue-100 px-3 py-2 rounded-lg border">
                  <div className="font-medium text-blue-800">
                    Progress: {fulfillProgress.completed}/{fulfillProgress.total}
                  </div>
                  <div className="text-blue-600 text-xs mt-1">
                    {fulfillProgress.currentOrder && (
                      <span>Processing: {fulfillProgress.currentOrder}</span>
                    )}
                  </div>
                </div>
                
                {/* Progress bar */}
                <div className="w-32 bg-gray-200 rounded-full h-2">
                  <div 
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{ 
                      width: `${fulfillProgress.total > 0 ? (fulfillProgress.completed / fulfillProgress.total) * 100 : 0}%` 
                    }}
                  ></div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="rounded overflow-hidden shadow mb-6">
        <Table
          //@ts-ignore
          columns={columns}
          emptyText={t("table:empty-table-data")}
          data={displayedOrders}
          rowKey="id"
          scroll={{ x: 1000 }}
          expandable={{ expandIconColumnIndex: -1 }}
          rowClassName={(record) => {
            const isCustomize = isCustomizeOrder(record);
            const isFailed = isFailedOrder(record.order_num || String(record.id));
            const isFulfillFailed = Number(record.status?.id) === 78;
            
            if ((isFailed || isFulfillFailed) && isCustomize) {
              return 'bg-red-200 hover:bg-red-300 border-l-4 border-red-500'; // Failed + Customize
            } else if (isFailed || isFulfillFailed) {
              return 'bg-red-100 hover:bg-red-200 border-l-4 border-red-500'; // Failed only
            } else if (isCustomize) {
              return 'bg-pink-100 hover:bg-pink-200'; // Customize only
            }
            return '';
          }}
        />
      </div>

      {!!paginatorInfo?.total && (
        <div className="flex justify-end items-center">
          <Pagination
            total={paginatorInfo.total}
            current={paginatorInfo.currentPage}
            pageSize={paginatorInfo.perPage}
            onChange={onPagination}
          />
        </div>
      )}

      <ArtworkBuyersModal target={buyersTarget} onClose={() => setBuyersTarget(null)} />

      {/* Create Issue Modal */}
      {selectedOrderForIssue && (
        <CreateIssueModal
          isOpen={isIssueModalOpen}
          onClose={() => {
            setIsIssueModalOpen(false);
            setSelectedOrderForIssue(null);
          }}
          order={selectedOrderForIssue}
          onIssueCreated={() => {
            // Reload issue stats and all issues after creating/resolving
            loadIssueStats();
            loadAllIssues();
          }}
        />
      )}
    </>
  );
};

export default OrderList;
