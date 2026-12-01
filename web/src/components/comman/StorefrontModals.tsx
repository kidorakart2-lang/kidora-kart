"use client";

import dynamic from "next/dynamic";
import { useSelector } from "react-redux";
import type { RootState } from "@/redux/store/store";

const RequirementModal = dynamic(() => import("./RequirementModal"), { ssr: false });

export default function StorefrontModals() {
  const isRequirementModalOpen = useSelector((state: RootState) => state.ui.isRequirementModalOpen);
  return isRequirementModalOpen ? <RequirementModal /> : null;
}
