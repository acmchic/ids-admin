import Pagination from "@components/ui/pagination";
import Image from "next/image";
import { Table } from "@components/ui/table";
import ActionButtons from "@components/common/action-buttons";
import DownloadDesignButton from "@components/product/download-design-button";
import { siteSettings } from "@settings/site.settings";
import Badge from "@components/ui/badge/badge";
import { useRouter } from "next/router";
import { useTranslation } from "next-i18next";
import {
	Product,
	ProductPaginator,
	SortOrder,
} from "@ts-types/generated";
import { useIsRTL } from "@utils/locals";
import { useState } from "react";
import TitleWithSort from "@components/ui/title-with-sort";

export type IProps = {
	products?: ProductPaginator;
	onPagination: (current: number) => void;
	onSort: (current: any) => void;
	onOrder: (current: string) => void;
	selectedSlugs?: string[];
	onSelectedSlugsChange?: (slugs: string[]) => void;
};

type SortingObjType = {
	sort: SortOrder;
	column: string | null;
};

const ProductList = ({
	products,
	onPagination,
	onSort,
	onOrder,
	selectedSlugs = [],
	onSelectedSlugsChange,
}: IProps) => {
	const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api.idreamshirt.com";

	const { data, paginatorInfo } = products! ?? {};
	const router = useRouter();
	const { t } = useTranslation();
	const { alignLeft } = useIsRTL();

	const [sortingObj, setSortingObj] = useState<SortingObjType>({
		sort: SortOrder.Desc,
		column: null,
	});

	const pageSlugs = (data || []).map((product) => product.slug).filter(Boolean);
	const selectedSlugSet = new Set(selectedSlugs);
	const allPageSelected =
		pageSlugs.length > 0 && pageSlugs.every((slug) => selectedSlugSet.has(slug));

	function toggleSlug(slug: string, checked: boolean) {
		if (!onSelectedSlugsChange || !slug) {
			return;
		}

		const next = new Set(selectedSlugs);
		if (checked) {
			next.add(slug);
		} else {
			next.delete(slug);
		}
		onSelectedSlugsChange(Array.from(next));
	}

	function togglePageSlugs(checked: boolean) {
		if (!onSelectedSlugsChange) {
			return;
		}

		const next = new Set(selectedSlugs);
		pageSlugs.forEach((slug) => {
			if (checked) {
				next.add(slug);
			} else {
				next.delete(slug);
			}
		});
		onSelectedSlugsChange(Array.from(next));
	}


	const onHeaderClick = (column: string | null) => ({
		onClick: () => {
			onSort((currentSortDirection: SortOrder) =>
				currentSortDirection === SortOrder.Desc ? SortOrder.Asc : SortOrder.Desc
			);
			onOrder(column!);

			setSortingObj({
				sort:
					sortingObj.sort === SortOrder.Desc ? SortOrder.Asc : SortOrder.Desc,
				column: column,
			});
		},
	});

	const columns = [
		{
			title: (
				<input
					type="checkbox"
					aria-label="Select all products on this page"
					checked={allPageSelected}
					onChange={(event) => togglePageSlugs(event.target.checked)}
				/>
			),
			dataIndex: "slug",
			key: "select",
			align: "center",
			width: 48,
			render: (slug: string) => (
				<input
					type="checkbox"
					aria-label={`Select ${slug}`}
					checked={selectedSlugSet.has(slug)}
					onChange={(event) => toggleSlug(slug, event.target.checked)}
				/>
			),
		},
		{
			title: t("table:table-item-image"),
			dataIndex: "image",
			key: "image",
			align: alignLeft,
			width: 74,
			render: (image: any, { name }: { name: string }) => (
				<Image
					src={image?.original ? `${API_URL}/images/${image.original}` : siteSettings.product.placeholder}
					alt={name}
					layout="fixed"
					width={42}
					height={42}
					className="rounded overflow-hidden object-contain bg-gray-300"
				/>
			),
		},
		{
			title: (
				<TitleWithSort
					title={t("table:table-item-title")}
					ascending={
						sortingObj.sort === SortOrder.Asc && sortingObj.column === "name"
					}
					isActive={sortingObj.column === "name"}
				/>
			),
			className: "cursor-pointer",
			dataIndex: "name",
			key: "name",
			align: alignLeft,
			width: 300,
			ellipsis: true,
			onHeaderCell: () => onHeaderClick("name"),
		},
		{
			title: t("table:table-item-status"),
			dataIndex: "status",
			key: "status",
			align: "center",
			width: 100,
			render: (status: string) => (
				<Badge
					text={status}
					color={
						status.toLocaleLowerCase() === "draft"
							? "bg-yellow-400"
							: "bg-accent"
					}
				/>
			),
		},
		{
			title: "Slug",
			dataIndex: "slug",
			key: "slug",
			align: alignLeft,
			width: 300,
			ellipsis: true,
			render: (slug: string) => (
				<span className="whitespace-nowrap truncate" title={slug}>
					{slug}
				</span>
			),
		},
		{
			title: t("table:table-item-actions"),
			dataIndex: "slug",
			key: "actions",
			align: "center",
			width: 120,
			render: (slug: string, record: Product) => (
				<div className="inline-flex items-center space-s-5">
					<DownloadDesignButton id={record.id} name={record.name} />
					<ActionButtons
						id={record?.id}
						editUrl={`${router.asPath}/${slug}/edit`}
						deleteModalView="DELETE_PRODUCT"
					/>
				</div>
			),
		},
	];

	return (
		<>
			<div className="rounded overflow-hidden shadow mb-6">
				<Table
					/* @ts-ignore */
					columns={columns}
					emptyText={t("table:empty-table-data")}
					data={data}
					rowKey="id"
					scroll={{ x: 900 }}
				/>
			</div>

			{!!paginatorInfo?.total && (
				<div className="flex justify-end items-center">
					<Pagination
						total={paginatorInfo.total}
						current={paginatorInfo.currentPage}
						pageSize={paginatorInfo.perPage}
						onChange={onPagination}
						showLessItems
						showSizeChanger={false}
					/>
				</div>
			)}
		</>
	);
};

export default ProductList;
