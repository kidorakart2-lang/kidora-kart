"use client";

import dynamic from "next/dynamic";
import { useSelector } from "react-redux";
import type { RootState } from "@/redux/store/store";

const LoginModal = dynamic(() => import("./LoginModal"), { ssr: false });
const RequirementModal = dynamic(() => import("./RequirementModal"), { ssr: false });
const PhoneNumberModal = dynamic(() => import("./PhoneNumberModal"), { ssr: false });

export default function StorefrontModals() {
  const isLoginModalOpen = useSelector((state: RootState) => state.ui.isLoginModalOpen);
  const isRequirementModalOpen = useSelector((state: RootState) => state.ui.isRequirementModalOpen);
  const isPhoneModalOpen = useSelector((state: RootState) => state.ui.isPhoneModalOpen);

  return (
    <>
      {isLoginModalOpen && <LoginModal />}
      {isRequirementModalOpen && <RequirementModal />}
      {isPhoneModalOpen && <PhoneNumberModal />}
    </>
  );
}
