import {
  QueryParamsType,
  ProductsQueryOptionsType,
} from "@ts-types/custom.types";
import { mapPaginatorData, stringifySearchQuery } from "@utils/data-mappers";
import { getAuthCredentials } from "@utils/auth-utils";
import axios from "axios";
import { useQuery } from "react-query";
import Product from "@repositories/product";
import { API_ENDPOINTS } from "@utils/api/endpoints";

const fetchProducts = async ({ queryKey }: QueryParamsType) => {
  const [_key, params] = queryKey;
  const {
    page,
    text,
    slug,
    type,
    category,
    shop_id,
    status,
    limit = 15,
    orderBy = "updated_at",
    sortedBy = "DESC",
  } = params as ProductsQueryOptionsType;
  const searchString = stringifySearchQuery({
    name: text,
    slug,
    type,
    category,
    status,
    shop_id,
  });
  const url = `${API_ENDPOINTS.PRODUCTS}?search=${searchString}&searchJoin=and&limit=${limit}&page=${page}&orderBy=${orderBy}&sortedBy=${sortedBy}`;
  const {
    data: { data, ...rest },
  } = await Product.all(url);
  return { products: { data, paginatorInfo: mapPaginatorData({ ...rest }) } };
};

const useProductsQuery = (
  params: ProductsQueryOptionsType,
  options: any = {}
) => {
  return useQuery<any, Error>([API_ENDPOINTS.PRODUCTS, params], fetchProducts, {
    ...options,
    keepPreviousData: true,
  });
};

type AdminProductsParams = Pick<
  ProductsQueryOptionsType,
  "page" | "limit" | "text" | "orderBy" | "sortedBy"
>;

const fetchAdminProducts = async (params: AdminProductsParams) => {
  try {
    const {
      data: { data, ...rest },
    } = await axios.get("/api/products/list", {
      params,
      headers: { Authorization: `Bearer ${getAuthCredentials().token}` },
    });
    return { products: { data, paginatorInfo: mapPaginatorData(rest) } };
  } catch (error: any) {
    throw new Error(error?.response?.data?.error || error?.message);
  }
};

// All products of the store, from this app's own API.
const useAdminProductsQuery = (params: AdminProductsParams) =>
  useQuery<any, Error>(
    [API_ENDPOINTS.PRODUCTS, "admin", params],
    () => fetchAdminProducts(params),
    { keepPreviousData: true }
  );

export { useProductsQuery, useAdminProductsQuery, fetchProducts };
