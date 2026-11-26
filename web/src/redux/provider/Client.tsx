"use client";

import { Provider } from "react-redux";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PersistGate } from "redux-persist/integration/react";

import { makeStore } from "../store/store";
import GuestDataInitializer from "@/components/providers/GuestDataInitializer";
import QueryProvider from "@/app/QueryProvider";
import { CacheInvalidationProvider } from "@/lib/useCacheInvalidation";

export function Client({ children }: { children: React.ReactNode }) {
  const [{ store, persistor }] = useState(makeStore);
  const pathname = usePathname();
  const needsPersistedState = ["cart", "checkout", "profile", "wishlist"].includes(pathname.split("/")[1]);

  useEffect(() => { persistor.persist(); }, [persistor]);

  return (
    <Provider store={store}>
      <QueryProvider>
        <CacheInvalidationProvider>
          <PersistGate persistor={persistor}>
            <GuestDataInitializer>{null}</GuestDataInitializer>
          </PersistGate>
          {needsPersistedState ? (
            <PersistGate persistor={persistor}>{children}</PersistGate>
          ) : children}
        </CacheInvalidationProvider>
      </QueryProvider>
    </Provider>
  );
}
