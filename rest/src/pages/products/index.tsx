import Card from "@components/common/card";
import Layout from "@components/layouts/admin";
import Search from "@components/common/search";
import ProductList from "@components/product/product-list";
import ErrorMessage from "@components/ui/error-message";
import Loader from "@components/ui/loader/loader";
import { SortOrder } from "@ts-types/generated";
import { useState } from "react";
import { useAdminProductsQuery } from "@data/product/products.query";
import { useTranslation } from "next-i18next";
import { serverSideTranslations } from "next-i18next/serverSideTranslations";
import {adminOnly} from "@utils/auth-utils";
import Button from "@components/ui/button";
import { useBulkDraftProductsMutation } from "@data/product/product-bulk-draft.mutation";

export default function ProductsPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const { t } = useTranslation();
  const [orderBy, setOrder] = useState("created_at");
  const [sortedBy, setColumn] = useState<SortOrder>(SortOrder.Desc);
  const { mutate: bulkDraftProducts, isLoading: bulkDrafting } =
    useBulkDraftProductsMutation();

  const {
    data,
    isLoading: loading,
    isFetching: fetching,
    error,
  } = useAdminProductsQuery({
    limit: 25,
    page,
    text: searchTerm,
    orderBy,
    sortedBy,
  });

  function handleSearch({ searchText }: { searchText: string }) {
    setSearchTerm(searchText.trim());
    setPage(1);
    setSelectedSlugs([]);
  }
  function handleBulkDraft() {
    if (selectedSlugs.length === 0) {
      return;
    }

    bulkDraftProducts(
      { slugs: selectedSlugs },
      {
        onSuccess: () => {
          setSelectedSlugs([]);
        },
      }
    );
  }
  function handlePagination(current: any) {
    setPage(current);
  }
  return (
    <>
      <Card className="flex flex-col mb-8">
        <div className="w-full flex flex-col md:flex-row items-center">
          <div className="md:w-1/4 mb-4 md:mb-0">
            <h1 className="text-lg font-semibold text-heading">
              {t("form:input-label-products")}
            </h1>
          </div>

          <div className="w-full md:w-3/4 flex flex-col items-center ms-auto">
            <Search
              onSearch={handleSearch}
              placeholder="Tìm theo tên, slug hoặc link sản phẩm, rồi nhấn Enter"
            />
          </div>
        </div>

        {selectedSlugs.length > 0 && (
          <div className="mt-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-t border-gray-200 pt-5">
            <p className="text-sm font-semibold text-heading">
              Selected {selectedSlugs.length} product{selectedSlugs.length === 1 ? "" : "s"}
            </p>
            <Button
              type="button"
              onClick={handleBulkDraft}
              loading={bulkDrafting}
              disabled={bulkDrafting}
            >
              Move selected to draft
            </Button>
          </div>
        )}
      </Card>
      {/* The search box stays mounted, so an error can be retried. */}
      {error ? (
        <ErrorMessage message={error.message} />
      ) : loading ? (
        <Loader text={t("common:text-loading")} />
      ) : (
        <div className={fetching ? "opacity-50" : undefined} aria-busy={fetching}>
          <ProductList
            products={data?.products}
            onPagination={handlePagination}
            onOrder={setOrder}
            onSort={setColumn}
            selectedSlugs={selectedSlugs}
            onSelectedSlugsChange={setSelectedSlugs}
          />
        </div>
      )}
    </>
  );
}

ProductsPage.authenticate = {
  permissions: adminOnly,
};
ProductsPage.Layout = Layout;

export const getStaticProps = async ({ locale }: any) => ({
  props: {
    ...(await serverSideTranslations(locale, ["table", "common", "form"])),
  },
});
