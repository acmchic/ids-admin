import Layout from "@components/layouts/admin";
import ProductTwoSideCard from "@components/product/product-two-side-card";
import Loader from "@components/ui/loader/loader";
import { useRouter } from "next/router";
import { serverSideTranslations } from "next-i18next/serverSideTranslations";
import { useTranslation } from "next-i18next";

// The orders backend no longer exposes GET/PUT products/{slug} (routes commented out
// in orders/packages/marvel/src/Rest/Routes.php), so the old Pickbazar product form
// always failed with 404. This page reads the product straight from the admin DB API.
export default function UpdateProductPage() {
  const { t } = useTranslation();
  const { query, isReady } = useRouter();
  const slug = typeof query.productId === "string" ? query.productId : "";

  if (!isReady) return <Loader text={t("common:text-loading")} />;
  return (
    <>
      <div className="py-5 sm:py-8 flex border-b border-dashed border-border-base">
        <h1 className="text-lg font-semibold text-heading">Edit Product</h1>
      </div>
      {slug && <ProductTwoSideCard slug={slug} />}
    </>
  );
}
UpdateProductPage.Layout = Layout;

export const getServerSideProps = async ({ locale }: any) => ({
  props: {
    ...(await serverSideTranslations(locale, ["common", "form"])),
  },
});
